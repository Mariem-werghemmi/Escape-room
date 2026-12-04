import { describe, expect, it } from 'vitest'
import { formatDate, parseDate } from './commands'
import { parseLine } from './parser'
import { Shell } from './shell'
import { VFS } from './vfs'

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')

function make() {
  const vfs = new VFS({
    '/var/log/auth.log': { kind: 'text', text: 'Mar 12 03:14:05 srv sshd[1]: Failed password for curator from 192.168.1.66\nMar 12 03:14:37 srv sshd[2]: Accepted password for curator from 192.168.1.66 port 51022 ssh2\nMar 12 03:15:00 srv CRON[3]: session opened for user root\n' },
    '/var/log/old.log.gz': { kind: 'text', text: 'ancienne ligne secrète\n', gz: true },
    '/home/a/notes.txt': { kind: 'text', text: 'b\na\nb\nc\n' },
    '/home/a/bin.dat': { kind: 'bytes', bytes: Uint8Array.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 72, 101, 108, 108, 111, 33, 0, 72, 0, 105, 0, 33, 0, 33, 0, 0]) },
  })
  return new Shell({ vfs, user: 'analyste', host: 'srv', home: '/home/a' })
}

describe('analyse de la ligne de commande', () => {
  it('guillemets, pipes, variables, redirection', () => {
    const p = parseLine(`TZ=UTC grep -i "failed pass" /var/log/auth.log | cut -d' ' -f1-3 > out.txt`)
    expect(p.commands).toHaveLength(2)
    expect(p.commands[0].env).toEqual({ TZ: 'UTC' })
    expect(p.commands[0].argv.map((w) => w.text)).toEqual(['grep', '-i', 'failed pass', '/var/log/auth.log'])
    expect(p.commands[1].argv.map((w) => w.text)).toEqual(['cut', '-d ', '-f1-3'])
    expect(p.redirect).toBe('out.txt')
  })
})

describe('shell scripté', () => {
  it('grep avec options et couleur seulement vers le terminal', () => {
    const sh = make()
    const r = sh.run('grep -n Accepted /var/log/auth.log')
    expect(strip(r.output)).toBe('2:Mar 12 03:14:37 srv sshd[2]: Accepted password for curator from 192.168.1.66 port 51022 ssh2\n')
    expect(r.output).toContain('\x1b[1;31mAccepted')
    expect(sh.run('grep -c curator /var/log/auth.log').output).toBe('2\n')
    expect(sh.run('grep -o "from [0-9.]*" /var/log/auth.log | sort -u').output).toBe('from 192.168.1.66\n')
    expect(sh.run('grep -v curator /var/log/auth.log | wc -l').output).toBe('1\n')
    expect(sh.run('grep -E "Failed|Accepted" /var/log/auth.log | wc -l').output).toBe('2\n')
  })

  it('awk, cut, sort, uniq', () => {
    const sh = make()
    expect(sh.run("awk '/Accepted/ {print $NF, $11}' /var/log/auth.log").output).toBe('ssh2 192.168.1.66\n')
    expect(sh.run('sort ~/notes.txt | uniq -c').output).toBe('      1 a\n      2 b\n      1 c\n')
    expect(sh.run("cut -d' ' -f3 /var/log/auth.log | head -n 1").output).toBe('03:14:05\n')
  })

  it('fichiers compressés : cat refuse, zcat et zgrep lisent', () => {
    const sh = make()
    expect(sh.run('cat /var/log/old.log.gz').output).toContain('zcat')
    expect(sh.run('zcat /var/log/old.log.gz').output).toBe('ancienne ligne secrète\n')
    expect(strip(sh.run('zgrep secrète /var/log/old.log.gz').output)).toContain('secrète')
  })

  it('base64 et date (fuseaux)', () => {
    const sh = make()
    expect(sh.run('echo TUVNT1JZXzIwNDE= | base64 -d').output).toBe('MEMORY_2041')
    expect(sh.run('date -d "2046-03-12T02:16:02Z"').output).toBe('Mon Mar 12 03:16:02 CET 2046\n')
    expect(sh.run('date -u -d "Mar 12 03:14:37" +%T').output).toBe('02:14:37\n')
    expect(formatDate(parseDate('2046-03-12T02:16:02+00:00')!, false, '%H:%M:%S')).toBe('03:16:02')
  })

  it('less ouvre le paginateur ; au milieu d’un pipe il se comporte comme cat', () => {
    const sh = make()
    expect(sh.run('less /var/log/auth.log').pager?.text).toContain('Accepted')
    expect(sh.run('less /var/log/auth.log | grep -c sshd').output).toBe('2\n')
  })

  it('binaires : strings (ASCII, UTF-16LE), xxd, file, sha256sum', () => {
    const sh = make()
    expect(sh.run('strings -n 4 ~/bin.dat').output).toBe('Hello!\n')
    expect(sh.run('strings -e l -n 3 ~/bin.dat').output).toBe('!Hi!!\n')
    expect(sh.run('xxd -l 4 ~/bin.dat').output).toBe('00000000: 7f45 4c46                                .ELF\n')
    expect(sh.run('file ~/bin.dat').output).toContain('ELF 64-bit')
    expect(sh.run('sha256sum ~/notes.txt').output).toMatch(/^[0-9a-f]{64} {2}~\/notes.txt\n$/)
  })

  it('navigation, find, globs, redirection, erreurs', () => {
    const sh = make()
    sh.run('cd /var/log')
    expect(sh.cwd).toBe('/var/log')
    expect(sh.run('ls').output).toContain('auth.log')
    expect(sh.run('find / -name "*.gz"').output).toBe('/var/log/old.log.gz\n')
    expect(sh.run('wc -l *.log').output).toContain('3 auth.log')
    sh.run('grep Accepted auth.log > /tmp/acc.txt')
    expect(sh.run('cat /tmp/acc.txt').output).toContain('Accepted')
    expect(sh.run('nmap 1.2.3.4').output).toContain('commande introuvable')
    expect(sh.run('cat /nope').output).toContain('Aucun fichier')
    expect(sh.run('grep "unterminated').output).toContain('guillemet')
  })

  it('enchaînements ; && ||', () => {
    const sh = make()
    expect(sh.run('echo TUVNT1JZXzIwNDE= | base64 -d; echo').output).toBe('MEMORY_2041\n')
    expect(sh.run('cat /nope && echo jamais').output).not.toContain('jamais')
    expect(sh.run('cat /nope || echo secours').output).toContain('secours')
    expect(sh.run('echo "a;b"').output).toBe('a;b\n')
  })

  it('complétion par Tab', () => {
    const sh = make()
    expect(sh.complete('gr').options).toEqual(['grep'])
    expect(sh.complete('cat /var/log/au').options).toEqual(['/var/log/auth.log'])
    expect(sh.complete('ls | so').options).toEqual(['sort'])
  })
})
