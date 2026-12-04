/**
 * Minuteries des outils SCAN et EMERGENCY DISABLE (logique pure).
 * Choix : le cooldown démarre à la FIN de l'effet (le bouton reste indisponible pendant l'effet,
 * puis pendant le cooldown affiché en secondes).
 */

export interface ToolTimer {
  /** Fin de l'effet (secondes, horloge du jeu) */
  activeUntil: number
  /** Instant où l'outil redevient utilisable */
  readyAt: number
}

export interface ToolSpec {
  duration: number
  cooldown: number
}

export type ToolPhase = 'ready' | 'active' | 'cooldown'

export const idleTimer = (): ToolTimer => ({ activeUntil: -Infinity, readyAt: -Infinity })

export function toolPhase(t: ToolTimer, now: number): ToolPhase {
  if (now < t.activeUntil) return 'active'
  if (now < t.readyAt) return 'cooldown'
  return 'ready'
}

export function canUseTool(t: ToolTimer, now: number): boolean {
  return toolPhase(t, now) === 'ready'
}

/** Active l'outil si possible. Renvoie null si l'outil n'est pas prêt. */
export function activateTool(t: ToolTimer, spec: ToolSpec, now: number): ToolTimer | null {
  if (!canUseTool(t, now)) return null
  const activeUntil = now + spec.duration
  return { activeUntil, readyAt: activeUntil + spec.cooldown }
}

export function activeRemaining(t: ToolTimer, now: number): number {
  return Math.max(0, t.activeUntil - now)
}

export function cooldownRemaining(t: ToolTimer, now: number): number {
  return toolPhase(t, now) === 'cooldown' ? t.readyAt - now : 0
}

/** Vrai pendant la dernière seconde de l'effet : la réactivation est annoncée. */
export function isEndingSoon(t: ToolTimer, now: number, warning: number): boolean {
  return toolPhase(t, now) === 'active' && t.activeUntil - now <= warning
}

/** Les capteurs sont actifs sauf pendant EMERGENCY DISABLE. */
export function sensorsActive(disable: ToolTimer, now: number): boolean {
  return toolPhase(disable, now) !== 'active'
}
