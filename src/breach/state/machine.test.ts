import { describe, expect, it } from 'vitest'
import { canTransition, INITIAL_STATE, isStationUnlocked, nextState, resolveStartState, SEQUENCE, transition, type ProgressFacts } from './machine'

const ok: ProgressFacts = { serversIsolated: 3, serversRequired: 3, stationsSolved: 4, stationsRequired: 4 }

describe('machine à états', () => {
  it("suit l'ordre défini jusqu'aux archives restaurées", () => {
    let s = INITIAL_STATE
    for (const expected of SEQUENCE.slice(1)) {
      s = transition(s, expected, ok)
      expect(s).toBe(expected)
    }
    expect(s).toBe('ARCHIVES_RESTORED')
    expect(nextState(s)).toBeNull()
  })

  it('interdit de sauter des étapes ou de reculer', () => {
    expect(canTransition('EXTERIOR_ALERT', 'CORRIDOR', ok)).toBe(false)
    expect(canTransition('CORRIDOR', 'SERVER_ROOM_INTRO', ok)).toBe(false)
    expect(canTransition('SERVER_ROOM_ACCESS', 'CONTROL_INTRO', ok)).toBe(false)
    expect(canTransition('CONTROL_ROOM', 'ARCHIVES_RESTORED', ok)).toBe(false)
    expect(canTransition('CORRIDOR', 'LOBBY_DIALOGUE', ok)).toBe(false)
  })

  it('tous les serveurs compromis doivent être isolés', () => {
    expect(canTransition('SERVER_ROOM_ACCESS', 'SERVER_ISOLATED', { ...ok, serversIsolated: 2 })).toBe(false)
    expect(canTransition('SERVER_ROOM_ACCESS', 'SERVER_ISOLATED', ok)).toBe(true)
  })

  it('la finale exige les quatre postes', () => {
    expect(canTransition('CONTROL_ROOM', 'FINALE', { ...ok, stationsSolved: 3 })).toBe(false)
    expect(canTransition('CONTROL_ROOM', 'FINALE', ok)).toBe(true)
  })

  it('chaque poste ne se déverrouille qu’avec la clé du précédent', () => {
    expect(isStationUnlocked(0, [false, false, false, false])).toBe(true)
    expect(isStationUnlocked(1, [false, false, false, false])).toBe(false)
    expect(isStationUnlocked(1, [true, false, false, false])).toBe(true)
    expect(isStationUnlocked(3, [true, true, false, false])).toBe(false)
  })

  it("?scene= n'est honoré qu'en dev", () => {
    expect(resolveStartState('?scene=corridor', true)).toBe('CORRIDOR')
    expect(resolveStartState('?scene=end', false)).toBe('EXTERIOR_ALERT')
    expect(resolveStartState('?scene=nope', true)).toBe('EXTERIOR_ALERT')
  })
})
