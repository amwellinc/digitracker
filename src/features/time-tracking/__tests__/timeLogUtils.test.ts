import { describe, expect, it } from 'vitest'
import { workedMinutes } from '../timeLogUtils'

describe('workedMinutes', () => {
  it('subtracts completed lunch from the clocked-in interval', () => {
    expect(workedMinutes(
      '2026-11-27T09:00:00.000Z',
      '2026-11-27T18:00:00.000Z',
      null,
      60,
    )).toBe(480)
  })

  it('subtracts an ongoing lunch period from the clocked-in interval', () => {
    expect(workedMinutes(
      '2026-11-27T09:00:00.000Z',
      '2026-11-27T18:00:00.000Z',
      '2026-11-27T17:00:00.000Z',
    )).toBe(480)
  })

  it('clamps a missing or invalid lunch start and negative durations to zero work', () => {
    expect(workedMinutes('2026-11-27T09:00:00.000Z', '2026-11-27T10:00:00.000Z', 'invalid', 0)).toBe(60)
    expect(workedMinutes('2026-11-27T10:00:00.000Z', '2026-11-27T09:00:00.000Z')).toBe(0)
  })
})
