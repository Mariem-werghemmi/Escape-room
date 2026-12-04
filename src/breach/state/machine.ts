/**
 * Machine à états de la progression (logique pure, testée).
 * Les transitions ne se font que dans l'ordre défini par SEQUENCE, et sous condition de jeu.
 *
 * Dans la salle de contrôle, la sous-machine Intro → Exploration → Focus poste N → Transition → …
 * est gérée par `ControlPhase` (voir plus bas).
 */

export const SEQUENCE = [
  'EXTERIOR_ALERT',
  'EXTERIOR_ENTERING',
  'LOBBY_DIALOGUE',
  'CORRIDOR',
  'CORRIDOR_COMPLETE',
  'SERVER_ROOM_INTRO',
  'SERVER_ROOM_ACCESS',
  'SERVER_ISOLATED',
  'CONTROL_INTRO',
  'CONTROL_ROOM',
  'FINALE',
  'ARCHIVES_RESTORED',
] as const

export type GameState = (typeof SEQUENCE)[number]

export const INITIAL_STATE: GameState = 'EXTERIOR_ALERT'

/** Conditions de jeu vérifiées par les transitions. */
export interface ProgressFacts {
  /** Serveurs compromis isolés depuis le terminal / serveurs compromis à isoler */
  serversIsolated: number
  serversRequired: number
  /** Postes de la salle de contrôle résolus */
  stationsSolved: number
  stationsRequired: number
}

export function nextState(state: GameState): GameState | null {
  const i = SEQUENCE.indexOf(state)
  return i >= 0 && i < SEQUENCE.length - 1 ? SEQUENCE[i + 1] : null
}

/** Une transition n'est autorisée que vers l'état suivant, et sous condition de jeu. */
export function canTransition(from: GameState, to: GameState, f: ProgressFacts): boolean {
  if (nextState(from) !== to) return false
  if (to === 'SERVER_ISOLATED') return f.serversIsolated >= f.serversRequired
  if (to === 'FINALE') return f.stationsSolved >= f.stationsRequired
  return true
}

/** Applique une transition ; renvoie l'état inchangé si elle est interdite. */
export function transition(from: GameState, to: GameState, f: ProgressFacts): GameState {
  return canTransition(from, to, f) ? to : from
}

/** Sous-états de la salle de contrôle. */
export type ControlPhase =
  | 'intro' // cinématique d'entrée
  | 'explore' // déplacement libre
  | 'approach' // placement automatique devant le poste
  | 'focus' // grand écran 3D
  | 'closing' // l'écran retourne dans le moniteur
  | 'transition' // clé gagnée, poste suivant déverrouillé
  | 'finale'

/** Un poste n'est utilisable que s'il est déverrouillé (clé du poste précédent obtenue). */
export function isStationUnlocked(index: number, solved: readonly boolean[]): boolean {
  return index === 0 || !!solved[index - 1]
}

/** Alias d'URL du mode dev (?scene=…) */
export const DEV_SCENE_ALIASES: Record<string, GameState> = {
  exterior: 'EXTERIOR_ALERT',
  lobby: 'LOBBY_DIALOGUE',
  corridor: 'CORRIDOR',
  server: 'SERVER_ROOM_INTRO',
  'server-access': 'SERVER_ROOM_ACCESS',
  isolated: 'SERVER_ISOLATED',
  control: 'CONTROL_INTRO',
  stations: 'CONTROL_ROOM',
  finale: 'FINALE',
  end: 'ARCHIVES_RESTORED',
}

/**
 * Détermine l'état de départ. Le paramètre ?scene= n'est honoré qu'en développement :
 * en production, on démarre toujours à EXTERIOR_ALERT (impossible de sauter des étapes via l'URL).
 */
export function resolveStartState(search: string, isDev: boolean): GameState {
  if (!isDev) return INITIAL_STATE
  const scene = new URLSearchParams(search).get('scene')
  return (scene && DEV_SCENE_ALIASES[scene.toLowerCase()]) || INITIAL_STATE
}
