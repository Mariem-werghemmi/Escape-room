import { describe, expect, it } from 'vitest'
import { BREACH_CONFIG } from '../breach.config'
import { activeRemaining, cooldownRemaining, idleTimer, isEndingSoon, sensorsActive, toolPhase, activateTool } from './tools'

const { scan, disable, reactivationWarning } = BREACH_CONFIG.tools

describe('outils', () => {
  it('SCAN dure 4 s puis 12 s de cooldown', () => {
    const t = activateTool(idleTimer(), scan, 10)!
    expect(toolPhase(t, 10)).toBe('active')
    expect(activeRemaining(t, 12)).toBeCloseTo(2)
    expect(toolPhase(t, 13.99)).toBe('active')
    expect(toolPhase(t, 14)).toBe('cooldown')
    expect(cooldownRemaining(t, 20)).toBeCloseTo(6)
    expect(toolPhase(t, 26)).toBe('ready')
  })

  it("refuse l'activation pendant l'effet et le cooldown", () => {
    const t = activateTool(idleTimer(), scan, 0)!
    expect(activateTool(t, scan, 2)).toBeNull()
    expect(activateTool(t, scan, 10)).toBeNull()
    expect(activateTool(t, scan, 16)).not.toBeNull()
  })

  it('EMERGENCY DISABLE coupe les capteurs 5 s, cooldown 30 s', () => {
    const t = activateTool(idleTimer(), disable, 0)!
    expect(sensorsActive(t, 0.1)).toBe(false)
    expect(sensorsActive(t, 4.9)).toBe(false)
    expect(sensorsActive(t, 5)).toBe(true)
    expect(toolPhase(t, 34.9)).toBe('cooldown')
    expect(toolPhase(t, 35)).toBe('ready')
  })

  it('annonce la réactivation 1 s avant', () => {
    const t = activateTool(idleTimer(), disable, 0)!
    expect(isEndingSoon(t, 3.9, reactivationWarning)).toBe(false)
    expect(isEndingSoon(t, 4.1, reactivationWarning)).toBe(true)
    expect(isEndingSoon(t, 5.1, reactivationWarning)).toBe(false)
  })

  it('les capteurs sont actifs par défaut', () => {
    expect(sensorsActive(idleTimer(), 0)).toBe(true)
  })
})
