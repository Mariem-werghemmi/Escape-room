import { describe, expect, it } from 'vitest'
import { BREACH_CONFIG } from '../breach.config'
import { blockedAt, groundHeight, stepBody, type Body, type PlatformWorld } from './platforms'

const S = BREACH_CONFIG.serverRoom
const world: PlatformWorld = {
  platforms: S.platforms,
  blockers: [S.core],
  bounds: { minX: -10, maxX: 10, minZ: -8, maxZ: 9 },
  radius: S.avatarRadius,
  stepHeight: S.stepHeight,
  gravity: S.gravity,
}
const body = (x: number, z: number, y = 0): Body => ({ x, y, z, vy: 0, grounded: true })

/** Simule n secondes avec une direction constante. */
function run(b: Body, move: { x: number; z: number }, seconds: number, jumpAt: number[] = []) {
  const dt = 1 / 60
  let t = 0
  while (t < seconds) {
    const jump = jumpAt.some((j) => Math.abs(j - t) < dt / 2)
    b = stepBody(b, move, jump, dt, S.jumpVelocity, world)
    t += dt
  }
  return b
}

describe('plateformes et saut', () => {
  it('le sol vaut 0 hors des plateformes et la hauteur du dessus sur une plateforme', () => {
    expect(groundHeight(0, 6, world)).toBe(0)
    expect(groundHeight(0, 2, world)).toBe(0.45)
    expect(groundHeight(0, -2.8, world)).toBe(1.4)
  })

  it("chaque marche de l'estrade est trop haute pour être montée sans sauter", () => {
    expect(blockedAt(0, 2.0, 0, world)).toBe(true)
    expect(blockedAt(0, 1.0, 0.45, world)).toBe(true)
    expect(blockedAt(0, 0.0, 0.95, world)).toBe(true)
  })

  it("sans sauter, l'avatar reste bloqué au pied de l'estrade", () => {
    const b = run(body(0, 5), { x: 0, z: -S.moveSpeed }, 3)
    expect(b.y).toBe(0)
    expect(b.z).toBeGreaterThan(1.6)
  })

  it("en sautant de marche en marche, l'avatar atteint l'estrade du serveur", () => {
    let b = run(body(0, 5), { x: 0, z: -S.moveSpeed }, 1.2) // au pied de la marche 1
    for (let i = 0; i < 3; i++) b = run(b, { x: 0, z: -S.moveSpeed }, 0.9, [0])
    expect(b.y).toBeCloseTo(1.4)
    expect(groundHeight(b.x, b.z, world)).toBe(1.4)
  })

  it('le saut ne fonctionne qu’au sol (pas de double saut)', () => {
    let b = stepBody(body(0, 6), { x: 0, z: 0 }, true, 1 / 60, S.jumpVelocity, world)
    const vy = b.vy
    b = stepBody(b, { x: 0, z: 0 }, true, 1 / 60, S.jumpVelocity, world)
    expect(b.vy).toBeLessThan(vy)
  })

  it("on retombe en quittant le bord d'une plateforme", () => {
    const b = run(body(0, 2.2, 0.45), { x: 0, z: S.moveSpeed }, 1.5)
    expect(b.y).toBe(0)
    expect(b.grounded).toBe(true)
  })

  it('le noyau du serveur est un obstacle', () => {
    expect(blockedAt(S.core.x, S.core.z + S.core.radius, 1.4, world)).toBe(true)
  })
})
