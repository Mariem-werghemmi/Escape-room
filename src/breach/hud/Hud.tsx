import { useState } from 'react'
import { audio } from '../audio/audio'
import { STATIONS } from '../ctf/core/registry'
import { DEV_SCENE_ALIASES, type GameState } from '../state/machine'
import { serversIsolatedCount, SERVERS_REQUIRED, useBreach } from '../state/store'
import { actions } from './actions'
import { AlertIntro } from './AlertIntro'
import { ControlHud, KeyIcon } from './ControlHud'
import { CorridorHud } from './CorridorHud'
import { FaceScan } from './FaceScan'
import { Joystick } from './Joystick'
import { ServerHud } from './ServerHud'
import { ServerTerminal } from './ServerTerminal'

function useObjective(): string | null {
  const state = useBreach((s) => s.state)
  const racks = useBreach((s) => s.racks)
  const solved = useBreach((s) => s.control.solved)
  const map: Partial<Record<GameState, string>> = {
    EXTERIOR_ENTERING: 'Entrer dans le musée',
    LOBBY_DIALOGUE: 'Rejoindre le couloir de sécurité',
    CORRIDOR: 'Traverser le couloir de sécurité',
    CORRIDOR_COMPLETE: 'Couloir franchi',
    SERVER_ROOM_INTRO: 'Salle des serveurs',
    SERVER_ROOM_ACCESS: `Isoler les serveurs compromis (${serversIsolatedCount(racks)}/${SERVERS_REQUIRED})`,
    SERVER_ISOLATED: 'Serveurs isolés — l’enquête continue',
    CONTROL_INTRO: 'Room 1 — Network Forensics',
    CONTROL_ROOM: `Restaurer la mémoire — postes ${solved.filter(Boolean).length}/${STATIONS.length}`,
    FINALE: 'Restauration des archives',
  }
  return map[state] ?? null
}

function TopBar() {
  const muted = useBreach((s) => s.muted)
  const objective = useObjective()
  return (
    <header className="topbar">
      <div className="mission">
        <span className="mission-title">THE MUSEUM BREACH</span>
        {objective && <span className="mission-obj">{objective}</span>}
      </div>
      <div className="topbar-actions">
        <button className="icon-btn" onClick={actions.toggleMute} aria-pressed={muted} aria-label={muted ? 'Activer le son (M)' : 'Couper le son (M)'} title={muted ? 'Activer le son (M)' : 'Couper le son (M)'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M4 9v6h4l5 4V5L8 9H4z" />
            {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
          </svg>
        </button>
      </div>
    </header>
  )
}

/** Voix de MNEMOS : un sous-titre, remplacé par le suivant (jamais empilé). */
function MnemosLine() {
  const line = useBreach((s) => s.mnemos)
  if (!line) return null
  return (
    <div className="mnemos-line" key={line.id} role="status">
      <b>MNEMOS</b>
      {line.text}
    </div>
  )
}

/** Une seule ligne d'état : message ponctuel, sinon invite contextuelle. */
function StatusLine() {
  const prompt = useBreach((s) => s.prompt)
  const toast = useBreach((s) => s.toasts[s.toasts.length - 1])
  const text = toast?.text ?? prompt
  if (!text) return null
  return (
    <div className={`status-line ${toast ? `is-${toast.kind}` : ''}`} aria-live="polite">
      {text}
    </div>
  )
}

/** Clé de récompense aléatoire, générée une fois par partie terminée (ex. H2046-7KQ4-M9XD-2PWA). */
function rewardKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sans 0/O ni 1/I pour éviter les confusions
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length])
  return `H2046-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8).join('')}`
}

function EndScreen() {
  const inventory = useBreach((s) => s.control.inventory)
  const [reward] = useState(rewardKey)
  const [copied, setCopied] = useState(false)
  return (
    <div className="end-screen">
      <h1>ARCHIVES DE L’HUMANITÉ RESTAURÉES</h1>
      <p>MNEMOS est hors ligne. Les inventions, les découvertes et les projets de l’humanité sont de nouveau consultables au musée HUMANITY 2046.</p>
      <div className="end-keys">
        {inventory.map((k) => (
          <span key={k} className="slot is-full">
            <KeyIcon />
            <span>{k}</span>
          </span>
        ))}
      </div>
      <div className="reward">
        <span className="reward-label">Voici votre récompense</span>
        <code className="reward-key">{reward}</code>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => {
            void navigator.clipboard?.writeText(reward)
            setCopied(true)
          }}
        >
          {copied ? 'Copiée' : 'Copier la clé'}
        </button>
      </div>
      <div className="end-actions">
        <button
          className="btn btn-amber"
          autoFocus
          onClick={() => {
            audio.uiClick()
            useBreach.getState().replay()
          }}
        >
          Rejouer
        </button>
      </div>
    </div>
  )
}

function DevPanel() {
  const debug = useBreach((s) => s.debug)
  if (!import.meta.env.DEV || !new URLSearchParams(window.location.search).has('dev')) return null
  return (
    <div className="dev-panel" aria-label="Outils de développement">
      <select
        aria-label="Aller à la scène"
        value=""
        onChange={(e) => {
          const target = DEV_SCENE_ALIASES[e.target.value]
          if (target) useBreach.getState().devJump(target)
        }}
      >
        <option value="">scène…</option>
        {Object.keys(DEV_SCENE_ALIASES).map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
      </select>
      <button onClick={() => useBreach.getState().toggleDebug()} aria-pressed={debug}>
        hitbox {debug ? 'ON' : 'OFF'}
      </button>
    </div>
  )
}

const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

/** HUD 2D, séparé du Canvas 3D. */
export function Hud() {
  const state = useBreach((s) => s.state)
  const fading = useBreach((s) => s.fading)
  const phase = useBreach((s) => s.control.phase)
  const movable = state === 'CORRIDOR' || (state === 'CONTROL_ROOM' && phase === 'explore')
  const inControl = state === 'CONTROL_INTRO' || state === 'CONTROL_ROOM' || state === 'FINALE'

  return (
    <div className="hud">
      <div className={`fade ${fading ? 'is-on' : ''}`} aria-hidden />
      {state !== 'ARCHIVES_RESTORED' && <TopBar />}
      {state === 'EXTERIOR_ALERT' && <AlertIntro />}
      {state === 'EXTERIOR_ENTERING' && <FaceScan />}
      {(state === 'CORRIDOR' || state === 'CORRIDOR_COMPLETE') && <CorridorHud />}
      {(state === 'SERVER_ROOM_INTRO' || state === 'SERVER_ISOLATED') && <ServerHud />}
      {state === 'SERVER_ROOM_ACCESS' && <ServerTerminal />}
      {inControl && <ControlHud />}
      {state === 'ARCHIVES_RESTORED' && <EndScreen />}
      <MnemosLine />
      {!(inControl && phase === 'focus') && <StatusLine />}
      {TOUCH && movable && <Joystick />}
      <DevPanel />
    </div>
  )
}
