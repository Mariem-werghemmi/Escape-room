import { describe, expect, it } from 'vitest'
import { BREACH_CONFIG } from '../../breach.config'
import { createServerShell, type ServerState } from './servers'

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')

function setup() {
  const states = new Map<string, ServerState>(BREACH_CONFIG.serverRoom.racks.map((r) => [r.id, r.compromised ? 'compromised' : 'secure']))
  const sh = createServerShell({
    state: (id) => states.get(id)!,
    shutdown: (id) => {
      const s = states.get(id)
      if (!s) return 'unknown'
      if (s === 'secure') return 'secure'
      if (s !== 'compromised') return 'already'
      states.set(id, 'isolated')
      return 'isolated'
    },
  })
  return { sh, states, run: (c: string) => sh.run(c) }
}

describe('terminal de contrôle des serveurs', () => {
  it('server-list et status identifient les serveurs compromis', () => {
    const { run } = setup()
    const list = strip(run('server-list').output)
    expect(list).toMatch(/server-01\s+10\.0\.8\.21\s+ONLINE\s+COMPROMISED/)
    expect(list).toMatch(/server-03\s+10\.0\.8\.23\s+ONLINE\s+SECURE/)
    expect(strip(run('status').output)).toContain('3 compromised servers detected.')
  })

  it('shutdown isole un serveur compromis avec une exécution animée', () => {
    const { run, states } = setup()
    const r = run('shutdown server-01')
    expect(r.stream?.map(strip)).toEqual(['Stopping server-01...', 'Disconnecting compromised services...', '[OK] server-01 successfully isolated.', 'Serveurs compromis restants : 2'])
    expect(states.get('server-01')).toBe('isolated')
  })

  it('refuse les serveurs sains, inconnus, et les commandes invalides', () => {
    const { run, states } = setup()
    expect(run('shutdown server-03').output).toContain('SECURE')
    expect(states.get('server-03')).toBe('secure')
    expect(run('shutdown server-99').output).toContain('inconnu')
    expect(run('shutdown').output).toContain('Usage')
    expect(run('rm -rf /').output).toContain('commande introuvable')
    expect(run('reboot').output).toContain('commande introuvable')
  })

  it('la mission n’est complète qu’après les trois serveurs compromis', () => {
    const { run } = setup()
    run('shutdown server-01')
    run('shutdown server-02')
    expect(strip(run('status').output)).toContain('1 compromised server detected.')
    const last = run('shutdown server-05')
    expect(strip(last.stream!.at(-1)!)).toBe('SERVER ISOLATION COMPLETED — ACCESS GRANTED')
    expect(strip(run('status').output)).toContain('0 compromised server')
    expect(run('shutdown server-05').output).toContain('déjà isolé')
  })
})
