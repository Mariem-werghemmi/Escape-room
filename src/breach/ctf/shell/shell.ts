import { COMMON, type CmdResult, type Command } from './commands'
import { parseLine, ParseError, splitSequence } from './parser'
import { VFS } from './vfs'

export interface ShellOptions {
  vfs: VFS
  user: string
  host: string
  home: string
  cwd?: string
  /** Commandes propres à la mission (vol, objdump, readelf…) */
  extra?: Record<string, Command>
  /** Sous-ensemble des commandes communes autorisées (par défaut : toutes) */
  allow?: string[]
  /** Descriptions `file` personnalisées (chemin absolu → description) */
  fileMagic?: Record<string, string>
  manPages?: Record<string, string>
}

export interface RunResult {
  /** Texte à afficher (sorties + erreurs, avec couleurs ANSI) */
  output: string
  code: number
  pager?: { text: string; name: string }
  clear?: boolean
  stream?: string[]
}

/** Interpréteur de commandes : pipes, redirection, globs, variables (TZ=UTC), historique, complétion. */
export class Shell {
  vfs: VFS
  user: string
  host: string
  home: string
  cwd: string
  history: string[] = []
  fileMagic: Record<string, string>
  manPages: Record<string, string>
  private commands: Record<string, Command>

  constructor(o: ShellOptions) {
    this.vfs = o.vfs
    this.user = o.user
    this.host = o.host
    this.home = o.home
    this.cwd = o.cwd ?? o.home
    this.fileMagic = o.fileMagic ?? {}
    this.manPages = o.manPages ?? {}
    const base = o.allow ? Object.fromEntries(Object.entries(COMMON).filter(([k]) => o.allow!.includes(k) || ['help', 'man', 'clear'].includes(k))) : COMMON
    this.commands = { ...base, ...(o.extra ?? {}) }
  }

  commandNames() {
    return Object.keys(this.commands).sort()
  }

  resolve(path: string) {
    return VFS.normalize(this.cwd, path, this.home)
  }

  /** Invite colorée façon bash : utilisateur@hôte:dossier$ */
  prompt() {
    const dir = this.cwd === this.home ? '~' : this.cwd.startsWith(this.home + '/') ? '~' + this.cwd.slice(this.home.length) : this.cwd
    // Invite sobre : dossier courant puis « $ »
    return `\x1b[1;34m${dir}\x1b[0m $ `
  }

  run(line: string, recordHistory = true): RunResult {
    const trimmed = line.trim()
    if (!trimmed) return { output: '', code: 0 }
    if (recordHistory) this.history.push(trimmed)
    const parts = splitSequence(trimmed)
    if (parts.length === 1) return this.runPipeline(parts[0].text)
    // Enchaînement « a ; b », « a && b », « a || b »
    let output = ''
    let last: RunResult = { output: '', code: 0 }
    let prev: string | null = null
    for (const part of parts) {
      const skip = (prev === '&&' && last.code !== 0) || (prev === '||' && last.code === 0)
      if (!skip && part.text.trim()) {
        last = this.runPipeline(part.text)
        if (last.clear) output = ''
        output += last.output
        if (last.pager) return { ...last, output }
      }
      prev = part.next
    }
    return { output, code: last.code }
  }

  private runPipeline(line: string): RunResult {
    const trimmed = line.trim()
    if (!trimmed) return { output: '', code: 0 }
    let pipeline
    try {
      pipeline = parseLine(trimmed)
    } catch (e) {
      return { output: `bash: ${e instanceof ParseError ? e.message : String(e)}\n`, code: 2 }
    }
    let stdin: string | null = null
    let errors = ''
    let last: CmdResult = { out: '', code: 0 }
    for (let i = 0; i < pipeline.commands.length; i++) {
      const c = pipeline.commands[i]
      const [nameWord, ...argWords] = c.argv
      if (!nameWord) continue
      const name = nameWord.text
      const cmd = this.commands[name]
      if (!cmd) {
        errors += `${name} : commande introuvable (tapez « help »)\n`
        last = { out: '', code: 127 }
        stdin = ''
        continue
      }
      const args = argWords.flatMap((w) => (w.quoted ? [w.text] : this.vfs.glob(this.cwd, w.text, this.home)))
      const tty = i === pipeline.commands.length - 1 && !pipeline.redirect
      try {
        last = cmd({ args, stdin, sh: this, tty, env: c.env })
      } catch (e) {
        last = { out: '', err: `${name}: erreur interne : ${String(e)}`, code: 1 }
      }
      if (last.err) errors += last.err.endsWith('\n') ? last.err : last.err + '\n'
      if (last.pager && i < pipeline.commands.length - 1) {
        // less au milieu d'un pipe : se comporte comme cat
        stdin = last.pager.text
        last = { out: last.pager.text, code: 0 }
        continue
      }
      stdin = last.out
    }
    if (pipeline.redirect) {
      const target = this.resolve(pipeline.redirect)
      this.vfs.write(target, { kind: 'text', text: stdin ?? '' })
      return { output: errors, code: last.code ?? 0 }
    }
    if (last.pager) return { output: errors, code: 0, pager: last.pager }
    return { output: errors + (last.out ?? ''), code: last.code ?? 0, clear: last.clear, stream: last.stream }
  }

  /** Complétion (Tab) : nom de commande en tête de ligne, chemin ensuite. */
  complete(line: string): { prefix: string; options: string[] } {
    const m = /(\S*)$/.exec(line)!
    const word = m[1]
    const before = line.slice(0, line.length - word.length)
    const isCommand = !/\S/.test(before) || /\|\s*$/.test(before)
    if (isCommand) return { prefix: word, options: this.commandNames().filter((c) => c.startsWith(word)) }
    const slash = word.lastIndexOf('/')
    const dirPart = slash >= 0 ? word.slice(0, slash + 1) : ''
    const base = slash >= 0 ? word.slice(slash + 1) : word
    const dir = this.resolve(dirPart || '.')
    const options = this.vfs
      .list(dir)
      .filter((e) => e.name.startsWith(base) && (base.startsWith('.') || !e.name.startsWith('.')))
      .map((e) => dirPart + e.name + (e.dir ? '/' : ''))
    return { prefix: word, options }
  }
}
