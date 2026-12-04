import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef } from 'react'
import type { Shell } from '../shell/shell'
import './terminal.css'

/** Vrai pendant que `less` occupe le terminal : Échap ne doit pas fermer l'écran. */
export const terminalState = { pagerOpen: false }

const crlf = (s: string) => s.replace(/\r?\n/g, '\r\n')

/** Thème du terminal : charte (mode sombre). */
const THEME = {
  background: '#141413',
  foreground: '#f1f0ea',
  cursor: '#f0a04b',
  cursorAccent: '#141413',
  selectionBackground: 'rgba(240,160,75,0.35)',
  black: '#1b1b1a',
  red: '#f26b6b',
  green: '#8fd0bd',
  yellow: '#f0a04b',
  blue: '#7fa9d4',
  magenta: '#d79aa6',
  cyan: '#8fc7c0',
  white: '#e9e5dc',
  brightBlack: '#55554f',
  brightRed: '#ff8f8f',
  brightGreen: '#a8e0cf',
  brightYellow: '#ffd7a6',
  brightBlue: '#a8c6e6',
  brightMagenta: '#e8b6c0',
  brightCyan: '#b5e0db',
  brightWhite: '#ffffff',
}

interface Props {
  shell: Shell
  banner: string
  active: boolean
}

/** Terminal xterm.js relié au shell scripté (édition de ligne, historique, complétion, paginateur). */
export function TerminalView({ shell, banner, active }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)

  useEffect(() => {
    const term = new Terminal({
      fontFamily: "'JetBrains Mono', ui-monospace, Consolas, monospace",
      fontSize: 13,
      lineHeight: 1.15,
      theme: THEME,
      cursorBlink: true,
      scrollback: 5000,
      allowProposedApi: false,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host.current!)
    termRef.current = term
    fitRef.current = fit
    /** Ajuste les colonnes uniquement quand le terminal est visible (sinon il se mesurerait trop étroit) */
    const safeFit = () => {
      const el = host.current
      if (!el || el.clientWidth < 200 || el.clientHeight < 80) return
      try {
        fit.fit()
      } catch {
        /* ignore */
      }
    }
    safeFit()

    let buf = ''
    let busy = false
    let cur = 0
    let histIdx = -1
    let draft = ''
    // Paginateur
    let pager: { lines: string[]; top: number; name: string; search: string | null; query: string } | null = null

    const prompt = () => shell.prompt()
    const redraw = () => {
      term.write('\r\x1b[K' + prompt() + buf)
      const back = buf.length - cur
      if (back > 0) term.write(`\x1b[${back}D`)
    }
    const newPrompt = () => {
      buf = ''
      cur = 0
      histIdx = -1
      term.write(prompt())
    }

    const renderPager = () => {
      if (!pager) return
      const rows = Math.max(3, term.rows - 1)
      const maxTop = Math.max(0, pager.lines.length - rows)
      pager.top = Math.min(Math.max(0, pager.top), maxTop)
      const slice = pager.lines.slice(pager.top, pager.top + rows)
      const hl = pager.query ? new RegExp(pager.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : null
      const body = slice.map((l) => (hl ? l.replace(hl, (m) => `\x1b[7m${m}\x1b[27m`) : l))
      while (body.length < rows) body.push('~')
      const end = pager.top >= maxTop
      const status = pager.search !== null ? `/${pager.search}` : `\x1b[7m${pager.name} ${end ? '(FIN)' : `lignes ${pager.top + 1}-${pager.top + slice.length}/${pager.lines.length}`} — q pour quitter\x1b[27m`
      term.write('\x1b[H\x1b[2J' + body.join('\r\n') + '\r\n' + status)
    }
    const openPager = (text: string, name: string) => {
      pager = { lines: text.replace(/\n$/, '').split('\n'), top: 0, name, search: null, query: '' }
      terminalState.pagerOpen = true
      term.write('\x1b[?1049h')
      renderPager()
    }
    const closePager = () => {
      pager = null
      terminalState.pagerOpen = false
      term.write('\x1b[?1049l')
      newPrompt()
    }
    const findNext = (dir: 1 | -1) => {
      if (!pager || !pager.query) return
      const q = pager.query.toLowerCase()
      for (let i = pager.top + dir; i >= 0 && i < pager.lines.length; i += dir) {
        if (pager.lines[i].toLowerCase().includes(q)) {
          pager.top = i
          return
        }
      }
    }

    const execute = (line: string) => {
      const res = shell.run(line)
      if (res.clear) {
        term.clear()
        term.write('\x1b[H\x1b[2J')
      }
      if (res.output) term.write(crlf(res.output))
      if (res.pager) {
        openPager(res.pager.text, res.pager.name)
        return false
      }
      if (res.stream?.length) {
        // Exécution animée : une ligne toutes les 450 ms, saisie bloquée
        busy = true
        const lines = [...res.stream]
        const tick = () => {
          const l = lines.shift()
          if (l === undefined) {
            busy = false
            newPrompt()
            return
          }
          term.write(crlf(l + '\n'))
          window.setTimeout(tick, 450)
        }
        window.setTimeout(tick, 250)
        return false
      }
      return true
    }

    const pagerKey = (d: string) => {
      if (!pager) return
      const rows = Math.max(3, term.rows - 1)
      if (pager.search !== null) {
        if (d === '\r') {
          pager.query = pager.search
          pager.search = null
          findNext(1)
        } else if (d === '\x7f') pager.search = pager.search.slice(0, -1)
        else if (d === '\x1b') pager.search = null
        else if (d >= ' ') pager.search += d
        renderPager()
        return
      }
      switch (d) {
        case 'q':
        case 'Q':
          closePager()
          return
        case ' ':
        case 'f':
        case '\x1b[6~':
          pager.top += rows
          break
        case 'b':
        case '\x1b[5~':
          pager.top -= rows
          break
        case 'j':
        case '\r':
        case '\x1b[B':
          pager.top += 1
          break
        case 'k':
        case '\x1b[A':
          pager.top -= 1
          break
        case 'g':
        case '\x1b[H':
          pager.top = 0
          break
        case 'G':
        case '\x1b[F':
          pager.top = pager.lines.length
          break
        case '/':
          pager.search = ''
          break
        case 'n':
          findNext(1)
          break
        case 'N':
          findNext(-1)
          break
      }
      renderPager()
    }

    term.write(crlf(banner))
    newPrompt()

    const sub = term.onData((data) => {
      if (pager) {
        pagerKey(data)
        return
      }
      if (busy) return
      // Collage multi-lignes : chaque ligne est exécutée
      if (data.length > 1 && /[\r\n]/.test(data) && !data.startsWith('\x1b')) {
        const parts = data.split(/\r\n|\r|\n/)
        parts.forEach((p, i) => {
          buf = buf.slice(0, cur) + p + buf.slice(cur)
          cur += p.length
          if (i < parts.length - 1) {
            term.write(p + '\r\n')
            const line = buf
            buf = ''
            cur = 0
            if (execute(line)) term.write(prompt())
          } else redraw()
        })
        return
      }
      switch (data) {
        case '\r': {
          term.write('\r\n')
          const line = buf
          if (execute(line)) newPrompt()
          return
        }
        case '\x7f':
        case '\b':
          if (cur > 0) {
            buf = buf.slice(0, cur - 1) + buf.slice(cur)
            cur--
            redraw()
          }
          return
        case '\x1b[3~':
          if (cur < buf.length) {
            buf = buf.slice(0, cur) + buf.slice(cur + 1)
            redraw()
          }
          return
        case '\x1b[D':
          if (cur > 0) {
            cur--
            term.write('\x1b[D')
          }
          return
        case '\x1b[C':
          if (cur < buf.length) {
            cur++
            term.write('\x1b[C')
          }
          return
        case '\x1b[H':
        case '\x01':
          cur = 0
          redraw()
          return
        case '\x1b[F':
        case '\x05':
          cur = buf.length
          redraw()
          return
        case '\x1b[A': {
          const h = shell.history
          if (!h.length) return
          if (histIdx === -1) {
            draft = buf
            histIdx = h.length - 1
          } else histIdx = Math.max(0, histIdx - 1)
          buf = h[histIdx]
          cur = buf.length
          redraw()
          return
        }
        case '\x1b[B': {
          const h = shell.history
          if (histIdx === -1) return
          histIdx++
          if (histIdx >= h.length) {
            histIdx = -1
            buf = draft
          } else buf = h[histIdx]
          cur = buf.length
          redraw()
          return
        }
        case '\x03':
          term.write('^C\r\n')
          newPrompt()
          return
        case '\x0c':
          term.clear()
          term.write('\x1b[H\x1b[2J')
          redraw()
          return
        case '\x15':
          buf = buf.slice(cur)
          cur = 0
          redraw()
          return
        case '\t': {
          const { prefix, options } = shell.complete(buf.slice(0, cur))
          if (!options.length) return
          if (options.length === 1) {
            const add = options[0].slice(prefix.length) + (options[0].endsWith('/') ? '' : ' ')
            buf = buf.slice(0, cur) + add + buf.slice(cur)
            cur += add.length
            redraw()
            return
          }
          // Préfixe commun, sinon liste des possibilités
          let common = options[0]
          for (const o of options) while (!o.startsWith(common)) common = common.slice(0, -1)
          if (common.length > prefix.length) {
            const add = common.slice(prefix.length)
            buf = buf.slice(0, cur) + add + buf.slice(cur)
            cur += add.length
            redraw()
          } else {
            term.write('\r\n' + options.map((o) => o.split('/').filter(Boolean).pop() + (o.endsWith('/') ? '/' : '')).join('  ') + '\r\n')
            redraw()
          }
          return
        }
      }
      if (data.startsWith('\x1b')) return
      const printable = data.replace(/[\x00-\x1f]/g, '')
      if (!printable) return
      buf = buf.slice(0, cur) + printable + buf.slice(cur)
      cur += printable.length
      if (cur === buf.length) term.write(printable)
      else redraw()
    })

    // Ctrl+Shift+C / Ctrl+Insert : copier la sélection (Ctrl+C reste l'interruption, comme dans un vrai terminal)
    term.attachCustomKeyEventHandler((e) => {
      if (e.type === 'keydown' && ((e.ctrlKey && e.shiftKey && e.code === 'KeyC') || (e.ctrlKey && e.code === 'Insert'))) {
        const sel = term.getSelection()
        if (sel) void navigator.clipboard?.writeText(sel)
        return false
      }
      if (e.type === 'keydown' && e.ctrlKey && e.shiftKey && e.code === 'KeyV') {
        void navigator.clipboard?.readText().then((t) => term.paste(t))
        return false
      }
      return true
    })

    const ro = new ResizeObserver(() => {
      safeFit()
      if (pager) renderPager()
    })
    ro.observe(host.current!)

    return () => {
      ro.disconnect()
      sub.dispose()
      terminalState.pagerOpen = false
      term.dispose()
      termRef.current = null
    }
  }, [shell, banner])

  useEffect(() => {
    if (!active) return
    const id = window.setTimeout(() => {
      const el = host.current
      if (el && el.clientWidth >= 200) {
        try {
          fitRef.current?.fit()
        } catch {
          /* ignore */
        }
      }
      termRef.current?.focus()
    }, 60)
    return () => window.clearTimeout(id)
  }, [active])

  return <div className="term-host" ref={host} onMouseDown={() => termRef.current?.focus()} />
}
