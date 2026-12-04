/**
 * Système de fichiers en mémoire (lecture seule pour les données de la mission,
 * écriture possible pour les sorties d'outils comme `vol … --dump`).
 */

export interface VirtualBlob {
  /** Taille affichée (ex. vidage mémoire de 4 Go simulé) */
  size: number
  /** Chaînes ASCII et UTF-16LE extraites (pour `strings`) */
  ascii: () => string[]
  utf16: () => string[]
  /** Premiers octets réels (pour `xxd`, `file`) */
  head: Uint8Array
  magic: string
}

export type FileContent =
  | { kind: 'text'; text: string | (() => string); gz?: boolean; mtime?: string }
  | { kind: 'bytes'; bytes: Uint8Array | (() => Uint8Array); mtime?: string }
  | { kind: 'virtual'; blob: VirtualBlob; mtime?: string }

interface DirNode {
  type: 'dir'
  children: Map<string, Node>
}
interface FileNode {
  type: 'file'
  content: FileContent
  cache?: string | Uint8Array
}
type Node = DirNode | FileNode

export class VFS {
  private root: DirNode = { type: 'dir', children: new Map() }

  constructor(files: Record<string, FileContent> = {}, dirs: string[] = []) {
    for (const d of dirs) this.mkdirp(d)
    for (const [p, c] of Object.entries(files)) this.write(p, c)
  }

  static normalize(cwd: string, path: string, home = '/'): string {
    let p = path.startsWith('~') ? home + path.slice(1) : path
    if (!p.startsWith('/')) p = `${cwd}/${p}`
    const parts: string[] = []
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue
      if (seg === '..') parts.pop()
      else parts.push(seg)
    }
    return '/' + parts.join('/')
  }

  private node(path: string): Node | null {
    if (path === '/') return this.root
    let cur: Node = this.root
    for (const seg of path.split('/').filter(Boolean)) {
      if (cur.type !== 'dir') return null
      const next = cur.children.get(seg)
      if (!next) return null
      cur = next
    }
    return cur
  }

  mkdirp(path: string): void {
    let cur = this.root
    for (const seg of path.split('/').filter(Boolean)) {
      let next = cur.children.get(seg)
      if (!next) {
        next = { type: 'dir', children: new Map() }
        cur.children.set(seg, next)
      }
      if (next.type !== 'dir') throw new Error(`${path} : n’est pas un dossier`)
      cur = next
    }
  }

  write(path: string, content: FileContent): void {
    const parts = path.split('/').filter(Boolean)
    const name = parts.pop()!
    this.mkdirp('/' + parts.join('/'))
    const dir = this.node('/' + parts.join('/')) as DirNode
    dir.children.set(name, { type: 'file', content })
  }

  exists(path: string) {
    return this.node(path) !== null
  }
  isDir(path: string) {
    return this.node(path)?.type === 'dir'
  }
  isFile(path: string) {
    return this.node(path)?.type === 'file'
  }

  list(path: string): { name: string; dir: boolean }[] {
    const n = this.node(path)
    if (!n || n.type !== 'dir') return []
    return [...n.children.entries()].map(([name, c]) => ({ name, dir: c.type === 'dir' })).sort((a, b) => a.name.localeCompare(b.name))
  }

  content(path: string): FileContent | null {
    const n = this.node(path)
    return n && n.type === 'file' ? n.content : null
  }

  /** Texte du fichier (décompressé si .gz et `decompress`), null si binaire. */
  readText(path: string, decompress = false): string | null {
    const n = this.node(path)
    if (!n || n.type !== 'file') return null
    const c = n.content
    if (c.kind === 'text') {
      if (c.gz && !decompress) return null
      if (n.cache === undefined) n.cache = typeof c.text === 'function' ? c.text() : c.text
      return n.cache as string
    }
    return null
  }

  readBytes(path: string): Uint8Array | null {
    const n = this.node(path)
    if (!n || n.type !== 'file') return null
    const c = n.content
    if (c.kind === 'bytes') {
      if (n.cache === undefined) n.cache = typeof c.bytes === 'function' ? c.bytes() : c.bytes
      return n.cache as Uint8Array
    }
    if (c.kind === 'virtual') return c.blob.head
    const t = this.readText(path, true) ?? ''
    return new TextEncoder().encode(t)
  }

  size(path: string): number {
    const c = this.content(path)
    if (!c) return 0
    if (c.kind === 'virtual') return c.blob.size
    if (c.kind === 'bytes') return this.readBytes(path)!.length
    const t = this.readText(path, true) ?? ''
    return c.gz ? Math.round(t.length * 0.18) : new TextEncoder().encode(t).length
  }

  /** Développement d'un motif glob (*, ?) dans un dossier. */
  glob(cwd: string, pattern: string, home: string): string[] {
    if (!/[*?]/.test(pattern)) return [pattern]
    const abs = VFS.normalize(cwd, pattern, home)
    const dir = abs.slice(0, abs.lastIndexOf('/')) || '/'
    const base = abs.slice(abs.lastIndexOf('/') + 1)
    const re = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$')
    const matches = this.list(dir)
      .filter((e) => re.test(e.name) && !e.name.startsWith('.'))
      .map((e) => (pattern.startsWith('/') ? `${dir === '/' ? '' : dir}/${e.name}` : pattern.includes('/') ? `${pattern.slice(0, pattern.lastIndexOf('/'))}/${e.name}` : e.name))
    return matches.length ? matches : [pattern]
  }

  /** Parcours récursif (find, grep -r). */
  walk(path: string): string[] {
    const n = this.node(path)
    if (!n) return []
    if (n.type === 'file') return [path]
    const out: string[] = []
    for (const e of this.list(path)) out.push(...this.walk(`${path === '/' ? '' : path}/${e.name}`))
    return out
  }

  dirs(path: string): string[] {
    const n = this.node(path)
    if (!n || n.type !== 'dir') return []
    const out = [path]
    for (const e of this.list(path)) if (e.dir) out.push(...this.dirs(`${path === '/' ? '' : path}/${e.name}`))
    return out
  }
}
