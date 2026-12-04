/**
 * Terminal de contrôle de la salle des serveurs (FICTIF) : les commandes sont interprétées
 * par la logique du jeu uniquement, aucune commande système réelle n'est exécutée.
 */
import { BREACH_CONFIG } from '../../breach.config'
import type { Command } from '../shell/commands'
import { Shell } from '../shell/shell'
import { VFS } from '../shell/vfs'

export type ServerState = 'compromised' | 'isolating' | 'isolated' | 'secure'

export interface ServerControl {
  /** État courant d'un serveur (lu dans le store du jeu) */
  state: (id: string) => ServerState
  /** Demande l'isolation ; renvoie le résultat de la logique du jeu */
  shutdown: (id: string) => 'isolated' | 'secure' | 'already' | 'unknown' | 'locked'
}

const SERVERS = BREACH_CONFIG.serverRoom.racks
export const BANNER = [
  'HUMANITY MUSEUM — SERVER CONTROL TERMINAL',
  '',
  '\x1b[1;31mWARNING: UNAUTHORIZED AI CONTROL DETECTED\x1b[0m',
  'Mission : identifiez les serveurs compromis par MNEMOS et isolez-les.',
  'Tapez \x1b[1;33mhelp\x1b[0m pour commencer.',
  '',
  '',
].join('\n')

const label = (s: ServerState) =>
  s === 'compromised' ? '\x1b[1;31mCOMPROMISED\x1b[0m' : s === 'secure' ? '\x1b[32mSECURE\x1b[0m' : s === 'isolating' ? '\x1b[33mISOLATING\x1b[0m' : '\x1b[34mISOLATED\x1b[0m'

export function createServerShell(ctl: ServerControl): Shell {
  const remaining = () => SERVERS.filter((s) => ctl.state(s.id) === 'compromised').length
  const help: Command = () => ({
    out: [
      'Commandes disponibles :',
      '  server-list            liste des serveurs et de leur état',
      '  status                 synthèse de la menace',
      '  inspect <serveur>      détail d’un serveur (processus, connexions)',
      '  shutdown <serveur>     isole un serveur compromis',
      '  ls, cat <fichier>      fichiers de la console',
      '  clear, history         effacer l’écran, historique',
      '',
      'Étape suivante : \x1b[1;33mserver-list\x1b[0m',
      '',
    ].join('\n'),
  })
  const list: Command = () => ({
    out: [
      'SERVER       IP           STATE    SECURITY      ROLE',
      ...SERVERS.map((s) => {
        const st = ctl.state(s.id)
        return `${s.id.padEnd(12)} ${s.ip.padEnd(12)} ${st === 'isolated' ? 'OFFLINE' : 'ONLINE '}  ${label(st).padEnd(st === 'compromised' ? 22 : 20)}  ${s.role}`
      }),
      '',
      remaining() ? `Étape suivante : \x1b[1;33mstatus\x1b[0m, puis \x1b[1;33minspect <serveur>\x1b[0m` : 'Tous les serveurs compromis sont isolés.',
      '',
    ].join('\n'),
  })
  const status: Command = () => {
    const n = remaining()
    const comp = SERVERS.filter((s) => ctl.state(s.id) === 'compromised').map((s) => s.id)
    return {
      out: n
        ? `\x1b[1;31m${n} compromised server${n > 1 ? 's' : ''} detected.\x1b[0m  (${comp.join(', ')})\nOrigine : agent MNEMOS connecté à 203.0.113.66.\nIsolez chaque serveur compromis : \x1b[1;33mshutdown <serveur>\x1b[0m\n`
        : '\x1b[1;32m0 compromised server detected. Infrastructure secured.\x1b[0m\n',
    }
  }
  const inspect: Command = (ctx) => {
    const s = SERVERS.find((x) => x.id === ctx.args[0])
    if (!ctx.args[0]) return { out: '', err: 'Usage : inspect <serveur>   (ex. inspect server-01)', code: 2 }
    if (!s) return { out: '', err: `inspect: serveur inconnu « ${ctx.args[0]} » (voir server-list)`, code: 1 }
    const st = ctl.state(s.id)
    return {
      out: [`${s.id} — ${s.role}`, `  adresse      : ${s.ip}`, `  état         : ${label(st)}`, `  processus    : ${st === 'isolated' ? '—' : s.process}`, `  connexion    : ${st === 'isolated' ? '—' : s.conn}`, ''].join('\n'),
    }
  }
  const shutdown: Command = (ctx) => {
    const id = ctx.args[0]
    if (!id) return { out: '', err: 'Usage : shutdown <serveur>   (ex. shutdown server-01)', code: 2 }
    const r = ctl.shutdown(id)
    if (r === 'unknown') return { out: '', err: `shutdown: serveur inconnu « ${id} » (voir server-list)`, code: 1 }
    if (r === 'secure') return { out: '', err: `shutdown refusé : ${id} est SECURE — service essentiel du musée, aucune activité de MNEMOS.`, code: 1 }
    if (r === 'already') return { out: `${id} est déjà isolé.\n`, code: 0 }
    if (r === 'locked') return { out: '', err: 'shutdown: console non disponible.', code: 1 }
    const left = remaining()
    return {
      out: '',
      stream: [
        `Stopping ${id}...`,
        'Disconnecting compromised services...',
        `\x1b[1;32m[OK]\x1b[0m ${id} successfully isolated.`,
        left ? `Serveurs compromis restants : ${left}` : '\x1b[1;32mSERVER ISOLATION COMPLETED — ACCESS GRANTED\x1b[0m',
      ],
    }
  }
  const vfs = new VFS({
    '/console/README.txt': { kind: 'text', text: 'Console de contrôle de l’infrastructure — HUMANITY MUSEUM.\nProcédure d’incident : 1) server-list  2) status  3) inspect <serveur>  4) shutdown <serveur compromis>\nNe jamais arrêter un serveur SECURE (billetterie, médias, contrôle d’accès).\n' },
    '/console/incident.log': { kind: 'text', text: '03:14:37 connexion curator depuis 192.168.1.66\n03:16:02 flux sortant autorisé vers 203.0.113.66\n03:24:00 agent mnemos-agent déployé sur server-01, server-02\n04:00:01 purge.sh planifié sur server-05\n' },
  })
  return new Shell({
    vfs,
    user: 'operateur',
    host: 'server-control',
    home: '/console',
    allow: ['ls', 'cat', 'clear', 'history', 'echo', 'pwd'],
    extra: { help, 'server-list': list, status, inspect, shutdown },
  })
}
