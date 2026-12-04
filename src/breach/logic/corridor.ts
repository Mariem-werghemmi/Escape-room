/**
 * Logique pure du couloir : lecture de la disposition, géométrie monde, hitbox,
 * vérification de solvabilité (BFS sans recul) et collisions.
 * Aucune dépendance à three.js : tout est testable unitairement.
 */

export type CellKind = 'safe' | 'trap' | 'laser' | 'pillar'

export interface Cell {
  row: number
  col: number
  kind: CellKind
}

/** Rectangle aligné au sol (plan XZ). */
export interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface Hazard {
  id: string
  type: 'trap' | 'laser'
  row: number
  /** Colonnes couvertes (une pour une dalle, plusieurs pour un faisceau) */
  cols: number[]
  rect: Rect
}

export interface CorridorGeometry {
  rows: number
  cols: number
  tileSize: number
  width: number
  /** z de la frontière départ/rangée 0 (= 0) ; les rangées vont vers -z */
  gridEndZ: number
  bounds: Rect
  startPosition: { x: number; z: number }
  /** L'avatar a atteint la zone de sortie au-delà de cette valeur de z */
  exitZ: number
  cells: Cell[][]
  hazards: Hazard[]
  pillars: Rect[]
}

export interface CorridorParams {
  layout: readonly string[]
  tileSize: number
  startZoneDepth: number
  exitZoneDepth: number
  trapInset: number
  laserDepth: number
}

const KIND_BY_CHAR: Record<string, CellKind> = { '.': 'safe', T: 'trap', L: 'laser', '#': 'pillar' }

export function parseLayout(layout: readonly string[]): Cell[][] {
  if (layout.length === 0) throw new Error('Disposition du couloir vide')
  const cols = layout[0].length
  return layout.map((line, row) => {
    if (line.length !== cols) throw new Error(`Rangée ${row} : ${line.length} colonnes au lieu de ${cols}`)
    return [...line].map((ch, col) => {
      const kind = KIND_BY_CHAR[ch]
      if (!kind) throw new Error(`Caractère inconnu '${ch}' (rangée ${row}, colonne ${col})`)
      return { row, col, kind }
    })
  })
}

export function cellCenter(row: number, col: number, cols: number, tileSize: number) {
  return { x: (col - (cols - 1) / 2) * tileSize, z: -(row + 0.5) * tileSize }
}

export function buildCorridor(p: CorridorParams): CorridorGeometry {
  const cells = parseLayout(p.layout)
  const rows = cells.length
  const cols = cells[0].length
  const S = p.tileSize
  const width = cols * S
  const gridEndZ = -rows * S
  const hazards: Hazard[] = []
  const pillars: Rect[] = []

  for (let r = 0; r < rows; r++) {
    let c = 0
    while (c < cols) {
      const cell = cells[r][c]
      const { x, z } = cellCenter(r, c, cols, S)
      if (cell.kind === 'trap') {
        const h = S / 2 - p.trapInset
        hazards.push({
          id: `trap-${r}-${c}`,
          type: 'trap',
          row: r,
          cols: [c],
          rect: { minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h },
        })
      } else if (cell.kind === 'pillar') {
        const h = S / 2
        pillars.push({ minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h })
      } else if (cell.kind === 'laser') {
        // Les 'L' consécutifs forment un seul faisceau entre deux capteurs.
        const start = c
        while (c + 1 < cols && cells[r][c + 1].kind === 'laser') c++
        const left = cellCenter(r, start, cols, S).x - S / 2
        const right = cellCenter(r, c, cols, S).x + S / 2
        const runCols = Array.from({ length: c - start + 1 }, (_, i) => start + i)
        hazards.push({
          id: `laser-${r}-${start}`,
          type: 'laser',
          row: r,
          cols: runCols,
          rect: { minX: left, maxX: right, minZ: z - p.laserDepth / 2, maxZ: z + p.laserDepth / 2 },
        })
      }
      c++
    }
  }

  return {
    rows,
    cols,
    tileSize: S,
    width,
    gridEndZ,
    bounds: { minX: -width / 2, maxX: width / 2, minZ: gridEndZ - p.exitZoneDepth, maxZ: p.startZoneDepth },
    startPosition: { x: 0, z: p.startZoneDepth * 0.5 },
    exitZ: gridEndZ - 0.6,
    cells,
    hazards,
    pillars,
  }
}

/**
 * Recherche en largeur d'un chemin sûr sans recul : depuis n'importe quelle dalle sûre de la
 * rangée 0, on peut avancer (rangée suivante) ou se décaler latéralement, jamais revenir en arrière.
 * Renvoie le chemin le plus court (liste de cellules) ou null s'il n'existe pas.
 */
export function findSafePath(cells: Cell[][]): Cell[] | null {
  const rows = cells.length
  const cols = cells[0].length
  const isSafe = (r: number, c: number) => c >= 0 && c < cols && cells[r][c].kind === 'safe'
  const key = (r: number, c: number) => r * cols + c
  const prev = new Map<number, number | null>()
  const queue: [number, number][] = []

  for (let c = 0; c < cols; c++) {
    if (isSafe(0, c)) {
      queue.push([0, c])
      prev.set(key(0, c), null)
    }
  }

  while (queue.length) {
    const [r, c] = queue.shift()!
    if (r === rows - 1) {
      const path: Cell[] = []
      let k: number | null = key(r, c)
      while (k !== null) {
        path.unshift(cells[Math.floor(k / cols)][k % cols])
        k = prev.get(k) ?? null
      }
      return path
    }
    // Mouvements autorisés : gauche, droite, avant. Jamais vers r - 1.
    const moves: [number, number][] = [
      [r, c - 1],
      [r, c + 1],
      [r + 1, c],
    ]
    for (const [nr, nc] of moves) {
      if (nr < rows && isSafe(nr, nc) && !prev.has(key(nr, nc))) {
        prev.set(key(nr, nc), key(r, c))
        queue.push([nr, nc])
      }
    }
  }
  return null
}

/** Vérification de solvabilité (exécutée en dev au chargement) : lève une erreur si la règle est violée. */
export function assertSolvable(cells: Cell[][]): Cell[] {
  const path = findSafePath(cells)
  if (!path) {
    throw new Error('[BREACH] Disposition du couloir invalide : aucun chemin sûr sans recul entre le départ et la sortie.')
  }
  return path
}

/** Intersection cercle / rectangle aligné. */
export function circleIntersectsRect(x: number, z: number, radius: number, r: Rect): boolean {
  const cx = Math.max(r.minX, Math.min(x, r.maxX))
  const cz = Math.max(r.minZ, Math.min(z, r.maxZ))
  const dx = x - cx
  const dz = z - cz
  return dx * dx + dz * dz < radius * radius
}

export function overlappingHazards(x: number, z: number, radius: number, hazards: Hazard[]): string[] {
  return hazards.filter((h) => circleIntersectsRect(x, z, radius, h.rect)).map((h) => h.id)
}

/**
 * Déplacement avec collisions solides (murs latéraux, fond, piliers).
 * Résolution par axe : l'avatar glisse le long des obstacles au lieu de s'y bloquer.
 */
export function moveWithCollisions(
  x: number,
  z: number,
  dx: number,
  dz: number,
  radius: number,
  geo: Pick<CorridorGeometry, 'bounds' | 'pillars'>,
): { x: number; z: number } {
  const blocked = (px: number, pz: number) => geo.pillars.some((p) => circleIntersectsRect(px, pz, radius, p))
  const clampX = (v: number) => Math.min(geo.bounds.maxX - radius, Math.max(geo.bounds.minX + radius, v))
  const clampZ = (v: number) => Math.min(geo.bounds.maxZ - radius, Math.max(geo.bounds.minZ + radius, v))

  let nx = clampX(x + dx)
  if (blocked(nx, z)) nx = x
  let nz = clampZ(z + dz)
  if (blocked(nx, nz)) nz = z
  return { x: nx, z: nz }
}

/** État de la détection, avec délai de grâce à la réactivation des capteurs. */
export interface DetectionState {
  /** Pièges sur lesquels se trouvait l'avatar à la réactivation : ignorés jusqu'à ce qu'il les quitte */
  graceIds: string[]
  /** Aucun déclenchement avant cet instant */
  graceUntil: number
  sensorsWereActive: boolean
}

export const initialDetectionState = (): DetectionState => ({ graceIds: [], graceUntil: 0, sensorsWereActive: true })

export interface DetectionInput {
  overlapping: string[]
  sensorsActive: boolean
  /** Gel / téléportation en cours : aucune nouvelle détection n'est comptée */
  frozen: boolean
  now: number
  graceDuration: number
}

export function stepDetection(state: DetectionState, input: DetectionInput): { detected: boolean; state: DetectionState } {
  const { overlapping, sensorsActive, frozen, now, graceDuration } = input

  if (!sensorsActive) {
    return { detected: false, state: { graceIds: [], graceUntil: 0, sensorsWereActive: false } }
  }

  let graceIds = state.graceIds
  let graceUntil = state.graceUntil
  if (!state.sensorsWereActive) {
    // Réactivation : l'avatar n'est pas puni instantanément s'il se trouve sur un piège.
    graceIds = [...overlapping]
    graceUntil = now + graceDuration
  }
  // Un piège sort de la grâce dès que l'avatar l'a quitté.
  graceIds = graceIds.filter((id) => overlapping.includes(id))

  const next: DetectionState = { graceIds, graceUntil, sensorsWereActive: true }
  if (frozen || now < graceUntil) return { detected: false, state: next }
  const detected = overlapping.some((id) => !graceIds.includes(id))
  return { detected, state: next }
}
