// Copie Pyodide (Python dans le navigateur) depuis node_modules vers public/pyodide :
// l'expérience ne dépend d'aucun CDN à l'exécution.
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'pyodide')
const dst = join(root, 'public', 'pyodide')
const files = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']
mkdirSync(dst, { recursive: true })
for (const f of files) {
  if (!existsSync(join(src, f))) throw new Error(`Pyodide : fichier manquant ${f}`)
  cpSync(join(src, f), join(dst, f))
}
console.log(`Pyodide copié dans public/pyodide (${files.length} fichiers)`)
