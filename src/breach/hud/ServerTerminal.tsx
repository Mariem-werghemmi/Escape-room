import { useMemo } from 'react'
import { BREACH_CONFIG } from '../breach.config'
import { BANNER, createServerShell, type ServerState } from '../ctf/datasets/servers'
import { TerminalView } from '../ctf/terminal/TerminalView'
import { serversIsolatedCount, SERVERS_REQUIRED, useBreach } from '../state/store'

const RACKS = BREACH_CONFIG.serverRoom.racks

/** Terminal de contrôle des serveurs, affiché comme l'écran de la console (la salle reste visible). */
export function ServerTerminal() {
  const racks = useBreach((s) => s.racks)
  const shell = useMemo(
    () =>
      createServerShell({
        state: (id): ServerState => {
          const r = RACKS.find((x) => x.id === id)!
          const st = useBreach.getState().racks[id]
          if (!r.compromised) return 'secure'
          return st === 'connected' ? 'compromised' : st === 'disconnecting' ? 'isolating' : 'isolated'
        },
        shutdown: (id) => useBreach.getState().isolateServer(id),
      }),
    [],
  )
  const done = serversIsolatedCount(racks)
  return (
    <section className={`server-terminal ${done >= SERVERS_REQUIRED ? 'is-secure' : ''}`} aria-label="Terminal de contrôle des serveurs">
      <header>
        <span>HUMANITY MUSEUM — SERVER CONTROL TERMINAL</span>
        <b>
          {done}/{SERVERS_REQUIRED} isolés
        </b>
      </header>
      <TerminalView shell={shell} banner={BANNER} active />
    </section>
  )
}
