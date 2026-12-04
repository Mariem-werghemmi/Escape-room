/**
 * Déplacement avec saut sur des plateformes (logique pure, testée).
 * Une plateforme est un rectangle au sol avec une hauteur de dessus. L'avatar ne peut pas
 * monter sur une plateforme plus haute que `stepHeight` sans sauter : elle se comporte comme un mur.
 */

export interface Platform {
  id: string
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  top: number
}

export interface Body {
  x: number
  y: number
  z: number
  vy: number
  grounded: boolean
}

export interface Circle {
  x: number
  z: number
  radius: number
}

export interface PlatformWorld {
  platforms: readonly Platform[]
  /** Obstacles solides circulaires (toute hauteur) */
  blockers?: readonly Circle[]
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  radius: number
  stepHeight: number
  gravity: number
}

function overlapsRect(x: number, z: number, r: number, p: Platform) {
  const cx = Math.max(p.minX, Math.min(x, p.maxX))
  const cz = Math.max(p.minZ, Math.min(z, p.maxZ))
  const dx = x - cx
  const dz = z - cz
  return dx * dx + dz * dz < r * r
}

/** Hauteur du sol sous l'avatar (plateforme la plus haute qui le soutient, sinon 0). On utilise le centre. */
export function groundHeight(x: number, z: number, world: Pick<PlatformWorld, 'platforms'>): number {
  let h = 0
  for (const p of world.platforms) if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) h = Math.max(h, p.top)
  return h
}

/** Vrai si la position (x, z) est bloquée pour un corps dont les pieds sont à la hauteur y. */
export function blockedAt(x: number, z: number, y: number, world: PlatformWorld): boolean {
  for (const p of world.platforms) {
    if (p.top > y + world.stepHeight && overlapsRect(x, z, world.radius * 0.9, p)) return true
  }
  for (const b of world.blockers ?? []) {
    const dx = x - b.x
    const dz = z - b.z
    if (dx * dx + dz * dz < (b.radius + world.radius) ** 2) return true
  }
  return false
}

/**
 * Un pas de simulation. `move` est la direction voulue (longueur ≤ 1) multipliée par la vitesse,
 * `jump` demande un saut (pris en compte seulement au sol).
 */
export function stepBody(body: Body, move: { x: number; z: number }, jump: boolean, dt: number, jumpVelocity: number, world: PlatformWorld): Body {
  let { x, y, z, vy, grounded } = body

  if (jump && grounded) {
    vy = jumpVelocity
    grounded = false
  }

  // Horizontal, axe par axe (glisse le long des bords)
  const clampX = (v: number) => Math.min(world.bounds.maxX - world.radius, Math.max(world.bounds.minX + world.radius, v))
  const clampZ = (v: number) => Math.min(world.bounds.maxZ - world.radius, Math.max(world.bounds.minZ + world.radius, v))
  const nx = clampX(x + move.x * dt)
  if (!blockedAt(nx, z, y, world)) x = nx
  const nz = clampZ(z + move.z * dt)
  if (!blockedAt(x, nz, y, world)) z = nz

  // Vertical
  const ground = groundHeight(x, z, world)
  vy -= world.gravity * dt
  y += vy * dt
  if (y <= ground) {
    // Petite marche (≤ stepHeight) : on la monte automatiquement
    y = ground
    vy = 0
    grounded = true
  } else if (grounded && y - ground > 0.001 && vy <= 0) {
    // On quitte le bord d'une plateforme : chute
    grounded = false
  }
  if (grounded && ground < y) {
    grounded = false
  }
  return { x, y, z, vy, grounded }
}
