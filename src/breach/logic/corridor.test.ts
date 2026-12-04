import { describe, expect, it } from 'vitest'
import { BREACH_CONFIG } from '../breach.config'
import {
  assertSolvable,
  buildCorridor,
  findSafePath,
  initialDetectionState,
  moveWithCollisions,
  overlappingHazards,
  parseLayout,
  stepDetection,
} from './corridor'

const C = BREACH_CONFIG.corridor
const geo = buildCorridor(C)

describe('disposition du couloir', () => {
  it('a 5 colonnes et un parcours court (4 à 5 rangées)', () => {
    expect(geo.cols).toBe(5)
    expect(geo.rows).toBeGreaterThanOrEqual(4)
    expect(geo.rows).toBeLessThanOrEqual(5)
  })

  it('contient pièges, faisceaux et passages étroits', () => {
    expect(geo.hazards.some((h) => h.type === 'trap')).toBe(true)
    expect(geo.hazards.some((h) => h.type === 'laser')).toBe(true)
    expect(geo.pillars.length).toBeGreaterThan(0)
  })

  it('est solvable sans recul (BFS)', () => {
    const path = assertSolvable(geo.cells)
    expect(path[0].row).toBe(0)
    expect(path[path.length - 1].row).toBe(geo.rows - 1)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]
      const b = path[i]
      expect(b.row).toBeGreaterThanOrEqual(a.row) // jamais de recul
      expect(Math.abs(b.row - a.row) + Math.abs(b.col - a.col)).toBe(1) // pas continu
      expect(b.kind).toBe('safe')
    }
  })

  it("n'est pas trivial : aucune colonne entièrement sûre", () => {
    for (let c = 0; c < geo.cols; c++) {
      expect(geo.cells.every((row) => row[c].kind === 'safe')).toBe(false)
    }
  })

  it('détecte une disposition insoluble', () => {
    expect(findSafePath(parseLayout(['...', 'TTT', '...']))).toBeNull()
    expect(() => assertSolvable(parseLayout(['...', 'LLL', '...']))).toThrow()
  })

  it('refuse un chemin qui exige de reculer', () => {
    // Le seul passage oblige à redescendre d'une rangée : interdit.
    const cells = parseLayout(['.TTT', '.T..', '...T', 'TTT.'])
    // (0,0)->(1,0)->(2,0)->(2,1)->(2,2)->(1,2) serait un recul ; (2,2)->(3,2) est piégé.
    expect(findSafePath(cells)).toBeNull()
  })

  it('rejette une disposition mal formée', () => {
    expect(() => parseLayout(['...', '..'])).toThrow()
    expect(() => parseLayout(['.x.'])).toThrow()
  })
})

describe('collisions', () => {
  const r = C.avatarRadius

  it('une dalle piégée déclenche une détection', () => {
    const trap = geo.hazards.find((h) => h.type === 'trap')!
    const x = (trap.rect.minX + trap.rect.maxX) / 2
    const z = (trap.rect.minZ + trap.rect.maxZ) / 2
    expect(overlappingHazards(x, z, r, geo.hazards)).toContain(trap.id)
  })

  it('le centre de chaque dalle sûre ne déclenche jamais de détection', () => {
    for (const row of geo.cells) {
      for (const cell of row) {
        if (cell.kind !== 'safe') continue
        const x = (cell.col - (geo.cols - 1) / 2) * geo.tileSize
        const z = -(cell.row + 0.5) * geo.tileSize
        expect(overlappingHazards(x, z, r, geo.hazards)).toEqual([])
      }
    }
  })

  it('suivre le chemin sûr (centres et transitions) ne déclenche rien', () => {
    const path = findSafePath(geo.cells)!
    const pts = path.map((c) => ({ x: (c.col - (geo.cols - 1) / 2) * geo.tileSize, z: -(c.row + 0.5) * geo.tileSize }))
    for (let i = 1; i < pts.length; i++) {
      for (let t = 0; t <= 1; t += 0.05) {
        const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t
        const z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t
        expect(overlappingHazards(x, z, r, geo.hazards)).toEqual([])
      }
    }
  })

  it('un faisceau laser déclenche une détection', () => {
    const laser = geo.hazards.find((h) => h.type === 'laser')!
    const x = (laser.rect.minX + laser.rect.maxX) / 2
    const z = (laser.rect.minZ + laser.rect.maxZ) / 2
    expect(overlappingHazards(x, z, r, geo.hazards)).toContain(laser.id)
  })

  it("l'avatar ne traverse ni les murs ni les piliers", () => {
    const out = moveWithCollisions(0, 0, 100, 0, r, geo)
    expect(out.x).toBeLessThanOrEqual(geo.bounds.maxX - r + 1e-9)
    const p = geo.pillars[0]
    const pz = (p.minZ + p.maxZ) / 2
    const from = { x: p.maxX + r + 0.05, z: pz }
    const moved = moveWithCollisions(from.x, from.z, -0.2, 0, r, geo)
    expect(moved.x).toBe(from.x)
  })
})

describe('détection et délai de grâce', () => {
  const base = { graceDuration: 0.6, frozen: false }

  it('détecte sur un piège quand les capteurs sont actifs', () => {
    const r = stepDetection(initialDetectionState(), { ...base, overlapping: ['t'], sensorsActive: true, now: 1 })
    expect(r.detected).toBe(true)
  })

  it('aucune détection pendant le gel (pas de double déclenchement)', () => {
    const r = stepDetection(initialDetectionState(), { ...base, overlapping: ['t'], sensorsActive: true, frozen: true, now: 1 })
    expect(r.detected).toBe(false)
  })

  it('aucune détection pendant DISABLE, reprise après réactivation', () => {
    let s = initialDetectionState()
    let r = stepDetection(s, { ...base, overlapping: ['t'], sensorsActive: false, now: 1 })
    expect(r.detected).toBe(false)
    s = r.state
    // Réactivation alors que l'avatar n'est sur rien
    r = stepDetection(s, { ...base, overlapping: [], sensorsActive: true, now: 2 })
    s = r.state
    r = stepDetection(s, { ...base, overlapping: ['t'], sensorsActive: true, now: 3 })
    expect(r.detected).toBe(true)
  })

  it("pas de punition instantanée si la réactivation tombe sur un piège", () => {
    let s = stepDetection(initialDetectionState(), { ...base, overlapping: ['t'], sensorsActive: false, now: 1 }).state
    let r = stepDetection(s, { ...base, overlapping: ['t'], sensorsActive: true, now: 2 })
    expect(r.detected).toBe(false)
    s = r.state
    // Toujours sur le même piège après la grâce temporelle : toujours épargné tant qu'il ne l'a pas quitté
    r = stepDetection(s, { ...base, overlapping: ['t'], sensorsActive: true, now: 3 })
    expect(r.detected).toBe(false)
    s = r.state
    // Il le quitte puis y revient : détecté
    s = stepDetection(s, { ...base, overlapping: [], sensorsActive: true, now: 3.1 }).state
    r = stepDetection(s, { ...base, overlapping: ['t'], sensorsActive: true, now: 3.2 })
    expect(r.detected).toBe(true)
  })
})
