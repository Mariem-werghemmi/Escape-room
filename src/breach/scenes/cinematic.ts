/** Cinématique en cours : le HUD peut la passer (bouton « Passer »). */
export const cinematic: { skip: (() => void) | null } = { skip: null }

/** Angle équivalent à `target` le plus proche de `from` (évite les tours complets). */
export function nearAngle(target: number, from: number) {
  let t = target
  while (t - from > Math.PI) t -= Math.PI * 2
  while (t - from < -Math.PI) t += Math.PI * 2
  return t
}
