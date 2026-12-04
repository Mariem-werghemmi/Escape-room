/**
 * Mission 2 — scène de crime numérique sur le serveur d'archives `archive-srv` (heure locale CET = UTC+1).
 *
 * Chaîne d'attaque (MITRE ATT&CK) reconstituable en croisant les sources :
 *   03:11:58  scan web depuis kiosk-07 (nginx, local)                         T1595
 *   03:12:10  pulvérisation de mots de passe SSH (auth.log, local)            T1110.003
 *   03:14:37  connexion SSH réussie « curator » depuis 192.168.1.66            T1078
 *             … alors que le badge de la conservatrice est sorti à 22:47 (badges, local)
 *   02:15:48Z règle de pare-feu créée par curator (fw01 system.log, UTC)      T1562.004
 *   02:16:02Z premier flux AUTORISÉ vers 203.0.113.66:6666 (filterlog, UTC) → 03:16:02 local
 *   03:17:52  crontab installée (auth.log sudo) puis supprimée                 T1053.003
 *   03:19:28→03:23:41 rsyslog arrêté : trou dans les journaux                 T1070
 *   04:00:01  cron exécute purge.sh --archive <base64> (syslog, local)       → MEMORY_2041
 */
import { toBase64 } from '../core/encoding'
import { rng } from '../core/rng'
import { Shell } from '../shell/shell'
import { VFS } from '../shell/vfs'

export const LOG_ANSWERS = { ip: '192.168.1.66', firstAllowedLocal: '03:16:02', key: 'MEMORY_2041' }

const HOST = 'archive-srv'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** Horloge murale locale encodée comme un instant UTC (évite toute dépendance au fuseau de la machine). */
const L = (d: number, h: number, m: number, s: number) => Date.UTC(2046, 2, d, h, m, s)
const START = L(11, 6, 25, 0)
const END = L(12, 6, 0, 0)
const p2 = (n: number) => String(n).padStart(2, '0')

function sys(ms: number) {
  const d = new Date(ms)
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, ' ')} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`
}
/** Instant local → horodatage ISO UTC des équipements distants. */
function isoUtc(msLocal: number, millis = 0) {
  return new Date(msLocal - 3600_000 + millis).toISOString()
}
function nginxTime(ms: number) {
  const d = new Date(ms)
  return `${p2(d.getUTCDate())}/${MONTHS[d.getUTCMonth()]}/${d.getUTCFullYear()}:${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} +0100`
}
function csvTime(ms: number) {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`
}

type Ev = [number, string]
const render = (evs: Ev[]) =>
  evs
    .sort((a, b) => a[0] - b[0])
    .map((e) => e[1])
    .join('\n') + '\n'

/** Trou volontaire : rsyslog arrêté par l'attaquant. */
const GAP_START = L(12, 3, 19, 28)
const GAP_END = L(12, 3, 23, 41)
const inGap = (t: number) => t > GAP_START && t < GAP_END

const ENCODED_KEY = toBase64(LOG_ANSWERS.key)

function authLog(): string {
  const r = rng(11)
  const ev: Ev[] = []
  let pid = 3100
  // Sessions cron de root toutes les 10 minutes
  for (let t = START + 35_000; t < END; t += 600_000) {
    if (inGap(t)) continue
    const p = pid++
    ev.push([t, `${sys(t)} ${HOST} CRON[${p}]: pam_unix(cron:session): session opened for user root(uid=0) by root(uid=0)`])
    ev.push([t + 1000, `${sys(t + 1000)} ${HOST} CRON[${p}]: pam_unix(cron:session): session closed for user root`])
  }
  // Sauvegarde nocturne (clé publique) et administrateur en journée
  ev.push([L(12, 2, 0, 4), `${sys(L(12, 2, 0, 4))} ${HOST} sshd[2201]: Accepted publickey for backup from 192.168.1.40 port 40112 ssh2: ED25519 SHA256:q1xV0m2b7mUuW9hH`])
  ev.push([L(12, 2, 0, 4) + 1, `${sys(L(12, 2, 0, 4))} ${HOST} sshd[2201]: pam_unix(sshd:session): session opened for user backup(uid=1003) by (uid=0)`])
  ev.push([L(12, 2, 9, 51), `${sys(L(12, 2, 9, 51))} ${HOST} sshd[2201]: pam_unix(sshd:session): session closed for user backup`])
  for (const [h, m] of [
    [9, 12],
    [14, 3],
  ]) {
    const t = L(11, h, m, 20)
    ev.push([t, `${sys(t)} ${HOST} sshd[${pid}]: Accepted publickey for admin-mt from 10.0.8.12 port 52200 ssh2: RSA SHA256:7hQ2mZx`])
    ev.push([t + 4000, `${sys(t + 4000)} ${HOST} sudo:  admin-mt : TTY=pts/0 ; PWD=/home/admin-mt ; USER=root ; COMMAND=/usr/bin/apt-get upgrade -y`])
    pid++
  }
  // Connexion légitime de la conservatrice en fin de journée (leurre : ce n'est pas « cette nuit »)
  const legit = L(11, 18, 20, 40)
  ev.push([legit - 9000, `${sys(legit - 9000)} ${HOST} sshd[2950]: Failed password for curator from 10.0.8.31 port 50311 ssh2`])
  ev.push([legit, `${sys(legit)} ${HOST} sshd[2951]: Accepted password for curator from 10.0.8.31 port 50322 ssh2`])
  ev.push([legit + 1, `${sys(legit)} ${HOST} sshd[2951]: pam_unix(sshd:session): session opened for user curator(uid=1002) by (uid=0)`])
  ev.push([L(11, 18, 41, 2), `${sys(L(11, 18, 41, 2))} ${HOST} sshd[2951]: pam_unix(sshd:session): session closed for user curator`])
  // Bruit Internet : tentatives depuis l'extérieur via la redirection de port de maintenance
  for (let i = 0; i < 60; i++) {
    const t = START + r.int(0, END - START - 1)
    if (inGap(t)) continue
    const ip = `198.51.100.${r.int(2, 250)}`
    const u = r.pick(['root', 'admin', 'ubuntu', 'test', 'postgres', 'oracle', 'pi'])
    ev.push([t, `${sys(t)} ${HOST} sshd[${pid}]: Invalid user ${u} from ${ip} port ${r.int(30000, 65000)}`])
    ev.push([t + 2000, `${sys(t + 2000)} ${HOST} sshd[${pid}]: Connection closed by invalid user ${u} ${ip} port ${r.int(30000, 65000)} [preauth]`])
    pid++
  }
  // Pulvérisation de mots de passe depuis kiosk-07
  const users = ['admin', 'administrator', 'root', 'guest', 'kiosk', 'backup', 'curator', 'support', 'curator', 'archive', 'curator', 'museum', 'curator']
  let t = L(12, 3, 12, 10)
  for (const u of users) {
    const invalid = !['root', 'backup', 'curator'].includes(u)
    const port = r.int(50100, 51000)
    if (invalid) ev.push([t, `${sys(t)} ${HOST} sshd[${pid}]: Invalid user ${u} from 192.168.1.66 port ${port}`])
    ev.push([t + 1500, `${sys(t + 1500)} ${HOST} sshd[${pid}]: Failed password for ${invalid ? 'invalid user ' : ''}${u} from 192.168.1.66 port ${port} ssh2`])
    t += r.int(7000, 14000)
    pid++
  }
  const ok = L(12, 3, 14, 37)
  ev.push([ok, `${sys(ok)} ${HOST} sshd[4121]: Accepted password for curator from 192.168.1.66 port 51022 ssh2`])
  ev.push([ok + 300, `${sys(ok)} ${HOST} sshd[4121]: pam_unix(sshd:session): session opened for user curator(uid=1002) by (uid=0)`])
  ev.push([ok + 900, `${sys(ok + 900)} ${HOST} systemd-logind[512]: New session 88 of user curator.`])
  const s1 = L(12, 3, 15, 41)
  ev.push([s1, `${sys(s1)} ${HOST} sudo:  curator : TTY=pts/1 ; PWD=/home/curator ; USER=root ; COMMAND=/usr/local/bin/fwctl --host fw01 rule add kiosk-egress`])
  const s2 = L(12, 3, 17, 52)
  ev.push([s2, `${sys(s2)} ${HOST} sudo:  curator : TTY=pts/1 ; PWD=/tmp ; USER=root ; COMMAND=/usr/bin/crontab -u curator /tmp/.c`])
  const s3 = L(12, 3, 18, 40)
  ev.push([s3, `${sys(s3)} ${HOST} sudo:  curator : TTY=pts/1 ; PWD=/tmp ; USER=root ; COMMAND=/usr/bin/shred -u /tmp/.c`])
  const s4 = L(12, 3, 19, 27)
  ev.push([s4, `${sys(s4)} ${HOST} sudo:  curator : TTY=pts/1 ; PWD=/tmp ; USER=root ; COMMAND=/usr/bin/systemctl stop rsyslog`])
  // Après le trou : la session se ferme
  const close = L(12, 3, 24, 2)
  ev.push([close, `${sys(close)} ${HOST} sshd[4121]: pam_unix(sshd:session): session closed for user curator`])
  return render(ev)
}

function syslogFile(): string {
  const r = rng(22)
  const ev: Ev[] = []
  let pid = 5000
  for (let t = START; t < END; t += 600_000) {
    if (inGap(t + 1000)) continue
    ev.push([t + 1000, `${sys(t + 1000)} ${HOST} CRON[${pid++}]: (root) CMD (command -v debian-sa1 > /dev/null && debian-sa1 1 1)`])
    if (new Date(t).getUTCMinutes() % 30 === 5)
      ev.push([t + 2000, `${sys(t + 2000)} ${HOST} CRON[${pid++}]: (root) CMD ([ -x /usr/lib/php/sessionclean ] && if [ ! -d /run/systemd/system ]; then /usr/lib/php/sessionclean; fi)`])
  }
  // Tâches horaires légitimes (leurre Base64 dans la sauvegarde)
  for (let t = L(11, 7, 0, 1); t < END; t += 3600_000) {
    if (inGap(t)) continue
    ev.push([t, `${sys(t)} ${HOST} CRON[${pid++}]: (backup) CMD (/opt/museum/backup.sh --incremental --token ${toBase64('backup-nightly')} >/dev/null 2>&1)`])
    ev.push([t + 120, `${sys(t)} ${HOST} CRON[${pid++}]: (www-data) CMD (php /var/www/collections/cron.php --index)`])
  }
  // Persistance de MNEMOS : la crontab a été supprimée, mais cron journalise chaque exécution
  for (const h of [4, 5]) {
    const t = L(12, h, 0, 1)
    ev.push([t + 200, `${sys(t)} ${HOST} CRON[${pid++}]: (curator) CMD (/opt/.mnemos/purge.sh --archive ${ENCODED_KEY} --quiet >/dev/null 2>&1)`])
  }
  // Système
  const sysMsgs = [
    'systemd[1]: Starting apt-daily.service - Daily apt download activities...',
    'systemd[1]: apt-daily.service: Deactivated successfully.',
    'systemd[1]: Started sysstat-collect.service - system activity accounting tool.',
    'kernel: [UFW BLOCK] IN=ens18 OUT= MAC=00:50:56:9a:11:02 SRC=198.51.100.77 DST=10.0.8.20 PROTO=TCP SPT=48112 DPT=3389',
    'systemd-timesyncd[488]: Initial synchronization to time server 10.0.0.123:123 (ntp.humanity2046.museum).',
    'php[1188]: collections indexer: 1204 documents à jour',
    'smartd[602]: Device: /dev/sda [SAT], SMART Usage Attribute: 194 Temperature_Celsius changed from 34 to 35',
    'systemd[1]: Starting logrotate.service - Rotate log files...',
    'systemd[1]: logrotate.service: Deactivated successfully.',
    'nginx[901]: 2046/03/12 worker process 902 exited on signal 1',
  ]
  for (let i = 0; i < 900; i++) {
    const t = START + r.int(0, END - START - 1)
    if (inGap(t)) continue
    ev.push([t, `${sys(t)} ${HOST} ${r.pick(sysMsgs)}`])
  }
  const g1 = GAP_START + 1000
  ev.push([g1, `${sys(g1)} ${HOST} systemd[1]: Stopping rsyslog.service - System Logging Service...`])
  ev.push([g1 + 100, `${sys(g1)} ${HOST} rsyslogd: [origin software="rsyslogd" swVersion="8.2312.0" x-pid="611" x-info="https://www.rsyslog.com"] exiting on signal 15.`])
  ev.push([GAP_END, `${sys(GAP_END)} ${HOST} rsyslogd: [origin software="rsyslogd" swVersion="8.2312.0" x-pid="5871" x-info="https://www.rsyslog.com"] start`])
  ev.push([GAP_END + 10, `${sys(GAP_END)} ${HOST} systemd[1]: Started rsyslog.service - System Logging Service.`])
  return render(ev)
}

function nginxLog(): string {
  const r = rng(33)
  const ev: Ev[] = []
  const pages = ['/', '/galerie/technologies', '/galerie/sante', '/galerie/energie', '/galerie/transport', '/galerie/societe', '/api/collections?page=2', '/static/app.js', '/static/style.css', '/img/trex.webp']
  for (let i = 0; i < 1150; i++) {
    const t = START + r.int(0, END - START - 1)
    if (inGap(t)) continue
    const ip = r.chance(0.8) ? `192.168.1.${r.pick([61, 62, 63, 64, 65, 67, 68, 69, 70, 71, 72])}` : `10.0.8.${r.int(10, 40)}`
    const page = r.pick(pages)
    ev.push([t, `${ip} - - [${nginxTime(t)}] "GET ${page} HTTP/1.1" 200 ${r.int(400, 90000)} "-" "HumanityKiosk/4.6 (Linux; armv8)"`])
  }
  const scan = ['/admin/', '/wp-login.php', '/.env', '/backup.zip', '/phpmyadmin/', '/server-status', '/api/admin/users', '/.git/config']
  scan.forEach((p, i) => {
    const t = L(12, 3, 11, 58) + i * 700
    ev.push([t, `192.168.1.66 - - [${nginxTime(t)}] "GET ${p} HTTP/1.1" ${p === '/server-status' ? 403 : 404} 153 "-" "KioskUpdater/1.0"`])
  })
  return render(ev)
}

function filterLog(): string {
  const r = rng(44)
  const ev: Ev[] = []
  let rule = 1000
  const line = (t: number, millis: number, action: 'pass' | 'block', dir: 'in' | 'out', proto: 'tcp' | 'udp', src: string, dst: string, sp: number, dp: number) =>
    [t, `${isoUtc(t, millis)} fw01 filterlog[3311]: ${rule++ % 7 === 0 ? 104 : 112},,,1770004${action === 'block' ? '03' : '01'},igb1,match,${action},${dir},4,0x0,,63,${r.int(1000, 60000)},0,DF,${proto === 'tcp' ? 6 : 17},${proto},${r.int(52, 600)},${src},${dst},${sp},${dp},${r.int(20, 560)}`] as Ev
  // Trafic normal sortant / bloqué entrant
  for (let i = 0; i < 1250; i++) {
    const t = START + r.int(0, END - START - 1)
    const k = r.next()
    if (k < 0.55) ev.push(line(t, r.int(0, 999), 'pass', 'out', 'tcp', `192.168.1.${r.int(61, 72)}`, r.pick(['10.0.8.20', '198.51.100.10']), r.int(49152, 60999), 443))
    else if (k < 0.75) ev.push(line(t, r.int(0, 999), 'pass', 'out', 'udp', `192.168.1.${r.int(20, 72)}`, '10.0.0.123', 123, 123))
    else ev.push(line(t, r.int(0, 999), 'block', 'in', 'tcp', `198.51.100.${r.int(2, 250)}`, '203.0.113.10', r.int(30000, 65000), r.pick([22, 23, 3389, 445, 5900, 8080])))
  }
  // Canal UDP de MNEMOS : bloqué… puis autorisé après la règle créée par « curator »
  for (let t = L(12, 3, 13, 2); t < L(12, 3, 16, 0); t += 30_000) ev.push(line(t, 214, 'block', 'out', 'udp', '192.168.1.66', '203.0.113.66', 51066, 6666))
  const firstPass = L(12, 3, 16, 2)
  for (let t = firstPass, i = 0; t < L(12, 5, 59, 0); t += 30_000, i++) ev.push(line(t, i === 0 ? 481 : r.int(0, 999), 'pass', 'out', 'udp', '192.168.1.66', '203.0.113.66', 51066, 6666))
  return render(ev)
}

function fwSystemLog(): string {
  const ev: Ev[] = []
  const base = [
    [L(11, 9, 30, 0), 'php-fpm[411]: /index.php: Successful login for user \'admin-mt\' from: 10.0.8.12 (Local Database)'],
    [L(11, 9, 31, 12), 'check_reload_status[402]: Syncing firewall'],
    [L(11, 23, 0, 0), 'cron[290]: (root) CMD (/usr/sbin/newsyslog)'],
    [L(12, 3, 15, 44), "php-fpm[411]: /api/v1/auth: Successful login for user 'curator' from: 192.168.1.66 (API key)"],
    [L(12, 3, 15, 48), 'php-fpm[411]: /firewall_rules_edit.php: User curator@192.168.1.66 created rule "kiosk-egress" (pass out udp 192.168.1.66 -> 203.0.113.66 port 6666)'],
    [L(12, 3, 15, 51), 'check_reload_status[402]: Reloading filter'],
  ] as const
  for (const [t, m] of base) ev.push([t, `${isoUtc(t, 115)} fw01 ${m}`])
  return render(ev)
}

function radiusLog(): string {
  const r = rng(55)
  const ev: Ev[] = []
  let id = 4100
  const kiosks = ['kiosk-01', 'kiosk-02', 'kiosk-03', 'kiosk-04', 'kiosk-05', 'kiosk-06', 'kiosk-07', 'kiosk-08', 'kiosk-09', 'kiosk-10', 'kiosk-11', 'kiosk-12']
  for (let t = START; t < END; t += 3600_000) {
    for (const k of kiosks) {
      const tt = t + r.int(0, 3500_000)
      ev.push([tt, `${isoUtc(tt)} nac01 radiusd[812]: (${id++}) Login OK: [${k}] (from client sw-gal-0${r.int(1, 3)} port ${r.int(1, 24)} cli B8-27-EB-${r.int(10, 99)}-${r.int(10, 99)}-${r.int(10, 99)}) VLAN=40 (KIOSQUES)`])
    }
  }
  // kiosk-07 basculé sur le VLAN du personnel juste avant l'attaque
  const t1 = L(12, 3, 9, 58)
  ev.push([t1, `${isoUtc(t1)} nac01 radiusd[812]: (${id++}) Login OK: [kiosk-07] (from client sw-gal-02 port 14 cli B8-27-EB-20-46-66) VLAN=10 (PERSONNEL) via CoA`])
  for (const u of ['l.haddad', 'm.ferreira', 'a.okafor']) {
    const tt = L(11, 8, r.int(0, 59), r.int(0, 59))
    ev.push([tt, `${isoUtc(tt)} nac01 radiusd[812]: (${id++}) Login OK: [${u}] (from client wifi-staff port 0 cli F8-BC-12-${r.int(10, 99)}-${r.int(10, 99)}-${r.int(10, 99)}) VLAN=10 (PERSONNEL)`])
  }
  return render(ev)
}

function badges(): string {
  const r = rng(66)
  const rows: Ev[] = []
  const staff = [
    ['B-1002', 'Lina Haddad', 'curator'],
    ['B-1017', 'Marco Ferreira', 'agent-securite'],
    ['B-1023', 'Amara Okafor', 'mediatrice'],
    ['B-1031', 'Jonas Weber', 'technicien'],
    ['B-1044', 'Sofia Martins', 'agent-entretien'],
    ['B-1051', 'Yuki Tanaka', 'agent-securite'],
  ]
  const doors = ['PORTE-PERSONNEL-NORD', 'RESERVES-A', 'SALLE-SERVEURS', 'ATRIUM-SERVICE', 'BUREAUX-2E']
  for (let i = 0; i < 200; i++) {
    const s = r.pick(staff)
    const t = L(11, 7, 0, 0) + r.int(0, 15 * 3600_000)
    if (s[2] === 'curator' && t > L(11, 22, 40, 0)) continue
    rows.push([t, `${csvTime(t)},${s[0]},${s[1]},${s[2]},${r.pick(doors)},${r.chance(0.5) ? 'ENTREE' : 'SORTIE'},ACCORDE`])
  }
  const out = L(11, 22, 47, 12)
  rows.push([out, `${csvTime(out)},B-1002,Lina Haddad,curator,PORTE-PERSONNEL-NORD,SORTIE,ACCORDE`])
  for (const [h, m, who] of [
    [1, 12, 1],
    [3, 40, 5],
    [5, 2, 1],
  ] as const) {
    const t = L(12, h, m, 30)
    rows.push([t, `${csvTime(t)},${staff[who][0]},${staff[who][1]},${staff[who][2]},SALLE-SERVEURS,ENTREE,ACCORDE`])
  }
  return 'horodatage_local,badge,porteur,fonction,porte,sens,resultat\n' + render(rows)
}

function olderLog(seed: number, kind: 'auth' | 'syslog') {
  const r = rng(seed)
  const ev: Ev[] = []
  const s = L(10, 6, 25, 0)
  for (let i = 0; i < 400; i++) {
    const t = s + r.int(0, 24 * 3600_000)
    ev.push([t, kind === 'auth' ? `${sys(t)} ${HOST} CRON[${2000 + i}]: pam_unix(cron:session): session opened for user root(uid=0) by root(uid=0)` : `${sys(t)} ${HOST} systemd[1]: Started sysstat-collect.service - system activity accounting tool.`])
  }
  return render(ev)
}

export function createLogShell(): Shell {
  const t = (text: () => string, gz = false, mtime = 'Mar 12 06:00') => ({ kind: 'text' as const, text, gz, mtime })
  const vfs = new VFS(
    {
      '/var/log/auth.log': t(authLog),
      '/var/log/auth.log.2.gz': t(() => olderLog(77, 'auth'), true, 'Mar 11 06:25'),
      '/var/log/syslog': t(syslogFile),
      '/var/log/syslog.2.gz': t(() => olderLog(88, 'syslog'), true, 'Mar 11 06:25'),
      '/var/log/nginx/access.log': t(nginxLog),
      '/var/log/remote/fw01/filterlog.log': t(filterLog),
      '/var/log/remote/fw01/system.log': t(fwSystemLog),
      '/var/log/remote/nac01/radius.log': t(radiusLog),
      '/srv/badges/acces_2046-03-11.csv': t(badges, false, 'Mar 12 06:00'),
      '/home/curator/.bash_history': t(() => 'ls -la /tmp\nsudo /usr/local/bin/fwctl --host fw01 rule add kiosk-egress\nhistory -c\n', false, 'Mar 12 03:23'),
      '/var/spool/cron/crontabs/root': t(() => '# m h dom mon dow command\n30 2 * * * /opt/museum/backup.sh --full\n', false, 'Feb 02 10:11'),
      '/etc/timezone': t(() => 'Europe/Paris\n', false, 'Jan 05 09:00'),
      '/etc/hosts': t(() => '127.0.0.1 localhost\n10.0.8.20 collections.humanity2046.museum\n192.168.1.1 gw\n10.0.0.250 fw01\n10.0.0.251 nac01\n', false, 'Jan 05 09:00'),
      '/home/analyste/LISEZMOI.txt': t(
        () =>
          'Serveur : archive-srv (Debian) — copie figée des journaux au 12/03/2046 06:00.\n\nSources :\n  /var/log/auth.log, /var/log/syslog          serveur d’archives\n  /var/log/nginx/access.log                     site des collections\n  /var/log/remote/fw01/                         pare-feu fw01 (filterlog, system.log)\n  /var/log/remote/nac01/radius.log              contrôle d’accès réseau (802.1X)\n  /srv/badges/                                  badges des portes du musée\n',
        false,
        'Mar 12 06:05',
      ),
    },
    ['/opt', '/tmp', '/var/spool/cron/crontabs'],
  )
  return new Shell({
    vfs,
    user: 'analyste',
    host: HOST,
    home: '/home/analyste',
    allow: ['ls', 'cd', 'pwd', 'cat', 'less', 'head', 'tail', 'grep', 'zgrep', 'zcat', 'wc', 'sort', 'uniq', 'cut', 'awk', 'tr', 'base64', 'echo', 'date', 'find', 'file', 'history', 'whoami', 'hostname'],
  })
}
