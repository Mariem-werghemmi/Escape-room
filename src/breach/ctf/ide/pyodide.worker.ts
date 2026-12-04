/// <reference lib="webworker" />
/**
 * Exécution Python (Pyodide) dans un Web Worker : l'interface reste fluide et un script
 * bloqué peut être interrompu en terminant le worker. Pyodide est servi localement (/pyodide/).
 */

interface PyodideLike {
  version: string
  FS: { mkdirTree(p: string): void; writeFile(p: string, d: Uint8Array): void }
  setStdout(o: { batched: (s: string) => void }): void
  setStderr(o: { batched: (s: string) => void }): void
  runPythonAsync(code: string, o?: { globals?: unknown }): Promise<unknown>
  globals: { get(name: string): () => unknown }
}

let py: PyodideLike | null = null
const post = (m: unknown) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  if (m.type === 'init') {
    try {
      const base = new URL('/pyodide/', self.location.origin).href
      const mod = (await import(/* @vite-ignore */ base + 'pyodide.mjs')) as { loadPyodide: (o: { indexURL: string }) => Promise<PyodideLike> }
      py = await mod.loadPyodide({ indexURL: base })
      py.setStdout({ batched: (s) => post({ type: 'stdout', text: s + '\n' }) })
      py.setStderr({ batched: (s) => post({ type: 'stderr', text: s + '\n' }) })
      for (const f of m.files as { path: string; data: Uint8Array }[]) {
        py.FS.mkdirTree(f.path.slice(0, f.path.lastIndexOf('/')))
        py.FS.writeFile(f.path, f.data)
      }
      // Pas de réseau dans l'atelier : les modules de requêtes sont neutralisés
      await py.runPythonAsync('import sys\nfor _m in ("urllib.request", "http.client", "socket"):\n    sys.modules[_m] = None\nimport os\nos.chdir("/home/analyste")')
      post({ type: 'ready', version: py.version })
    } catch (err) {
      post({ type: 'fatal', error: String(err) })
    }
  } else if (m.type === 'run') {
    if (!py) return post({ type: 'done', id: m.id, ok: false, error: 'Python n’est pas encore prêt.' })
    try {
      const globals = py.globals.get('dict')()
      await py.runPythonAsync(m.code, { globals })
      post({ type: 'done', id: m.id, ok: true })
    } catch (err) {
      const msg = String((err as { message?: string }).message ?? err)
      post({ type: 'done', id: m.id, ok: false, error: msg })
    }
  }
}
