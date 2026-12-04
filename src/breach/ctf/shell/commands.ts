/**
 * Commandes du terminal scripté. Chaque commande est une fonction pure
 * (arguments + entrée standard → sortie) exécutée sur le système de fichiers de la mission.
 */
import { fromBase64, hex, latin1, sha256, toBase64 } from '../core/encoding'
import type { Shell } from './shell'

export interface CmdResult {
  out: string
  err?: string
  code?: number
  /** Ouvre le paginateur (less) avec ce texte */
  pager?: { text: string; name: string }
  clear?: boolean
  /** Lignes affichées progressivement (animation d'exécution) */
  stream?: string[]
}

export interface CmdCtx {
  args: string[]
  stdin: string | null
  sh: Shell
  /** Sortie vers le terminal (couleurs grep) */
  tty: boolean
  env: Record<string, string>
}

export type Command = (ctx: CmdCtx) => CmdResult

const RED = '\x1b[1;31m'
const MAG = '\x1b[35m'
const CYAN = '\x1b[36m'
const GREEN = '\x1b[32m'
const BLUE = '\x1b[1;34m'
const RESET = '\x1b[0m'

const ok = (out: string): CmdResult => ({ out, code: 0 })
const fail = (err: string, code = 1): CmdResult => ({ out: '', err, code })
const lines = (t: string) => (t.endsWith('\n') ? t.slice(0, -1) : t).split('\n')
const join = (ls: string[]) => (ls.length ? ls.join('\n') + '\n' : '')

/** Analyse d'options courtes groupées (-inA 2) et longues (--color=auto). */
function getopt(args: string[], withValue: string, longWithValue: string[] = []) {
  const flags = new Set<string>()
  const values = new Map<string, string>()
  const rest: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--') {
      rest.push(...args.slice(i + 1))
      break
    }
    if (a.startsWith('--') && a.length > 2) {
      const [k, v] = a.slice(2).split('=')
      if (v !== undefined) values.set(k, v)
      else if (longWithValue.includes(k)) values.set(k, args[++i] ?? '')
      else flags.add(k)
    } else if (a.startsWith('-') && a.length > 1 && !/^-\d+$/.test(a)) {
      for (let j = 1; j < a.length; j++) {
        const f = a[j]
        if (withValue.includes(f)) {
          const v = a.slice(j + 1) || args[++i] || ''
          values.set(f, v)
          break
        }
        flags.add(f)
      }
    } else rest.push(a)
  }
  return { flags, values, rest }
}

/** Lit les fichiers donnés (ou l'entrée standard). */
function inputs(ctx: CmdCtx, files: string[], name: string, decompress = false): { name: string; text: string }[] | CmdResult {
  if (!files.length) return [{ name: '(entrée standard)', text: ctx.stdin ?? '' }]
  const out: { name: string; text: string }[] = []
  for (const f of files) {
    const p = ctx.sh.resolve(f)
    if (!ctx.sh.vfs.exists(p)) return fail(`${name}: ${f}: Aucun fichier ou dossier de ce type`, 2)
    if (ctx.sh.vfs.isDir(p)) return fail(`${name}: ${f}: est un dossier`, 2)
    const t = ctx.sh.vfs.readText(p, decompress)
    if (t === null) {
      const c = ctx.sh.vfs.content(p)
      if (c?.kind === 'text' && c.gz) return fail(`${name}: ${f}: fichier compressé (gzip) — utilisez zcat / zgrep`, 2)
      const b = ctx.sh.vfs.readBytes(p)!
      out.push({ name: f, text: latin1(b.slice(0, 4096)).replace(/[^\x09\x0a\x20-\x7e]/g, '�') })
    } else out.push({ name: f, text: t })
  }
  return out
}
const isResult = (x: unknown): x is CmdResult => !Array.isArray(x)

/** Conversion d'un motif grep (BRE/ERE/fixe) en RegExp JavaScript. */
function grepRegex(pattern: string, flags: Set<string>): RegExp {
  let src = pattern
  if (flags.has('F')) src = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  else if (!flags.has('E') && !flags.has('P')) src = pattern.replace(/\\\|/g, '|').replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\+/g, '+').replace(/\\\?/g, '?')
  if (flags.has('w')) src = `\\b(?:${src})\\b`
  try {
    return new RegExp(src, flags.has('i') ? 'gi' : 'g')
  } catch {
    return new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags.has('i') ? 'gi' : 'g')
  }
}

function highlight(line: string, re: RegExp) {
  re.lastIndex = 0
  return line.replace(re, (m) => (m ? `${RED}${m}${RESET}` : m))
}

const grep = (decompress: boolean, name: string): Command => (ctx) => {
  const { flags, values, rest } = getopt(ctx.args, 'ABCmef', ['color', 'colour', 'include'])
  const pattern = values.get('e') ?? values.get('f') ?? rest.shift()
  if (pattern === undefined) return fail(`Usage : ${name} [OPTION]... MOTIF [FICHIER]...`, 2)
  let files = rest
  if (flags.has('r') || flags.has('R')) {
    const roots = files.length ? files : ['.']
    files = roots.flatMap((r) => ctx.sh.vfs.walk(ctx.sh.resolve(r)))
  }
  const src = inputs(ctx, files, name, decompress)
  if (isResult(src)) return src
  const re = grepRegex(pattern, flags)
  const after = Number(values.get('A') ?? values.get('C') ?? 0)
  const before = Number(values.get('B') ?? values.get('C') ?? 0)
  const max = values.has('m') ? Number(values.get('m')) : Infinity
  const color = ctx.tty && values.get('color') !== 'never'
  const multi = src.length > 1 && !flags.has('h')
  const out: string[] = []
  let total = 0
  for (const f of src) {
    const ls = lines(f.text)
    const hits: number[] = []
    ls.forEach((l, i) => {
      re.lastIndex = 0
      const m = re.test(l)
      if (m !== flags.has('v') && hits.length < max) hits.push(i)
    })
    total += hits.length
    if (flags.has('l')) {
      if (hits.length) out.push(color ? `${MAG}${f.name}${RESET}` : f.name)
      continue
    }
    if (flags.has('c')) {
      out.push(multi ? `${f.name}:${hits.length}` : String(hits.length))
      continue
    }
    const shown = new Set<number>()
    let lastPrinted = -2
    for (const h of hits) {
      for (let i = Math.max(0, h - before); i <= Math.min(ls.length - 1, h + after); i++) {
        if (shown.has(i)) continue
        if ((after || before) && lastPrinted >= 0 && i > lastPrinted + 1) out.push(color ? `${CYAN}--${RESET}` : '--')
        shown.add(i)
        lastPrinted = i
        const isHit = hits.includes(i)
        let text = ls[i]
        if (flags.has('o') && isHit && !flags.has('v')) {
          re.lastIndex = 0
          for (const m of text.matchAll(re)) out.push((multi ? `${f.name}:` : '') + (color ? `${RED}${m[0]}${RESET}` : m[0]))
          continue
        }
        if (color && isHit && !flags.has('v')) text = highlight(text, re)
        const sep = isHit ? ':' : '-'
        const prefix = (multi ? (color ? `${MAG}${f.name}${CYAN}${sep}${RESET}` : `${f.name}${sep}`) : '') + (flags.has('n') ? (color ? `${GREEN}${i + 1}${CYAN}${sep}${RESET}` : `${i + 1}${sep}`) : '')
        out.push(prefix + text)
      }
    }
  }
  return { out: join(out), code: total ? 0 : 1 }
}

function headTail(isTail: boolean): Command {
  return (ctx) => {
    let n = 10
    let fromStart = false
    const files: string[] = []
    for (let i = 0; i < ctx.args.length; i++) {
      const a = ctx.args[i]
      if (a === '-n') {
        const v = ctx.args[++i] ?? '10'
        fromStart = v.startsWith('+')
        n = Math.abs(parseInt(v, 10))
      } else if (/^-n[+]?\d+$/.test(a)) {
        fromStart = a[2] === '+'
        n = parseInt(a.replace(/^-n\+?/, ''), 10)
      } else if (/^-\d+$/.test(a)) n = parseInt(a.slice(1), 10)
      else if (a === '-f') return fail(`${isTail ? 'tail' : 'head'}: -f non disponible (journaux figés de l'enquête)`)
      else files.push(a)
    }
    const src = inputs(ctx, files, isTail ? 'tail' : 'head')
    if (isResult(src)) return src
    const out: string[] = []
    for (const f of src) {
      if (src.length > 1) out.push(`==> ${f.name} <==`)
      const ls = lines(f.text)
      out.push(...(isTail ? (fromStart ? ls.slice(Math.max(0, n - 1)) : ls.slice(-n)) : ls.slice(0, n)))
    }
    return ok(join(out))
  }
}

/** Fuseau du serveur d'archives : CET (UTC+1) en mars 2046. */
const LOCAL_OFFSET = 60
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Interprète une date ; renvoie des millisecondes UTC. */
export function parseDate(s: string): number | null {
  const t = s.trim()
  if (/^@\d+$/.test(t)) return Number(t.slice(1)) * 1000
  let m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?\s*(Z|UTC|GMT|CET|[+-]\d{2}:?\d{2})?$/i.exec(t)
  if (m) {
    const [, y, mo, d, h, mi, se, tz] = m
    const base = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se)
    if (!tz || /^CET$/i.test(tz)) return base - LOCAL_OFFSET * 60000
    if (/^(Z|UTC|GMT)$/i.test(tz)) return base
    const sign = tz[0] === '-' ? -1 : 1
    const off = parseInt(tz.slice(1, 3), 10) * 60 + parseInt(tz.slice(-2), 10)
    return base - sign * off * 60000
  }
  m = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})(?:\s+(\d{4}))?$/i.exec(t)
  if (m) {
    const mo = MONTHS.findIndex((x) => x.toLowerCase() === m![1].toLowerCase())
    return Date.UTC(m[6] ? +m[6] : 2046, mo, +m[2], +m[3], +m[4], +m[5]) - LOCAL_OFFSET * 60000
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]) - LOCAL_OFFSET * 60000
  return null
}

export function formatDate(ms: number, utc: boolean, fmt?: string): string {
  const d = new Date(ms + (utc ? 0 : LOCAL_OFFSET * 60000))
  const p = (n: number) => String(n).padStart(2, '0')
  const parts: Record<string, string> = {
    Y: String(d.getUTCFullYear()),
    m: p(d.getUTCMonth() + 1),
    d: p(d.getUTCDate()),
    H: p(d.getUTCHours()),
    M: p(d.getUTCMinutes()),
    S: p(d.getUTCSeconds()),
    Z: utc ? 'UTC' : 'CET',
    z: utc ? '+0000' : '+0100',
    a: DAYS[d.getUTCDay()],
    b: MONTHS[d.getUTCMonth()],
    s: String(Math.floor(ms / 1000)),
  }
  parts.T = `${parts.H}:${parts.M}:${parts.S}`
  parts.F = `${parts.Y}-${parts.m}-${parts.d}`
  if (fmt) return fmt.replace(/%([YmdHMSZzabsTF%])/g, (_, k) => (k === '%' ? '%' : parts[k]))
  return `${parts.a} ${parts.b} ${String(d.getUTCDate()).padStart(2, ' ')} ${parts.T} ${parts.Z} ${parts.Y}`
}

/** Extraction de chaînes imprimables (ASCII ou UTF-16LE). */
export function extractStrings(bytes: Uint8Array, min = 4, utf16 = false): string[] {
  const found: { at: number; s: string }[] = []
  const step = utf16 ? 2 : 1
  // En UTF-16, les chaînes peuvent commencer à un décalage pair ou impair : on balaie les deux.
  for (let align = 0; align < step; align++) {
    let cur = ''
    let start = align
    for (let i = align; i + step - 1 < bytes.length; i += step) {
      const c = bytes[i]
      const printable = (c >= 0x20 && c < 0x7f) || c === 0x09
      if (printable && (!utf16 || bytes[i + 1] === 0)) {
        if (!cur) start = i
        cur += String.fromCharCode(c)
      } else {
        if (cur.length >= min) found.push({ at: start, s: cur })
        cur = ''
      }
    }
    if (cur.length >= min) found.push({ at: start, s: cur })
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.s)
}

export const MAN: Record<string, string> = {
  grep: 'grep [-i -v -n -c -o -w -l -E -F -r] [-A n] [-B n] [-C n] MOTIF [FICHIER...]\n  Cherche les lignes correspondant à MOTIF (expression régulière).\n  -i ignore la casse · -v inverse · -n numéros de ligne · -c compte · -o seulement la correspondance\n  -E regex étendue · -A/-B/-C lignes de contexte · -r récursif',
  zgrep: 'zgrep : comme grep, sur des fichiers compressés .gz',
  zcat: 'zcat FICHIER.gz : affiche le contenu décompressé',
  less: 'less FICHIER  ou  commande | less\n  Espace/f page suivante · b page précédente · j/k ligne · g/G début/fin · /motif rechercher · n suivant · q quitter',
  head: 'head [-n N] [FICHIER] : premières lignes',
  tail: 'tail [-n N | -n +N] [FICHIER] : dernières lignes (ou à partir de la ligne N)',
  cat: 'cat [-n] FICHIER... : affiche le contenu',
  wc: 'wc [-l -w -c] [FICHIER] : compte lignes, mots, octets',
  sort: 'sort [-n -r -u -k N -t SEP] : trie les lignes',
  uniq: 'uniq [-c -d -u] : supprime les doublons consécutifs (souvent après sort)',
  cut: "cut -d SEP -f LISTE | -c LISTE : extrait des colonnes (ex. cut -d' ' -f1,3)",
  awk: "awk [-F SEP] '[/regex/ | $N == \"val\" | $N ~ /re/] {print $1, $NF}' [FICHIER]",
  tr: "tr [-d] [-s] JEU1 [JEU2] : traduit ou supprime des caractères (ex. tr 'a-z' 'A-Z')",
  base64: 'base64 [-d] [FICHIER] : encode ou décode (-d) du Base64. Ex : echo TUVN... | base64 -d',
  date: 'date [-u] [-d DATE] [+FORMAT] : affiche une date en heure locale (CET) ou UTC (-u)\n  Ex : date -d "2046-03-12T02:16:02Z"   date -u -d "Mar 12 03:14:37"',
  find: 'find [CHEMIN] [-name MOTIF] [-type f|d]',
  ls: 'ls [-l -a -h] [CHEMIN]',
  strings: 'strings [-n MIN] [-e l] FICHIER : chaînes imprimables (-e l : UTF-16LE, little-endian)',
  xxd: 'xxd [-s DÉCALAGE] [-l LONGUEUR] [-c COLONNES] FICHIER : vidage hexadécimal (décalages en 0x.. acceptés)',
  hexdump: 'hexdump -C FICHIER : vidage hexadécimal canonique',
  sha256sum: 'sha256sum FICHIER : empreinte SHA-256',
  file: 'file FICHIER : identifie le type de fichier',
  echo: 'echo [-n] TEXTE',
  history: 'history : commandes saisies',
}

export const COMMON: Record<string, Command> = {
  help: (ctx) => ok(`Commandes disponibles :\n  ${ctx.sh.commandNames().join('  ')}\nman <commande> pour l'aide détaillée · Tab complète · ↑/↓ historique · Ctrl+C annule · Ctrl+L efface\n`),
  man: (ctx) => {
    const c = ctx.args[0]
    if (!c) return fail('Quelle page de manuel voulez-vous ?')
    const page = MAN[c] ?? ctx.sh.manPages[c]
    return page ? ok(page + '\n') : fail(`Pas d'entrée de manuel pour ${c}`)
  },
  clear: () => ({ out: '', clear: true }),
  pwd: (ctx) => ok(ctx.sh.cwd + '\n'),
  whoami: (ctx) => ok(ctx.sh.user + '\n'),
  hostname: (ctx) => ok(ctx.sh.host + '\n'),
  history: (ctx) => ok(join(ctx.sh.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`))),
  echo: (ctx) => {
    const noNl = ctx.args[0] === '-n'
    const text = (noNl ? ctx.args.slice(1) : ctx.args).filter((a) => a !== '-e').join(' ')
    return ok(text + (noNl ? '' : '\n'))
  },
  cd: (ctx) => {
    const target = ctx.sh.resolve(ctx.args[0] ?? '~')
    if (!ctx.sh.vfs.exists(target)) return fail(`cd: ${ctx.args[0]}: Aucun fichier ou dossier de ce type`)
    if (!ctx.sh.vfs.isDir(target)) return fail(`cd: ${ctx.args[0]}: N'est pas un dossier`)
    ctx.sh.cwd = target
    return ok('')
  },
  ls: (ctx) => {
    const { flags, rest } = getopt(ctx.args, '')
    const targets = rest.length ? rest : ['.']
    const out: string[] = []
    for (const t of targets) {
      const p = ctx.sh.resolve(t)
      if (!ctx.sh.vfs.exists(p)) return fail(`ls: impossible d'accéder à '${t}': Aucun fichier ou dossier de ce type`, 2)
      const entries = ctx.sh.vfs.isDir(p) ? ctx.sh.vfs.list(p).filter((e) => flags.has('a') || !e.name.startsWith('.')) : [{ name: t, dir: false }]
      if (targets.length > 1) out.push(`${t}:`)
      if (flags.has('l')) {
        for (const e of entries) {
          const full = ctx.sh.vfs.isDir(p) ? `${p === '/' ? '' : p}/${e.name}` : p
          const size = e.dir ? 4096 : ctx.sh.vfs.size(full)
          const h = flags.has('h') ? humanSize(size) : String(size)
          const c = ctx.sh.vfs.content(full)
          const mtime = (c && 'mtime' in c && c.mtime) || 'Mar 12 06:00'
          out.push(`${e.dir ? 'drwxr-xr-x' : '-rw-r-----'} 1 ${e.dir ? 'root' : 'root'} adm ${h.padStart(8)} ${mtime} ${ctx.tty && e.dir ? `${BLUE}${e.name}${RESET}` : e.name}`)
        }
      } else out.push(entries.map((e) => (ctx.tty && e.dir ? `${BLUE}${e.name}${RESET}` : e.name)).join('  '))
    }
    return ok(join(out))
  },
  cat: (ctx) => {
    const { flags, rest } = getopt(ctx.args, '')
    const src = inputs(ctx, rest, 'cat')
    if (isResult(src)) return src
    const text = src.map((f) => f.text).join('')
    if (flags.has('n')) return ok(join(lines(text).map((l, i) => `${String(i + 1).padStart(6)}\t${l}`)))
    return ok(text.endsWith('\n') || !text ? text : text + '\n')
  },
  zcat: (ctx) => {
    const src = inputs(ctx, ctx.args, 'zcat', true)
    if (isResult(src)) return src
    return ok(src.map((f) => f.text).join(''))
  },
  less: (ctx) => {
    if (ctx.args.length) {
      const src = inputs(ctx, ctx.args.slice(0, 1), 'less')
      if (isResult(src)) return src
      return { out: '', pager: { text: src[0].text, name: ctx.args[0] } }
    }
    return { out: '', pager: { text: ctx.stdin ?? '', name: '(entrée standard)' } }
  },
  grep: grep(false, 'grep'),
  zgrep: grep(true, 'zgrep'),
  head: headTail(false),
  tail: headTail(true),
  wc: (ctx) => {
    const { flags, rest } = getopt(ctx.args, '')
    const src = inputs(ctx, rest, 'wc')
    if (isResult(src)) return src
    const all = !flags.has('l') && !flags.has('w') && !flags.has('c')
    const out = src.map((f) => {
      const l = (f.text.match(/\n/g) ?? []).length
      const w = f.text.split(/\s+/).filter(Boolean).length
      const c = new TextEncoder().encode(f.text).length
      const cols = [all || flags.has('l') ? l : null, all || flags.has('w') ? w : null, all || flags.has('c') ? c : null].filter((x) => x !== null)
      return cols.map((x) => String(x).padStart(rest.length ? 7 : 1)).join(' ') + (rest.length ? ` ${f.name}` : '')
    })
    return ok(join(out))
  },
  sort: (ctx) => {
    const { flags, values, rest } = getopt(ctx.args, 'kt')
    const src = inputs(ctx, rest, 'sort')
    if (isResult(src)) return src
    let ls = src.flatMap((f) => lines(f.text)).filter((l, i, a) => !(i === a.length - 1 && l === ''))
    const sep = values.get('t')
    const k = values.has('k') ? parseInt(values.get('k')!, 10) : 0
    const key = (l: string) => (k ? (sep ? l.split(sep) : l.trim().split(/\s+/))[k - 1] ?? '' : l)
    const numeric = flags.has('n') || flags.has('g') || /n/.test(values.get('k') ?? '')
    ls.sort((a, b) => (numeric ? parseFloat(key(a)) - parseFloat(key(b)) || key(a).localeCompare(key(b)) : key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
    if (flags.has('r')) ls.reverse()
    if (flags.has('u')) ls = ls.filter((l, i) => i === 0 || key(l) !== key(ls[i - 1]))
    return ok(join(ls))
  },
  uniq: (ctx) => {
    const { flags, rest } = getopt(ctx.args, '')
    const src = inputs(ctx, rest, 'uniq')
    if (isResult(src)) return src
    const ls = src.flatMap((f) => lines(f.text))
    const groups: { line: string; n: number }[] = []
    for (const l of ls) {
      const g = groups[groups.length - 1]
      if (g && g.line === l) g.n++
      else groups.push({ line: l, n: 1 })
    }
    const kept = groups.filter((g) => (flags.has('d') ? g.n > 1 : flags.has('u') ? g.n === 1 : true))
    return ok(join(kept.map((g) => (flags.has('c') ? `${String(g.n).padStart(7)} ${g.line}` : g.line))))
  },
  cut: (ctx) => {
    const { values, rest } = getopt(ctx.args, 'dfc')
    const src = inputs(ctx, rest, 'cut')
    if (isResult(src)) return src
    const spec = values.get('f') ?? values.get('c')
    if (!spec) return fail('cut: vous devez spécifier une liste de champs (-f) ou de caractères (-c)')
    const idx = (n: number) =>
      spec.split(',').some((r) => {
        const [a, b] = r.split('-')
        const lo = a ? parseInt(a, 10) : 1
        const hi = r.includes('-') ? (b ? parseInt(b, 10) : Infinity) : lo
        return n >= lo && n <= hi
      })
    const sep = values.get('d') ?? '\t'
    const out = src.flatMap((f) => lines(f.text)).map((l) => {
      if (values.has('c')) return [...l].filter((_, i) => idx(i + 1)).join('')
      if (!l.includes(sep)) return l
      return l
        .split(sep)
        .filter((_, i) => idx(i + 1))
        .join(sep)
    })
    return ok(join(out))
  },
  awk: (ctx) => {
    const { values, rest } = getopt(ctx.args, 'F')
    const prog = rest.shift()
    if (!prog) return fail("Usage : awk [-F SEP] 'programme' [FICHIER]")
    const src = inputs(ctx, rest, 'awk')
    if (isResult(src)) return src
    const m = /^\s*(?:(\/(?:[^/\\]|\\.)*\/)|(\$\w+|NR)\s*(==|!=|~|>|<|>=|<=)\s*("(?:[^"]*)"|\/(?:[^/\\]|\\.)*\/|[\w.:-]+))?\s*(?:\{\s*print\s*([^}]*)\})?\s*$/.exec(prog)
    if (!m) return fail("awk: programme non pris en charge. Exemples : '{print $1}'  '/sshd/ {print $5}'  '$9 == \"404\" {print $1}'")
    const [, regexPat, lhs, op, rhs, printExpr] = m
    const sep = values.get('F')
    const out: string[] = []
    src.forEach((f) =>
      lines(f.text).forEach((l, nr) => {
        const fields = sep ? l.split(sep.length === 1 ? sep : new RegExp(sep)) : l.trim().split(/\s+/)
        const val = (tok: string) => (tok === 'NR' ? String(nr + 1) : tok === '$0' ? l : tok === '$NF' ? fields[fields.length - 1] ?? '' : /^\$\d+$/.test(tok) ? fields[parseInt(tok.slice(1), 10) - 1] ?? '' : tok)
        if (regexPat && !new RegExp(regexPat.slice(1, -1)).test(l)) return
        if (lhs) {
          const a = val(lhs)
          const b = rhs.startsWith('"') ? rhs.slice(1, -1) : rhs
          const pass =
            op === '~' ? new RegExp(b.replace(/^\/|\/$/g, '')).test(a) : op === '==' ? a === b : op === '!=' ? a !== b : op === '>' ? parseFloat(a) > parseFloat(b) : op === '<' ? parseFloat(a) < parseFloat(b) : op === '>=' ? parseFloat(a) >= parseFloat(b) : parseFloat(a) <= parseFloat(b)
          if (!pass) return
        }
        if (!printExpr || !printExpr.trim()) {
          out.push(l)
          return
        }
        const parts = printExpr.split(',').map((p) =>
          p
            .trim()
            .split(/\s+/)
            .map((t) => (t.startsWith('"') ? t.replace(/^"|"$/g, '') : val(t)))
            .join(''),
        )
        out.push(parts.join(' '))
      }),
    )
    return ok(join(out))
  },
  tr: (ctx) => {
    const { flags, rest } = getopt(ctx.args, '')
    const expand = (s: string) => s.replace(/(\w)-(\w)/g, (_, a: string, b: string) => Array.from({ length: b.charCodeAt(0) - a.charCodeAt(0) + 1 }, (_, i) => String.fromCharCode(a.charCodeAt(0) + i)).join('')).replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    const set1 = expand(rest[0] ?? '')
    const set2 = expand(rest[1] ?? '')
    let text = ctx.stdin ?? ''
    if (flags.has('d')) text = [...text].filter((c) => !set1.includes(c)).join('')
    else if (set2) text = [...text].map((c) => (set1.includes(c) ? set2[Math.min(set1.indexOf(c), set2.length - 1)] : c)).join('')
    if (flags.has('s')) {
      const sq = set2 || set1
      text = text.replace(new RegExp(`([${sq.replace(/[\]\\^-]/g, '\\$&')}])\\1+`, 'g'), '$1')
    }
    return ok(text)
  },
  base64: (ctx) => {
    const { flags, rest } = getopt(ctx.args, 'w')
    const src = inputs(ctx, rest, 'base64')
    if (isResult(src)) return src
    const text = src.map((f) => f.text).join('')
    if (flags.has('d') || flags.has('decode')) {
      const b = fromBase64(text)
      if (!b) return fail('base64: entrée non valide')
      return ok(latin1(b))
    }
    return ok(toBase64(text) + '\n')
  },
  date: (ctx) => {
    const { flags, values, rest } = getopt(ctx.args, 'd', ['date'])
    const utc = flags.has('u') || ctx.env.TZ === 'UTC'
    const input = values.get('d') ?? values.get('date')
    const ms = input !== undefined ? parseDate(input) : Date.UTC(2046, 2, 12, 5, 42, 10)
    if (ms === null) return fail(`date: date non valide « ${input} »`)
    const fmt = rest.find((r) => r.startsWith('+'))?.slice(1)
    return ok(formatDate(ms, utc, fmt) + '\n')
  },
  find: (ctx) => {
    const root = ctx.args[0] && !ctx.args[0].startsWith('-') ? ctx.args[0] : '.'
    const i = ctx.args.indexOf('-name')
    const it = ctx.args.indexOf('-iname')
    const t = ctx.args.indexOf('-type')
    const pat = i >= 0 ? ctx.args[i + 1] : it >= 0 ? ctx.args[it + 1] : null
    const type = t >= 0 ? ctx.args[t + 1] : null
    const base = ctx.sh.resolve(root)
    if (!ctx.sh.vfs.exists(base)) return fail(`find: '${root}': Aucun fichier ou dossier de ce type`)
    const re = pat ? new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', it >= 0 ? 'i' : '') : null
    const all = [...(type !== 'f' ? ctx.sh.vfs.dirs(base) : []), ...(type !== 'd' ? ctx.sh.vfs.walk(base) : [])]
    const shown = all
      .filter((p) => !re || re.test(p.slice(p.lastIndexOf('/') + 1)))
      .sort()
      .map((p) => (root.startsWith('/') ? p : '.' + p.slice(base.length === 1 ? 0 : base.length)))
    return ok(join(shown))
  },
  file: (ctx) => {
    const out: string[] = []
    for (const f of ctx.args) {
      const p = ctx.sh.resolve(f)
      if (!ctx.sh.vfs.exists(p)) {
        out.push(`${f}: cannot open \`${f}' (No such file or directory)`)
        continue
      }
      if (ctx.sh.vfs.isDir(p)) {
        out.push(`${f}: directory`)
        continue
      }
      const custom = ctx.sh.fileMagic[p]
      const c = ctx.sh.vfs.content(p)!
      if (custom) out.push(`${f}: ${custom}`)
      else if (c.kind === 'virtual') out.push(`${f}: ${c.blob.magic}`)
      else if (c.kind === 'text' && c.gz) out.push(`${f}: gzip compressed data, from Unix, original size modulo 2^32 ${ctx.sh.vfs.readText(p, true)!.length}`)
      else if (c.kind === 'text') out.push(`${f}: ${/\.csv$/.test(f) ? 'CSV ASCII text' : 'ASCII text'}`)
      else {
        const b = ctx.sh.vfs.readBytes(p)!
        out.push(`${f}: ${b[0] === 0x7f && b[1] === 0x45 ? 'ELF 64-bit LSB executable, x86-64' : b[0] === 0x89 && b[1] === 0x50 ? 'PNG image data' : 'data'}`)
      }
    }
    return ok(join(out))
  },
  strings: (ctx) => {
    const { values, rest } = getopt(ctx.args, 'ne')
    const min = Number(values.get('n') ?? 4)
    const enc = values.get('e') ?? 's'
    const f = rest[0]
    if (!f) return fail('Usage : strings [-n MIN] [-e l] FICHIER')
    const p = ctx.sh.resolve(f)
    const c = ctx.sh.vfs.content(p)
    if (!c) return fail(`strings: '${f}': Aucun fichier de ce type`)
    if (c.kind === 'virtual') return ok(join((enc === 'l' ? c.blob.utf16() : c.blob.ascii()).filter((s) => s.length >= min)))
    const b = ctx.sh.vfs.readBytes(p)!
    return ok(join(extractStrings(b, min, enc === 'l')))
  },
  xxd: (ctx) => hexDump(ctx, false),
  hexdump: (ctx) => hexDump(ctx, true),
  sha256sum: (ctx) => {
    const out: string[] = []
    for (const f of ctx.args) {
      const p = ctx.sh.resolve(f)
      const b = ctx.sh.vfs.readBytes(p)
      if (!b) return fail(`sha256sum: ${f}: Aucun fichier ou dossier de ce type`)
      out.push(`${sha256(b)}  ${f}`)
    }
    return ok(join(out))
  },
}

function humanSize(n: number) {
  if (n < 1024) return String(n)
  const u = ['K', 'M', 'G', 'T']
  let v = n
  let i = -1
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)}${u[i]}`
}

function hexDump(ctx: CmdCtx, canonical: boolean): CmdResult {
  const { values, rest } = getopt(ctx.args.filter((a) => a !== '-C'), 'slc')
  const f = rest[0]
  if (!f) return fail(`Usage : ${canonical ? 'hexdump -C' : 'xxd [-s DÉCALAGE] [-l LONGUEUR]'} FICHIER`)
  const p = ctx.sh.resolve(f)
  const b = ctx.sh.vfs.readBytes(p)
  if (!b) return fail(`${canonical ? 'hexdump' : 'xxd'}: ${f}: Aucun fichier ou dossier de ce type`)
  const num = (s?: string) => (s === undefined ? undefined : s.startsWith('0x') ? parseInt(s, 16) : parseInt(s, 10))
  const start = num(values.get('s')) ?? 0
  const len = Math.min(num(values.get('l')) ?? 1024, 16384)
  const cols = num(values.get('c')) ?? 16
  const slice = b.slice(start, start + len)
  const out: string[] = []
  for (let i = 0; i < slice.length; i += cols) {
    const chunk = Array.from(slice.slice(i, i + cols))
    const ascii = chunk.map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('')
    if (canonical) {
      const h = chunk.map((x) => hex(x)).join(' ')
      out.push(`${hex(start + i, 8)}  ${h.padEnd(cols * 3 - 1)}  |${ascii}|`)
    } else {
      const pairs: string[] = []
      for (let j = 0; j < chunk.length; j += 2) pairs.push(chunk.slice(j, j + 2).map((x) => hex(x)).join(''))
      out.push(`${hex(start + i, 8)}: ${pairs.join(' ').padEnd(Math.ceil(cols / 2) * 5 - 1)}  ${ascii}`)
    }
  }
  if (!slice.length) out.push(`(aucun octet à partir du décalage ${start})`)
  if ((num(values.get('l')) ?? 0) > 16384) out.push('(sortie limitée à 16 Kio)')
  return ok(join(out))
}
