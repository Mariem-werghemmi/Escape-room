import { Canvas } from '@react-three/fiber'
import { Component, Suspense, useEffect, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { audio } from './audio/audio'
import { BREACH_CONFIG } from './breach.config'
import { Effects } from './components/Effects'
import { FpsMonitor } from './components/FpsMonitor'
import { actions } from './hud/actions'
import { Hud } from './hud/Hud'
import { StationOverlay } from './hud/StationOverlay'
import { input, MOVE_CODES } from './input/input'
import ControlRoomScene from './scenes/ControlRoomScene'
import CorridorScene from './scenes/CorridorScene'
import ExteriorScene from './scenes/ExteriorScene'
import LobbyScene from './scenes/LobbyScene'
import ServerRoomScene from './scenes/ServerRoomScene'
import { INITIAL_STATE, resolveStartState, type GameState } from './state/machine'
import { useBreach } from './state/store'
import './breach.css'

// Accès de test (développement uniquement) : utilisé par le parcours Playwright.
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__breach = useBreach

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch {
    return false
  }
}

function NoWebGL({ detail }: { detail?: string }) {
  return (
    <div className="no-webgl" role="alert">
      <h1>3D indisponible</h1>
      <p>THE MUSEUM BREACH nécessite WebGL, que votre navigateur ou votre appareil ne fournit pas actuellement.</p>
      <p className="muted">Activez l’accélération matérielle, mettez à jour votre navigateur ou essayez un autre appareil.</p>
      {detail && <p className="muted small">{detail}</p>}
      <button className="btn btn-amber" onClick={() => window.location.reload()}>
        Réessayer
      </button>
    </div>
  )
}

/** Si le rendu 3D plante (contexte perdu, shader…), on affiche un message plutôt qu'un écran blanc. */
class CanvasBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(e: Error) {
    return { error: e.message }
  }
  render() {
    return this.state.error ? <NoWebGL detail={this.state.error} /> : this.props.children
  }
}

function sceneFor(state: GameState) {
  switch (state) {
    case 'EXTERIOR_ALERT':
    case 'EXTERIOR_ENTERING':
      return ExteriorScene
    case 'LOBBY_DIALOGUE':
      return LobbyScene
    case 'CORRIDOR':
    case 'CORRIDOR_COMPLETE':
      return CorridorScene
    case 'SERVER_ROOM_INTRO':
    case 'SERVER_ROOM_ACCESS':
    case 'SERVER_ISOLATED':
      return ServerRoomScene
    default:
      return ControlRoomScene
  }
}

function SceneSwitch() {
  const state = useBreach((s) => s.state)
  const runId = useBreach((s) => s.runId)
  const Scene = sceneFor(state)
  // La clé force un remontage propre (et la libération des ressources) à chaque changement de scène ou REPLAY
  return <Scene key={`${Scene.name}-${runId}`} />
}

/** Raccourcis clavier globaux (déplacement, outils, mute, aide, debug). */
function useKeyboard() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target
      if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)) return
      const st = useBreach.getState()
      if (MOVE_CODES.has(e.code)) {
        input.press(e.code)
        if (e.code.startsWith('Arrow')) e.preventDefault()
      }
      if (e.repeat) return
      if (st.state === 'CORRIDOR') {
        if (e.code === BREACH_CONFIG.tools.scan.key) actions.scan()
        if (e.code === BREACH_CONFIG.tools.disable.key) actions.disable()
        if (e.code === BREACH_CONFIG.tools.safePath.key) actions.toggleSafePath()
      }
      if (e.code === 'KeyM') actions.toggleMute()
      if (e.code === 'Backquote') st.toggleDebug()
    }
    const up = (e: KeyboardEvent) => input.release(e.code)
    const blur = () => input.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
}

export default function BreachExperience() {
  const [webgl] = useState(hasWebGL)
  const quality = useBreach((s) => s.quality)
  const state = useBreach((s) => s.state)
  useKeyboard()

  // Démarrage : état propre, et saut de scène via ?scene= en développement uniquement
  useEffect(() => {
    const st = useBreach.getState()
    st.replay()
    const start = resolveStartState(window.location.search, import.meta.env.DEV)
    if (start !== INITIAL_STATE) st.devJump(start)
    if (new URLSearchParams(window.location.search).get('debug') === '1') st.toggleDebug()
    if (new URLSearchParams(window.location.search).get('quality') === 'low') st.setQuality('LOW', true)
    return () => {
      // Sortie de l'expérience : libération de l'audio et des entrées (three.js est libéré par R3F)
      audio.dispose()
      input.clear()
      document.body.style.cursor = ''
    }
  }, [])

  // Ambiance plus présente une fois à l'intérieur
  useEffect(() => {
    if (state !== 'EXTERIOR_ALERT') {
      audio.startAmbience()
      audio.setAmbienceLevel(state === 'CORRIDOR' ? 0.8 : 1)
    }
  }, [state])

  if (!webgl) return <NoWebGL />

  return (
    <div
      className="breach-root"
      onPointerDown={() => {
        // Le son ne démarre qu'après le premier geste de l'utilisateur
        audio.unlock()
        audio.setMuted(useBreach.getState().muted)
      }}
    >
      <CanvasBoundary>
        <Canvas
          className="breach-canvas"
          shadows={quality === 'HIGH'}
          dpr={quality === 'HIGH' ? BREACH_CONFIG.quality.highDpr : BREACH_CONFIG.quality.lowDpr}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          camera={{ fov: 50, near: 0.1, far: 200, position: [6, 3, 18] }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping
            gl.toneMappingExposure = 1.05
          }}
        >
          <Suspense fallback={null}>
            <SceneSwitch />
          </Suspense>
          <Effects />
          <FpsMonitor />
        </Canvas>
      </CanvasBoundary>
      <Hud />
      <StationOverlay />
    </div>
  )
}
