import { describe, expect, it } from 'vitest'
import { moveInRoom, withinRadius } from './space'

describe('salle circulaire', () => {
  it("l'avatar reste dans la salle", () => {
    const p = moveInRoom(0, 0, 50, 0, 0.3, 10, [])
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(9.7)
  })
  it("l'avatar ne traverse pas un obstacle", () => {
    const p = moveInRoom(-2, 0, 1.5, 0, 0.3, 10, [{ x: 0, z: 0, radius: 1 }])
    expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(1.3 - 1e-9)
  })
  it('la zone du couloir est autorisée hors du cercle', () => {
    const p = moveInRoom(0, 10.5, 0, 2, 0.3, 11, [], { minX: -2, maxX: 2, minZ: 9, maxZ: 17 })
    expect(p.z).toBeCloseTo(12.5)
  })
  it('détecte la portée d’interaction', () => {
    expect(withinRadius(0, 0, 1, 1, 1.5)).toBe(true)
    expect(withinRadius(0, 0, 2, 2, 1.5)).toBe(false)
  })
})
