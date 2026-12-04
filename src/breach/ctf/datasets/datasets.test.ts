/**
 * Parcours de résolution « comme un joueur » : chaque mission doit être résoluble avec les outils fournis,
 * et la réponse trouvée doit correspondre à l'empreinte enregistrée dans le registre.
 */
import { describe, expect, it } from 'vitest'
import { checkField } from '../core/answers'
import { fromUtf8 } from '../core/encoding'
import { STATIONS } from '../core/registry'
import { createLogShell, LOG_ANSWERS } from './logs'
import { buildSample, createMalwareShell, MNEMOS_OFFSET, rollingXor, SAMPLE_PATH } from './malware'
import { createMemoryShell, MEM_ANSWERS } from './memory'
import { EXFIL_PLAINTEXT } from './network'

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')
const field = (station: number, id: string) => STATIONS[station].fields.find((f) => f.id === id)!

describe('registre des réponses', () => {
  it('mission 1 : domaine et clé', () => {
    expect(checkField(field(0, 'domain'), 'CDN-UPDATE.mnem0s.net.')).toBe(true)
    expect(checkField(field(0, 'key'), ' archive_66 ')).toBe(true)
    expect(EXFIL_PLAINTEXT).toContain('KEY=ARCHIVE_66')
    expect(checkField(field(0, 'key'), 'ARCHIVE_67')).toBe(false)
  })
})

describe('mission 2 — journaux', () => {
  const sh = createLogShell()
  const run = (c: string) => strip(sh.run(c).output)

  it('volume réaliste : des milliers de lignes', () => {
    const total = ['/var/log/auth.log', '/var/log/syslog', '/var/log/nginx/access.log', '/var/log/remote/fw01/filterlog.log'].map((f) => Number(run(`wc -l ${f}`).trim().split(' ')[0]))
    expect(total.reduce((a, b) => a + b)).toBeGreaterThan(3000)
  })

  it('IP de la connexion SSH réussie de la nuit', () => {
    const acc = run('grep "Accepted password for curator" /var/log/auth.log')
    expect(acc.split('\n').filter(Boolean)).toHaveLength(2) // une légitime la veille, une la nuit
    const night = acc.split('\n').find((l) => l.startsWith('Mar 12'))!
    const ip = /from (\S+)/.exec(night)![1]
    expect(ip).toBe(LOG_ANSWERS.ip)
    expect(checkField(field(1, 'ip'), ip)).toBe(true)
    // La conservatrice était sortie : le badge le prouve
    expect(run('grep curator /srv/badges/acces_2046-03-11.csv | tail -n 1')).toContain('22:47:12')
  })

  it('premier flux autorisé : UTC → heure locale', () => {
    const first = run('grep "pass,out" /var/log/remote/fw01/filterlog.log | grep 203.0.113.66 | head -n 1')
    const iso = first.split(' ')[0]
    expect(iso).toMatch(/^2046-03-12T02:16:02/)
    const local = run(`date -d "${iso}" +%T`).trim()
    expect(local).toBe(LOG_ANSWERS.firstAllowedLocal)
    expect(checkField(field(1, 'time'), local)).toBe(true)
    // Les blocages précèdent la règle créée par curator
    expect(run('grep "created rule" /var/log/remote/fw01/system.log')).toContain('curator@192.168.1.66')
  })

  it('clé de la persistance : cron dans syslog → base64 -d', () => {
    const cron = run('grep CRON /var/log/syslog | grep "(curator)" | head -n 1')
    const arg = /--archive (\S+)/.exec(cron)![1]
    const key = run(`echo ${arg} | base64 -d`)
    expect(key).toBe(LOG_ANSWERS.key)
    expect(checkField(field(1, 'key'), key)).toBe(true)
    // Anti-forensique : la crontab de curator n'existe plus, rsyslog a été arrêté
    expect(run('ls /var/spool/cron/crontabs')).not.toContain('curator')
    expect(run('grep -c "exiting on signal 15" /var/log/syslog').trim()).toBe('1')
  })

  it('le leurre Base64 de la sauvegarde ne donne pas la clé', () => {
    const token = /--token (\S+)/.exec(run('grep -m1 "(backup)" /var/log/syslog'))![1]
    expect(run(`echo ${token} | base64 -d`)).toBe('backup-nightly')
  })
})

describe('mission 3 — malware', async () => {
  const sample = await buildSample()
  const sh = createMalwareShell(sample)
  const run = (c: string) => strip(sh.run(c).output)

  it('reconnaissance : file, sha256, strings, sections', () => {
    expect(run('file kiosk_update.bin')).toContain('ELF 64-bit')
    expect(run('sha256sum kiosk_update.bin')).toContain(sample.sha256)
    expect(run('cat INCIDENT.txt')).toContain(sample.sha256)
    const s = run('strings kiosk_update.bin')
    expect(s).toContain('cdn-update.mnem0s.net')
    expect(s).toContain('uncompress')
    expect(s).not.toContain('ECHO_1969')
    expect(run('readelf -S kiosk_update.bin')).toMatch(/\.mnemos\s+PROGBITS\s+0000000000003000\s+00003000/)
  })

  it('le désassemblage correspond aux octets réels du fichier', () => {
    const dis = run('objdump -d -M intel --disassemble=mnemos_decrypt kiosk_update.bin')
    expect(dis).toContain('mov    BYTE PTR [rbp-0x1],0x46')
    expect(dis).toContain('add    eax,0x7')
    expect(run('xxd -s 0x11a2 -l 4 kiosk_update.bin')).toContain('c645 ff46')
    expect(run('objdump -d kiosk_update.bin')).toContain('call   1060 <uncompress@plt>')
  })

  it('solution (ce que fera le script Python) : XOR glissant puis zlib', async () => {
    const enc = sample.bytes.slice(MNEMOS_OFFSET, MNEMOS_OFFSET + sample.payloadLength)
    const dec = rollingXor(enc)
    expect(dec[0]).toBe(0x78) // en-tête zlib
    const ds = new DecompressionStream('deflate')
    const plain = fromUtf8(new Uint8Array(await new Response(new Blob([dec as BlobPart]).stream().pipeThrough(ds)).arrayBuffer()))
    expect(plain).toContain('KEY=ECHO_1969')
    expect(checkField(field(2, 'key'), 'ECHO_1969')).toBe(true)
    expect(checkField(field(2, 'seed'), '0x46')).toBe(true)
    expect(checkField(field(2, 'seed'), '46')).toBe(true)
    expect(SAMPLE_PATH).toContain('/samples/')
  })
})

describe('mission 4 — mémoire', () => {
  const sh = createMemoryShell()
  const run = (c: string) => strip(sh.run(c).output)

  it('pstree révèle un svchost.exe dont le parent est explorer.exe', () => {
    const tree = run('vol -f memdump.raw windows.pstree')
    const line = tree.split('\n').find((l) => /^\*+ 2046\t/.test(l))!
    expect(line).toMatch(/^\*\*\s2046\t3120\tsvchost\.exe/)
    expect(checkField(field(3, 'pid'), '2046')).toBe(true)
  })

  it('cmdline, netscan, malfind', () => {
    expect(run('vol -f memdump.raw windows.cmdline --pid 2046')).toContain('C:\\Users\\Public\\Libraries\\svchost.exe')
    const conn = run('vol -f memdump.raw windows.netscan | grep 2046')
    expect(conn).toContain('203.0.113.66\t8443\tESTABLISHED')
    expect(checkField(field(3, 'c2'), MEM_ANSWERS.c2)).toBe(true)
    expect(run('vol -f memdump.raw windows.malfind')).toContain('MZ')
  })

  it('les leurres ASCII ne sont pas la clé ; la vraie clé est en UTF-16LE dans le processus', () => {
    expect(run('strings memdump.raw | grep -i restore_key')).not.toContain('LUX_2046')
    expect(run('vol -f memdump.raw windows.memmap --pid 2046 --dump')).toContain('pid.2046.dmp')
    expect(run('ls')).toContain('pid.2046.dmp')
    expect(run('strings pid.2046.dmp | grep -i restore')).toBe('')
    const k = run('strings -e l pid.2046.dmp | grep -i restore')
    expect(k).toContain('RESTORE_KEY=LUX_2046')
    expect(checkField(field(3, 'key'), 'lux_2046')).toBe(true)
  })

  it('erreurs utiles', () => {
    expect(sh.run('vol windows.pslist').output).toContain('-f/--file')
    expect(sh.run('vol -f memdump.raw windows.nope').output).toContain('invalid choice')
  })
})
