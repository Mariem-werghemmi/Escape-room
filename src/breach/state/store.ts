import { create } from 'zustand'
import { BREACH_CONFIG } from '../breach.config'
import { STATIONS } from '../ctf/core/registry'
import { activateTool, idleTimer, type ToolTimer } from '../logic/tools'
import { INITIAL_STATE, isStationUnlocked, transition, type ControlPhase, type GameState } from './machine'

/** Horloge commune du jeu (secondes). */
export const gameNow = () => performance.now() / 1000

export type RackStatus = 'connected' | 'disconnecting' | 'isolated'
export type Quality = 'HIGH' | 'LOW'

export interface Toast {
  id: number
  text: string
  kind: 'info' | 'warning' | 'success' | 'alert'
}

export interface MnemosLine {
  id: number
  text: string
}

const RACKS = BREACH_CONFIG.serverRoom.racks
export const SERVERS_REQUIRED = RACKS.filter((r) => r.compromised).length
export const STATIONS_REQUIRED = STATIONS.length

const initialRacks = (): Record<string, RackStatus> => Object.fromEntries(RACKS.map((r) => [r.id, 'connected']))

/** Serveurs compromis déjà isolés (ou en cours d'isolation) */
export const serversIsolatedCount = (racks: Record<string, RackStatus>) => RACKS.filter((r) => r.compromised && racks[r.id] !== 'connected').length

interface ControlState {
  phase: ControlPhase
  /** Poste en cours d'utilisation (approche / focus) */
  station: number | null
  solved: boolean[]
  inventory: string[]
  hintsUsed: number[]
  /** Dernier poste résolu (déclenche l'animation de transition) */
  justSolved: number | null
}

const initialControl = (): ControlState => ({
  phase: 'intro',
  station: null,
  solved: STATIONS.map(() => false),
  inventory: [],
  hintsUsed: STATIONS.map(() => 0),
  justSolved: null,
})

interface BreachStore {
  state: GameState
  runId: number

  // Couloir
  detections: number
  lastDetectionAt: number
  scan: ToolTimer
  disable: ToolTimer
  safePath: boolean
  helpOpen: boolean
  corridorRestartId: number

  // Salle des serveurs
  racks: Record<string, RackStatus>
  onDais: boolean

  // Salle de contrôle
  control: ControlState
  mnemos: MnemosLine | null

  // Réglages
  muted: boolean
  quality: Quality
  qualityLocked: boolean
  debug: boolean
  reducedMotion: boolean

  toasts: Toast[]

  // Mise en scène
  fading: boolean
  glitchUntil: number
  dialogueDone: boolean
  revealStage: 'idle' | 'typing' | 'done'
  focusedCable: string | null
  hoveredCable: string | null
  /** Invite contextuelle (« Appuyez sur E… ») */
  prompt: string | null
  /** Reconnaissance faciale (simulée) validée à l'entrée du musée */
  entryVerified: boolean
  setEntryVerified: () => void

  advance: (to: GameState) => boolean
  devJump: (to: GameState) => void
  replay: () => void
  fadeAdvance: (to: GameState) => void
  setGlitch: (duration: number) => void
  setDialogueDone: () => void
  setRevealStage: (s: 'idle' | 'typing' | 'done') => void
  setFocusedCable: (id: string | null) => void
  setHoveredCable: (id: string | null) => void
  setPrompt: (p: string | null) => void

  triggerScan: () => boolean
  triggerDisable: () => boolean
  toggleSafePath: () => void
  setHelpOpen: (open: boolean) => void
  registerDetection: () => void
  restartCorridor: () => void

  setOnDais: (v: boolean) => void
  /** Commande « shutdown » du terminal : isole un serveur compromis */
  isolateServer: (id: string) => 'isolated' | 'secure' | 'already' | 'unknown' | 'locked'
  finishRackIsolation: (id: string) => void

  setControlPhase: (phase: ControlPhase, station?: number | null) => void
  requestStation: (index: number) => 'ok' | 'locked' | 'solved' | 'busy'
  takeHint: (index: number) => number
  solveStation: (index: number, reward: string) => void
  clearJustSolved: () => void
  say: (text: string) => void

  setMuted: (m: boolean) => void
  setQuality: (q: Quality, manual?: boolean) => void
  toggleDebug: () => void
  notify: (text: string, kind?: Toast['kind'], ttl?: number) => void
  dismissToast: (id: number) => void
}

let toastSeq = 0
let mnemosSeq = 0

export const useBreach = create<BreachStore>((set, get) => ({
  state: INITIAL_STATE,
  runId: 0,
  detections: 0,
  lastDetectionAt: -Infinity,
  scan: idleTimer(),
  disable: idleTimer(),
  safePath: false,
  helpOpen: false,
  corridorRestartId: 0,
  racks: initialRacks(),
  onDais: false,
  control: initialControl(),
  mnemos: null,
  muted: false,
  quality: 'HIGH',
  qualityLocked: false,
  debug: false,
  reducedMotion: typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  toasts: [],
  fading: false,
  glitchUntil: 0,
  dialogueDone: false,
  revealStage: 'idle',
  focusedCable: null,
  hoveredCable: null,
  prompt: null,
  entryVerified: false,
  setEntryVerified: () => set({ entryVerified: true }),

  advance: (to) => {
    const { state, racks, control } = get()
    const next = transition(state, to, {
      serversIsolated: serversIsolatedCount(racks),
      serversRequired: SERVERS_REQUIRED,
      stationsSolved: control.solved.filter(Boolean).length,
      stationsRequired: STATIONS_REQUIRED,
    })
    if (next === state) return false
    set({ state: next, prompt: null })
    return true
  },

  // Saut direct (outil de développement uniquement : ignoré en production).
  devJump: (to) => {
    if (!import.meta.env.DEV) return
    const patch: Partial<BreachStore> = { state: to, dialogueDone: false, revealStage: 'idle', prompt: null }
    const order = ['SERVER_ISOLATED', 'CONTROL_INTRO', 'CONTROL_ROOM', 'FINALE', 'ARCHIVES_RESTORED']
    if (order.includes(to)) patch.racks = Object.fromEntries(RACKS.map((r) => [r.id, r.compromised ? 'isolated' : 'connected']))
    if (to === 'CONTROL_ROOM') patch.control = { ...initialControl(), phase: 'explore' }
    if (to === 'FINALE' || to === 'ARCHIVES_RESTORED') {
      patch.control = { ...initialControl(), phase: 'finale', solved: STATIONS.map(() => true), inventory: ['ARCHIVE_66', 'MEMORY_2041', 'ECHO_1969', 'LUX_2046'] }
    }
    set(patch)
  },

  replay: () =>
    set((s) => ({
      state: INITIAL_STATE,
      runId: s.runId + 1,
      detections: 0,
      lastDetectionAt: -Infinity,
      scan: idleTimer(),
      disable: idleTimer(),
      safePath: false,
      helpOpen: false,
      racks: initialRacks(),
      onDais: false,
      control: initialControl(),
      mnemos: null,
      toasts: [],
      fading: false,
      dialogueDone: false,
      revealStage: 'idle',
      focusedCable: null,
      hoveredCable: null,
      prompt: null,
      entryVerified: false,
    })),

  fadeAdvance: (to) => {
    if (get().fading) return
    const ms = BREACH_CONFIG.exterior.fadeDuration * 1000
    set({ fading: true })
    window.setTimeout(() => {
      get().advance(to)
      window.setTimeout(() => set({ fading: false }), 120)
    }, ms)
  },
  setGlitch: (duration) => set({ glitchUntil: gameNow() + duration }),
  setDialogueDone: () => set({ dialogueDone: true }),
  setRevealStage: (revealStage) => set({ revealStage }),
  setFocusedCable: (focusedCable) => set({ focusedCable }),
  setHoveredCable: (hoveredCable) => set({ hoveredCable }),
  setPrompt: (prompt) => {
    if (get().prompt !== prompt) set({ prompt })
  },

  triggerScan: () => {
    const t = activateTool(get().scan, BREACH_CONFIG.tools.scan, gameNow())
    if (!t) return false
    set({ scan: t })
    return true
  },
  triggerDisable: () => {
    const t = activateTool(get().disable, BREACH_CONFIG.tools.disable, gameNow())
    if (!t) return false
    set({ disable: t })
    return true
  },
  toggleSafePath: () => set((s) => ({ safePath: !s.safePath })),
  setHelpOpen: (open) => set({ helpOpen: open }),
  registerDetection: () => set((s) => ({ detections: s.detections + 1, lastDetectionAt: gameNow() })),
  restartCorridor: () => set((s) => ({ corridorRestartId: s.corridorRestartId + 1 })),

  setOnDais: (onDais) => {
    if (get().onDais !== onDais) set({ onDais })
  },
  isolateServer: (id) => {
    const { state, racks } = get()
    const rack = RACKS.find((r) => r.id === id)
    if (!rack) return 'unknown'
    if (state !== 'SERVER_ROOM_ACCESS') return 'locked'
    if (!rack.compromised) return 'secure'
    if (racks[id] !== 'connected') return 'already'
    // L'animation 3D (voyants, écran, câble) termine l'isolation via finishRackIsolation
    set({ racks: { ...racks, [id]: 'disconnecting' } })
    return 'isolated'
  },
  finishRackIsolation: (id) => set((s) => ({ racks: { ...s.racks, [id]: 'isolated' } })),

  setControlPhase: (phase, station) =>
    set((s) => ({ control: { ...s.control, phase, station: station === undefined ? s.control.station : station } })),

  requestStation: (index) => {
    const { control } = get()
    if (control.phase !== 'explore') return 'busy'
    if (control.solved[index]) return 'solved'
    if (!isStationUnlocked(index, control.solved)) {
      get().notify(BREACH_CONFIG.control.lockedMessage, 'alert')
      get().setGlitch(0.25)
      return 'locked'
    }
    set((s) => ({ control: { ...s.control, phase: 'approach', station: index } }))
    return 'ok'
  },

  takeHint: (index) => {
    const used = Math.min(3, get().control.hintsUsed[index] + 1)
    set((s) => ({ control: { ...s.control, hintsUsed: s.control.hintsUsed.map((h, i) => (i === index ? used : h)) } }))
    return used
  },

  solveStation: (index, reward) => {
    const { control } = get()
    if (control.solved[index] || !isStationUnlocked(index, control.solved)) return
    set({
      control: {
        ...control,
        solved: control.solved.map((v, i) => v || i === index),
        inventory: [...control.inventory, reward],
        justSolved: index,
      },
    })
  },
  clearJustSolved: () => set((s) => ({ control: { ...s.control, justSolved: null } })),

  say: (text) => {
    const id = ++mnemosSeq
    set({ mnemos: { id, text }, glitchUntil: gameNow() + 0.3 })
    window.setTimeout(() => {
      if (get().mnemos?.id === id) set({ mnemos: null })
    }, 5200)
  },

  setMuted: (m) => set({ muted: m }),
  setQuality: (q, manual = false) => {
    if (!manual && get().qualityLocked) return
    set({ quality: q, qualityLocked: get().qualityLocked || manual })
  },
  toggleDebug: () => {
    if (!import.meta.env.DEV) return
    set((s) => ({ debug: !s.debug }))
  },
  notify: (text, kind = 'info', ttl = 2800) => {
    const id = ++toastSeq
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }))
    window.setTimeout(() => get().dismissToast(id), ttl)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))
