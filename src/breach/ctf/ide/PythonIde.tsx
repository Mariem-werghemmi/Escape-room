import { python } from '@codemirror/lang-python'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView, keymap } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import { useCallback, useEffect, useRef, useState } from 'react'
import './ide.css'

export interface IdeFile {
  path: string
  data: Uint8Array
}

/** Coloration syntaxique selon la charte (sombre) : ambre, bleu Technologies, vert Transport. */
const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#f0a04b' },
  { tag: [tags.string, tags.special(tags.string)], color: '#8fd0bd' },
  { tag: tags.comment, color: '#8f8a7f', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.null], color: '#7fa9d4' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#ffd7a6' },
  { tag: tags.operator, color: '#e9e5dc' },
  { tag: tags.definition(tags.variableName), color: '#f1f0ea' },
])

const editorTheme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: '#141413', color: '#f1f0ea', fontSize: '13px' },
    '.cm-content': { fontFamily: "'JetBrains Mono', ui-monospace, monospace", caretColor: '#f0a04b' },
    '.cm-gutters': { backgroundColor: '#1e1e1c', color: '#55554f', border: 'none' },
    '.cm-activeLine': { backgroundColor: '#1e1e1c' },
    '.cm-activeLineGutter': { backgroundColor: '#262624' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'rgba(240,160,75,0.28) !important' },
    '.cm-cursor': { borderLeftColor: '#f0a04b' },
    '.cm-scroller': { overflow: 'auto' },
  },
  { dark: true },
)

type Status = 'idle' | 'loading' | 'ready' | 'running' | 'error'
const TIMEOUT_MS = 15000

interface Props {
  files: IdeFile[]
  starter: string
  active: boolean
  title: string
}

/** Atelier Python hors ligne (CodeMirror + Pyodide dans un Web Worker). */
export function PythonIde({ files, starter, active, title }: Props) {
  const editorHost = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const worker = useRef<Worker | null>(null)
  const runId = useRef(0)
  const timer = useRef<number | null>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [version, setVersion] = useState('')
  const [output, setOutput] = useState<{ text: string; err?: boolean }[]>([])
  const outRef = useRef<HTMLPreElement>(null)

  const append = (text: string, err = false) => setOutput((o) => [...o.slice(-400), { text, err }])

  const startWorker = useCallback(() => {
    worker.current?.terminate()
    const w = new Worker(new URL('./pyodide.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setStatus('loading')
    w.onmessage = (e) => {
      const m = e.data
      if (m.type === 'ready') {
        setVersion(m.version)
        setStatus('ready')
      } else if (m.type === 'fatal') {
        setStatus('error')
        append(`Impossible de charger Python : ${m.error}\n`, true)
      } else if (m.type === 'stdout') append(m.text)
      else if (m.type === 'stderr') append(m.text, true)
      else if (m.type === 'done' && m.id === runId.current) {
        if (timer.current) window.clearTimeout(timer.current)
        if (!m.ok) append(m.error + '\n', true)
        append(`— terminé${m.ok ? '' : ' avec une erreur'} —\n`)
        setStatus('ready')
      }
    }
    w.postMessage({ type: 'init', files })
  }, [files])

  // Python n'est chargé qu'à la première ouverture de l'atelier
  useEffect(() => {
    if (active && !worker.current) startWorker()
  }, [active, startWorker])
  useEffect(() => () => worker.current?.terminate(), [])

  const run = useCallback(() => {
    if (!worker.current || status === 'loading' || status === 'running') return
    const code = view.current?.state.doc.toString() ?? ''
    const id = ++runId.current
    setStatus('running')
    append(`>>> exécution (${new Date().toLocaleTimeString('fr-FR')})\n`)
    worker.current.postMessage({ type: 'run', id, code })
    timer.current = window.setTimeout(() => {
      append(`Exécution interrompue : plus de ${TIMEOUT_MS / 1000} s (boucle infinie ?). Python est relancé.\n`, true)
      startWorker()
    }, TIMEOUT_MS)
  }, [status, startWorker])

  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  }, [run])

  useEffect(() => {
    view.current = new EditorView({
      parent: editorHost.current!,
      doc: starter,
      extensions: [
        keymap.of([{ key: 'Mod-Enter', run: () => (runRef.current(), true) }]),
        basicSetup,
        python(),
        editorTheme,
        syntaxHighlighting(highlight),
        EditorView.lineWrapping,
      ],
    })
    return () => view.current?.destroy()
  }, [starter])

  useEffect(() => {
    outRef.current?.scrollTo(0, outRef.current.scrollHeight)
  }, [output])

  const label = status === 'loading' ? 'Chargement de Python…' : status === 'running' ? 'Exécution…' : status === 'error' ? 'Python indisponible' : status === 'ready' ? `Pyodide ${version} · hors ligne` : 'Python'

  return (
    <div className="ide">
      <div className="ide-bar">
        <span className="ide-file">{title}</span>
        <span className={`ide-status is-${status}`}>{label}</span>
        <button className="ide-run" onClick={run} disabled={status !== 'ready'} title="Ctrl+Entrée">
          Exécuter <kbd>Ctrl+Entrée</kbd>
        </button>
      </div>
      <div className="ide-editor" ref={editorHost} />
      <div className="ide-console-bar">
        Console
        <button className="ide-clear" onClick={() => setOutput([])}>
          Effacer
        </button>
      </div>
      <pre className="ide-console" ref={outRef}>
        {output.map((o, i) => (
          <span key={i} className={o.err ? 'is-err' : ''}>
            {o.text}
          </span>
        ))}
      </pre>
    </div>
  )
}
