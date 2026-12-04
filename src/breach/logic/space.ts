/** Déplacement dans une salle circulaire avec obstacles circulaires (logique pure, testée). */

export interface CircleObstacle {
  x: number
  z: number
  radius: number
}

/**
 * Applique un déplacement puis repousse l'avatar hors des obstacles et dans la salle.
 * Les obstacles sont résolus par projection (l'avatar glisse le long du bord).
 */
export function moveInRoom(
  x: number,
  z: number,
  dx: number,
  dz: number,
  radius: number,
  roomRadius: number,
  obstacles: readonly CircleObstacle[],
  /** Zone rectangulaire autorisée hors de la salle (couloir / seuil de porte) */
  extra?: { minX: number; maxX: number; minZ: number; maxZ: number },
): { x: number; z: number } {
  let nx = x + dx
  let nz = z + dz
  for (let pass = 0; pass < 2; pass++) {
    for (const o of obstacles) {
      const ox = nx - o.x
      const oz = nz - o.z
      const d = Math.hypot(ox, oz)
      const min = o.radius + radius
      if (d < min && d > 1e-6) {
        nx = o.x + (ox / d) * min
        nz = o.z + (oz / d) * min
      }
    }
    const inExtra = extra && nx >= extra.minX + radius && nx <= extra.maxX - radius && nz >= extra.minZ && nz <= extra.maxZ
    const d = Math.hypot(nx, nz)
    const max = roomRadius - radius
    if (!inExtra && d > max) {
      nx = (nx / d) * max
      nz = (nz / d) * max
    }
  }
  return { x: nx, z: nz }
}

/** Vrai si l'avatar est assez proche d'un point d'interaction. */
export function withinRadius(x: number, z: number, tx: number, tz: number, r: number): boolean {
  return Math.hypot(x - tx, z - tz) <= r
}
