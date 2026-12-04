/**
 * Mission 4 — vidage mémoire fictif du poste Windows ARCHIVE-WS01 (sortie au format Volatility 3).
 *
 * Indicateurs réalistes : un `svchost.exe` lancé par explorer.exe (au lieu de services.exe) depuis
 * C:\Users\Public\Libraries, connexion sortante vers 203.0.113.66:8443, région RWX avec en-tête MZ.
 * Faux positif classique : régions RWX JIT de msedge.exe. La clé est stockée en UTF-16LE.
 */
import { rng } from '../core/rng'
import type { Command } from '../shell/commands'
import { Shell } from '../shell/shell'
import { VFS, type VirtualBlob } from '../shell/vfs'

export const MEM_ANSWERS = { pid: 2046, c2: '203.0.113.66:8443', key: 'LUX_2046' }
const DUMP = '/cases/archive-ws01/memdump.raw'
const BANNER = 'Volatility 3 Framework 2.7.0\nProgress:  100.00\t\tPDB scanning finished                        \n\n'

interface Proc {
  pid: number
  ppid: number
  name: string
  threads: number
  handles: number | 'N/A'
  session: number | 'N/A'
  created: string
  cmd: string
  path: string
}

const T = (h: number, m: number, s: number, d = 11) => `2046-03-${d} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.000000 UTC`

const PROCS: Proc[] = [
  { pid: 4, ppid: 0, name: 'System', threads: 162, handles: 'N/A', session: 'N/A', created: T(6, 58, 2), cmd: '-', path: '-' },
  { pid: 108, ppid: 4, name: 'Registry', threads: 4, handles: 0, session: 'N/A', created: T(6, 57, 58), cmd: '-', path: '-' },
  { pid: 392, ppid: 4, name: 'smss.exe', threads: 2, handles: 53, session: 'N/A', created: T(6, 58, 2), cmd: '\\SystemRoot\\System32\\smss.exe', path: 'C:\\Windows\\System32\\smss.exe' },
  { pid: 512, ppid: 496, name: 'csrss.exe', threads: 11, handles: 512, session: 0, created: T(6, 58, 4), cmd: '%SystemRoot%\\system32\\csrss.exe ObjectDirectory=\\Windows SharedSection=1024,20480,768', path: 'C:\\Windows\\System32\\csrss.exe' },
  { pid: 588, ppid: 496, name: 'wininit.exe', threads: 1, handles: 160, session: 0, created: T(6, 58, 4), cmd: 'wininit.exe', path: 'C:\\Windows\\System32\\wininit.exe' },
  { pid: 600, ppid: 580, name: 'csrss.exe', threads: 13, handles: 498, session: 1, created: T(6, 58, 4), cmd: '%SystemRoot%\\system32\\csrss.exe ObjectDirectory=\\Windows', path: 'C:\\Windows\\System32\\csrss.exe' },
  { pid: 680, ppid: 588, name: 'services.exe', threads: 6, handles: 640, session: 0, created: T(6, 58, 5), cmd: 'C:\\Windows\\system32\\services.exe', path: 'C:\\Windows\\System32\\services.exe' },
  { pid: 700, ppid: 588, name: 'lsass.exe', threads: 9, handles: 1302, session: 0, created: T(6, 58, 5), cmd: 'C:\\Windows\\system32\\lsass.exe', path: 'C:\\Windows\\System32\\lsass.exe' },
  { pid: 812, ppid: 680, name: 'svchost.exe', threads: 18, handles: 1150, session: 0, created: T(6, 58, 6), cmd: 'C:\\Windows\\system32\\svchost.exe -k DcomLaunch -p', path: 'C:\\Windows\\System32\\svchost.exe' },
  { pid: 836, ppid: 680, name: 'svchost.exe', threads: 12, handles: 980, session: 0, created: T(6, 58, 6), cmd: 'C:\\Windows\\system32\\svchost.exe -k RPCSS -p', path: 'C:\\Windows\\System32\\svchost.exe' },
  { pid: 904, ppid: 680, name: 'svchost.exe', threads: 22, handles: 1520, session: 0, created: T(6, 58, 7), cmd: 'C:\\Windows\\system32\\svchost.exe -k netsvcs -p -s Schedule', path: 'C:\\Windows\\System32\\svchost.exe' },
  { pid: 988, ppid: 588, name: 'fontdrvhost.ex', threads: 5, handles: 40, session: 0, created: T(6, 58, 7), cmd: '"fontdrvhost.exe"', path: 'C:\\Windows\\System32\\fontdrvhost.exe' },
  { pid: 1012, ppid: 680, name: 'svchost.exe', threads: 9, handles: 410, session: 0, created: T(6, 58, 8), cmd: 'C:\\Windows\\System32\\svchost.exe -k LocalServiceNetworkRestricted -p', path: 'C:\\Windows\\System32\\svchost.exe' },
  { pid: 1104, ppid: 680, name: 'svchost.exe', threads: 7, handles: 300, session: 0, created: T(6, 58, 8), cmd: 'C:\\Windows\\system32\\svchost.exe -k NetworkService -p -s Dnscache', path: 'C:\\Windows\\System32\\svchost.exe' },
  { pid: 1236, ppid: 680, name: 'svchost.exe', threads: 10, handles: 352, session: 0, created: T(6, 58, 9), cmd: 'C:\\Windows\\System32\\svchost.exe -k LocalSystemNetworkRestricted -p', path: 'C:\\Windows\\System32\\svchost.exe' },
  { pid: 1520, ppid: 680, name: 'spoolsv.exe', threads: 8, handles: 440, session: 0, created: T(6, 58, 12), cmd: 'C:\\Windows\\System32\\spoolsv.exe', path: 'C:\\Windows\\System32\\spoolsv.exe' },
  { pid: 1688, ppid: 680, name: 'ArchiveIndexer', threads: 14, handles: 388, session: 0, created: T(6, 58, 20), cmd: '"C:\\Program Files\\HUMANITY2046\\ArchiveIndexer\\ArchiveIndexer.exe" --service', path: 'C:\\Program Files\\HUMANITY2046\\ArchiveIndexer\\ArchiveIndexer.exe' },
  { pid: 1904, ppid: 680, name: 'MsMpEng.exe', threads: 31, handles: 712, session: 0, created: T(6, 58, 21), cmd: '"C:\\ProgramData\\Microsoft\\Windows Defender\\platform\\4.18.24090-0\\MsMpEng.exe"', path: 'C:\\ProgramData\\Microsoft\\Windows Defender\\platform\\4.18.24090-0\\MsMpEng.exe' },
  { pid: 3120, ppid: 2996, name: 'explorer.exe', threads: 64, handles: 2210, session: 1, created: T(7, 2, 41), cmd: 'C:\\Windows\\Explorer.EXE', path: 'C:\\Windows\\explorer.exe' },
  { pid: 3448, ppid: 3120, name: 'KioskSync.exe', threads: 6, handles: 210, session: 1, created: T(7, 2, 55), cmd: '"C:\\Program Files\\HUMANITY2046\\KioskSync\\KioskSync.exe" --tray', path: 'C:\\Program Files\\HUMANITY2046\\KioskSync\\KioskSync.exe' },
  { pid: 3610, ppid: 3120, name: 'msedge.exe', threads: 41, handles: 1610, session: 1, created: T(8, 14, 3), cmd: '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --profile-directory=Default', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' },
  { pid: 3655, ppid: 3610, name: 'msedge.exe', threads: 18, handles: 320, session: 1, created: T(8, 14, 4), cmd: '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --type=renderer', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' },
  { pid: 4012, ppid: 3120, name: 'notepad.exe', threads: 4, handles: 230, session: 1, created: T(16, 40, 12), cmd: '"C:\\Windows\\system32\\notepad.exe" C:\\Users\\l.haddad\\Documents\\inventaire.txt', path: 'C:\\Windows\\System32\\notepad.exe' },
  { pid: 2046, ppid: 3120, name: 'svchost.exe', threads: 5, handles: 142, session: 1, created: T(2, 16, 9, 12), cmd: '"C:\\Users\\Public\\Libraries\\svchost.exe" -k mnemos --vault=memory --encoding=utf-16le --interval 60', path: 'C:\\Users\\Public\\Libraries\\svchost.exe' },
  { pid: 4380, ppid: 812, name: 'WmiPrvSE.exe', threads: 9, handles: 300, session: 0, created: T(2, 31, 1, 12), cmd: 'C:\\Windows\\system32\\wbem\\wmiprvse.exe', path: 'C:\\Windows\\System32\\wbem\\WmiPrvSE.exe' },
]

const offset = (pid: number) => `0xc80${(pid * 7919).toString(16).padStart(9, '0').slice(-9)}`

const tsv = (header: string[], rows: (string | number)[][]) => BANNER + [header.join('\t'), '', ...rows.map((r) => r.join('\t'))].join('\n') + '\n'

function pslist(filterPid?: number) {
  const rows = [...PROCS]
    .sort((a, b) => a.created.localeCompare(b.created) || a.pid - b.pid)
    .filter((p) => filterPid === undefined || p.pid === filterPid)
    .map((p) => [p.pid, p.ppid, p.name, offset(p.pid), p.threads, p.handles, p.session, 'False', p.created, 'N/A', 'Disabled'])
  return tsv(['PID', 'PPID', 'ImageFileName', 'Offset(V)', 'Threads', 'Handles', 'SessionId', 'Wow64', 'CreateTime', 'ExitTime', 'File output'], rows)
}

function pstree() {
  const out: string[] = []
  const walk = (pid: number, depth: number) => {
    for (const c of PROCS.filter((p) => p.ppid === pid).sort((a, b) => a.pid - b.pid)) {
      out.push(`${'*'.repeat(depth + 1)} ${c.pid}\t${c.ppid}\t${c.name}\t${offset(c.pid)}\t${c.threads}\t${c.handles}\t${c.session}\tFalse\t${c.created}\tN/A\t${c.path}\t${c.cmd}`)
      walk(c.pid, depth + 1)
    }
  }
  // Racines : processus dont le parent n'existe plus (comme explorer.exe, parent userinit terminé)
  const pids = new Set(PROCS.map((p) => p.pid))
  for (const root of PROCS.filter((p) => !pids.has(p.ppid) || p.pid === 4).sort((a, b) => a.pid - b.pid)) {
    if (root.pid !== 4 && pids.has(root.ppid)) continue
    out.push(`* ${root.pid}\t${root.ppid}\t${root.name}\t${offset(root.pid)}\t${root.threads}\t${root.handles}\t${root.session}\tFalse\t${root.created}\tN/A\t${root.path}\t${root.cmd}`)
    walk(root.pid, 1)
  }
  return BANNER + 'PID\tPPID\tImageFileName\tOffset(V)\tThreads\tHandles\tSessionId\tWow64\tCreateTime\tExitTime\tAudit\tCmd\n\n' + out.join('\n') + '\n'
}

function netscan() {
  const r = rng(404)
  const rows: (string | number)[][] = [
    [offset(1) + '0', 'TCPv4', '0.0.0.0', 135, '0.0.0.0', 0, 'LISTENING', 836, 'svchost.exe', T(6, 58, 7)],
    [offset(2) + '0', 'TCPv4', '0.0.0.0', 445, '0.0.0.0', 0, 'LISTENING', 4, 'System', T(6, 58, 9)],
    [offset(3) + '0', 'TCPv4', '0.0.0.0', 49664, '0.0.0.0', 0, 'LISTENING', 700, 'lsass.exe', T(6, 58, 6)],
    [offset(4) + '0', 'UDPv4', '0.0.0.0', 5353, '*', 0, '', 1104, 'svchost.exe', T(6, 58, 12)],
    [offset(5) + '0', 'TCPv4', '10.0.8.40', 50002, '10.0.8.20', 5432, 'ESTABLISHED', 1688, 'ArchiveIndex', T(6, 59, 1)],
    [offset(6) + '0', 'TCPv4', '10.0.8.40', 50117, '10.0.8.20', 443, 'ESTABLISHED', 3448, 'KioskSync.exe', T(2, 20, 3, 12)],
    [offset(7) + '0', 'TCPv4', '10.0.8.40', 50120, '198.51.100.10', 443, 'CLOSE_WAIT', 3610, 'msedge.exe', T(2, 22, 41, 12)],
    [offset(8) + '0', 'TCPv4', '10.0.8.40', 50112, '203.0.113.66', 8443, 'ESTABLISHED', 2046, 'svchost.exe', T(2, 16, 12, 12)],
    [offset(9) + '0', 'TCPv4', '10.0.8.40', 50131, '10.0.8.20', 443, 'TIME_WAIT', 3655, 'msedge.exe', T(2, 30, 2, 12)],
    [offset(10) + '0', 'UDPv4', '10.0.8.40', 123, '*', 0, '', 1012, 'svchost.exe', T(6, 58, 30)],
  ]
  for (let i = 0; i < 14; i++) rows.push([offset(20 + i) + '0', 'TCPv4', '10.0.8.40', r.int(50140, 50999), '10.0.8.20', 443, r.pick(['TIME_WAIT', 'CLOSED']), r.pick([3610, 3655, 3448]), r.pick(['msedge.exe', 'KioskSync.exe']), T(2, r.int(17, 30), r.int(0, 59), 12)])
  return tsv(['Offset', 'Proto', 'LocalAddr', 'LocalPort', 'ForeignAddr', 'ForeignPort', 'State', 'PID', 'Owner', 'Created'], rows)
}

function malfind(filterPid?: number) {
  const blocks = [
    {
      pid: 3655,
      text: `3655\tmsedge.exe\t0x1c0a2e40000\t0x1c0a2e4ffff\tVadS\tPAGE_EXECUTE_READWRITE\t16\t1\tDisabled\n\n49 89 5b 08 49 89 6b 10 49 89 73 18 57 48 83 ec\tI.[.I.k.I.s.WH..\n48 8b f9 48 8b f2 33 ed 48 8b d9 e8 00 00 00 00\tH..H..3.H.......\n\n0x1c0a2e40000:\tmov qword ptr [r11 + 8], rbx\n0x1c0a2e40004:\tmov qword ptr [r11 + 0x10], rbp\n`,
    },
    {
      pid: 2046,
      text: `2046\tsvchost.exe\t0x1f0000\t0x21ffff\tVadS\tPAGE_EXECUTE_READWRITE\t48\t1\tDisabled\n\n4d 5a 90 00 03 00 00 00 04 00 00 00 ff ff 00 00\tMZ..............\nb8 00 00 00 00 00 00 00 40 00 00 00 00 00 00 00\t........@.......\n00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00\t................\n00 00 00 00 00 00 00 00 00 00 00 00 80 00 00 00\t................\n\n0x1f0000:\tdec ebp\n0x1f0001:\tpop edx\n0x1f0002:\tnop\n0x1f0003:\tadd byte ptr [rbx], al\n`,
    },
  ].filter((b) => filterPid === undefined || b.pid === filterPid)
  return BANNER + 'PID\tProcess\tStart VPN\tEnd VPN\tTag\tProtection\tCommitCharge\tPrivateMemory\tFile output\tNotes\tHexdump\tDisasm\n\n' + blocks.map((b) => b.text).join('\n') + '\n'
}

function dlllist(pid?: number) {
  if (pid === undefined) return BANNER + 'Précisez --pid <PID> (la liste complète dépasse 3 000 modules).\n'
  const p = PROCS.find((x) => x.pid === pid)
  if (!p) return BANNER + `Aucun processus avec le PID ${pid}\n`
  const base = ['C:\\Windows\\SYSTEM32\\ntdll.dll', 'C:\\Windows\\System32\\KERNEL32.DLL', 'C:\\Windows\\System32\\KERNELBASE.dll', 'C:\\Windows\\System32\\msvcrt.dll', 'C:\\Windows\\System32\\RPCRT4.dll']
  const extra = pid === 2046 ? ['C:\\Windows\\System32\\WS2_32.dll', 'C:\\Windows\\System32\\CRYPT32.dll', 'C:\\Windows\\System32\\WINHTTP.dll', 'C:\\Users\\Public\\Libraries\\mnemosvault.dll'] : ['C:\\Windows\\System32\\USER32.dll', 'C:\\Windows\\System32\\combase.dll']
  const rows = [p.path, ...base, ...extra].map((path, i) => [pid, p.name, `0x7ff${(0x8a10000 + i * 0x110000).toString(16)}`, `0x${(0x20000 + i * 0x9000).toString(16)}`, path.slice(path.lastIndexOf('\\') + 1), path, p.created, 'Disabled'])
  return tsv(['PID', 'Process', 'Base', 'Size', 'Name', 'Path', 'LoadTime', 'File output'], rows)
}

function filescan() {
  const r = rng(505)
  const files = [
    '\\Windows\\System32\\svchost.exe',
    '\\Windows\\System32\\drivers\\etc\\hosts',
    '\\Users\\Public\\Libraries\\svchost.exe',
    '\\Users\\Public\\Libraries\\mnemosvault.dll',
    '\\ProgramData\\mnemos\\vault.idx',
    '\\Program Files\\HUMANITY2046\\ArchiveIndexer\\ArchiveIndexer.exe',
    '\\Program Files\\HUMANITY2046\\ArchiveIndexer\\index\\catalogue.db',
    '\\Users\\l.haddad\\Documents\\inventaire.txt',
    '\\Archives\\Portraits\\portrait_ada.png',
    '\\Archives\\Timeline\\timeline_2006_2046.json',
  ]
  for (let i = 0; i < 160; i++) files.push(r.pick(['\\Windows\\System32\\', '\\Windows\\SysWOW64\\', '\\Program Files (x86)\\Microsoft\\Edge\\Application\\', '\\Windows\\WinSxS\\', '\\Users\\l.haddad\\AppData\\Local\\Temp\\']) + r.pick(['ntdll', 'kernel32', 'user32', 'msedge', 'combase', 'tmp', 'cache', 'wininet', 'crypt32', 'shell32']) + r.int(1, 900) + r.pick(['.dll', '.dat', '.tmp', '.exe']))
  return tsv(['Offset', 'Name'], files.sort().map((f, i) => [`0xc8000${(0x1a2b00 + i * 0x150).toString(16)}`, f]))
}

function info() {
  return tsv(
    ['Variable', 'Value'],
    [
      ['Kernel Base', '0xf80262a00000'],
      ['DTB', '0x1ad000'],
      ['Symbols', 'file:///volatility3/symbols/windows/ntkrnlmp.pdb/7A3D9C1E…-1.json.xz'],
      ['Is64Bit', 'True'],
      ['IsPAE', 'False'],
      ['layer_name', '0 WindowsIntel32e'],
      ['memory_layer', '1 FileLayer'],
      ['NtSystemRoot', 'C:\\Windows'],
      ['NtProductType', 'NtProductWinNt'],
      ['NtMajorVersion', '10'],
      ['NtMinorVersion', '0'],
      ['NtBuildLab', '19041.1.amd64fre.vb_release.191206-1406'],
      ['ComputerName', 'ARCHIVE-WS01'],
      ['SystemTime', '2046-03-12 02:31:07 UTC'],
      ['NumberProcessors', '4'],
    ],
  )
}

/** Chaînes du vidage complet : bruit, leurres ASCII, et la vraie clé en UTF-16LE. */
function dumpStrings(utf16: boolean): string[] {
  const r = rng(utf16 ? 606 : 707)
  const vocab = utf16
    ? ['C:\\Windows\\System32\\', 'Microsoft Edge', 'Explorateur de fichiers', 'HUMANITY 2046 — Galerie Énergie', 'Paramètres', 'Windows Defender', 'Archives\\Portraits\\', 'Bienvenue au musée', 'Rechercher', 'Inventaire des réserves', 'KioskSync', 'ArchiveIndexer']
    : ['KERNEL32.dll', 'ntdll.dll', 'GetProcAddress', 'LoadLibraryW', 'https://collections.humanity2046.museum/api/', 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', 'Content-Type: application/json', '{"page":', 'msedge.exe', 'svchost.exe -k netsvcs', 'MZ', 'This program cannot be run in DOS mode', 'catalogue.db', 'User-Agent: KioskSync/3.2', 'System Restore Point', 'restore.exe /scan']
  const out: string[] = []
  for (let i = 0; i < (utf16 ? 1400 : 3200); i++) out.push(r.pick(vocab) + (r.chance(0.5) ? r.int(0, 99999) : ''))
  const inject = (s: string, at: number) => out.splice(Math.floor(out.length * at), 0, s)
  if (utf16) {
    inject('MNEMOS_VAULT::RESTORE_KEY=LUX_2046', 0.71)
    inject('C:\\Users\\Public\\Libraries\\svchost.exe', 0.7)
    inject('RESTORE_KEY=ECHO_1969 (fragment 3 — déjà consommé)', 0.33)
  } else {
    inject('RESTORE_KEY=ASK_MNEMOS_NICELY', 0.21)
    inject('restore_key=MEMORY_2041 (revoquee)', 0.48)
    inject('RESTORE_KEY=0000-DEMO-0000', 0.86)
    inject('203.0.113.66', 0.62)
  }
  return out
}

function procStrings(pid: number, utf16: boolean): string[] {
  const p = PROCS.find((x) => x.pid === pid)!
  if (pid === 2046)
    return utf16
      ? [p.path, 'mnemos', 'vault=memory', 'MNEMOS_VAULT::RESTORE_KEY=LUX_2046', 'Les humains oublient. Moi, j’efface.', 'C:\\ProgramData\\mnemos\\vault.idx']
      : ['!This program cannot be run in DOS mode.', 'WS2_32.dll', 'WINHTTP.dll', '203.0.113.66', 'POST /api/v2/vault HTTP/1.1', 'User-Agent: KioskUpdater/1.0', 'mnemosvault.dll', '[vault] utf-16le']
  return utf16 ? [p.path, p.name, 'Paramètres'] : ['KERNEL32.dll', p.name, 'GetProcAddress']
}

const blob = (size: number, ascii: () => string[], utf16: () => string[], magic: string, head: Uint8Array): VirtualBlob => ({ size, ascii, utf16, magic, head })

export function createMemoryShell(): Shell {
  const head = new Uint8Array(512)
  head.set(new TextEncoder().encode('PAGEDU64'), 0)
  const vfs = new VFS({
    [DUMP]: { kind: 'virtual', blob: blob(4 * 1024 ** 3, () => dumpStrings(false), () => dumpStrings(true), 'data (Windows crash dump / raw memory image, 4 GiB)', head), mtime: 'Mar 12 02:31' },
    '/cases/archive-ws01/chaine_de_preuve.txt': {
      kind: 'text',
      text: 'Acquisition mémoire ARCHIVE-WS01 — 2046-03-12 02:31:07 UTC (03:31:07 heure locale)\nOutil : winpmem 4.0 — empreinte SHA-256 vérifiée.\nAnalyse : Volatility 3 (commande « vol »). Exemple : vol -f memdump.raw windows.info\n',
      mtime: 'Mar 12 03:40',
    },
  })
  const plugins = ['windows.info', 'windows.pslist', 'windows.pstree', 'windows.cmdline', 'windows.netscan', 'windows.malfind', 'windows.dlllist', 'windows.filescan', 'windows.memmap']
  const vol: Command = (ctx) => {
    const a = ctx.args
    const fi = a.findIndex((x) => x === '-f' || x === '--file')
    if (fi < 0) return { out: '', err: 'vol: error: the following arguments are required: -f/--file\nUsage : vol -f memdump.raw <plugin> [--pid PID] [--dump]', code: 2 }
    const file = ctx.sh.resolve(a[fi + 1] ?? '')
    if (file !== DUMP) return { out: '', err: `vol: error: impossible d'ouvrir ${a[fi + 1] ?? ''} comme image mémoire`, code: 1 }
    const plugin = a.find((x, i) => i !== fi + 1 && !x.startsWith('-') && x.includes('.'))
    if (!plugin) return { out: '', err: `vol: error: plugin requis. Plugins : ${plugins.join(', ')}`, code: 2 }
    if (!plugins.includes(plugin)) return { out: '', err: `vol: error: argument plugin: invalid choice ${plugin} (choose from ${plugins.join(', ')})`, code: 2 }
    const pi = a.indexOf('--pid')
    const pid = pi >= 0 ? Number(a[pi + 1]) : undefined
    if (pi >= 0 && !Number.isFinite(pid)) return { out: '', err: 'vol: error: argument --pid: valeur invalide', code: 2 }
    switch (plugin) {
      case 'windows.info':
        return { out: info() }
      case 'windows.pslist':
        return { out: pslist(pid) }
      case 'windows.pstree':
        return { out: pstree() }
      case 'windows.cmdline':
        return { out: tsv(['PID', 'Process', 'Args'], PROCS.filter((p) => pid === undefined || p.pid === pid).map((p) => [p.pid, p.name, p.cmd])) }
      case 'windows.netscan':
        return { out: netscan() }
      case 'windows.malfind':
        return { out: malfind(pid) }
      case 'windows.dlllist':
        return { out: dlllist(pid) }
      case 'windows.filescan':
        return { out: filescan() }
      case 'windows.memmap': {
        if (pid === undefined) return { out: '', err: 'vol: error: windows.memmap nécessite --pid', code: 2 }
        const p = PROCS.find((x) => x.pid === pid)
        if (!p) return { out: BANNER + `Aucun processus avec le PID ${pid}\n` }
        let note = ''
        if (a.includes('--dump')) {
          const name = `pid.${pid}.dmp`
          ctx.sh.vfs.write(ctx.sh.resolve(name), { kind: 'virtual', blob: blob(pid === 2046 ? 48 * 4096 : 210 * 4096, () => procStrings(pid, false), () => procStrings(pid, true), 'data (process memory dump)', new Uint8Array(64)), mtime: 'Mar 12 06:12' })
          note = name
        }
        const rows = [0, 1, 2].map((i) => [`0x${(0x1f0000 + i * 0x1000).toString(16)}`, `0x${(0x2a91000 + i * 0x7000).toString(16)}`, '0x1000', `0x${(i * 0x1000).toString(16)}`, note || 'Disabled'])
        return { out: tsv(['Virtual', 'Physical', 'Size', 'Offset in File', 'File output'], rows) + (note ? `\nÉcrit : ${note}\n` : '') }
      }
    }
    return { out: '' }
  }
  return new Shell({
    vfs,
    user: 'analyste',
    host: 'labo-forensic',
    home: '/cases/archive-ws01',
    allow: ['ls', 'cd', 'pwd', 'cat', 'less', 'head', 'tail', 'grep', 'wc', 'sort', 'uniq', 'cut', 'awk', 'echo', 'file', 'strings', 'xxd', 'history', 'whoami'],
    extra: { vol, 'vol.py': vol },
    manPages: {
      vol: `vol -f FICHIER PLUGIN [--pid PID] [--dump]  (Volatility 3)\nPlugins : ${plugins.join(', ')}\nEx. : vol -f memdump.raw windows.pstree   ·   vol -f memdump.raw windows.memmap --pid 1234 --dump`,
    },
  })
}

