import { describe, expect, it } from 'vitest'
import {
  addDays, findConflicts, hoursByPerson, shiftHours, shiftRange, weekDates, weekStart, zonedParts, zonedToUtcIso,
  type Shift,
} from '../rosterUtils'

const SG = 'Asia/Singapore'

function shift(over: Partial<Shift>): Shift {
  return {
    id: 's', user_id: 'u1', start_at: '2026-12-08T01:00:00.000Z', end_at: '2026-12-08T10:00:00.000Z',
    break_minutes: 60, title: null, location: null, notes: null, status: 'draft', ...over,
  }
}

describe('timezone conversion', () => {
  it('converts workspace-local times to UTC and back', () => {
    expect(zonedToUtcIso('2026-12-08', '09:00', SG)).toBe('2026-12-08T01:00:00.000Z')
    expect(zonedParts('2026-12-08T01:00:00.000Z', SG)).toEqual({ date: '2026-12-08', time: '09:00' })
  })

  it('handles daylight-saving zones', () => {
    expect(zonedToUtcIso('2026-07-01', '09:00', 'Europe/London')).toBe('2026-07-01T08:00:00.000Z')
    expect(zonedToUtcIso('2026-12-01', '09:00', 'Europe/London')).toBe('2026-12-01T09:00:00.000Z')
  })
})

describe('week maths', () => {
  it('finds Monday and lists seven days', () => {
    expect(weekStart('2026-12-10')).toBe('2026-12-07') // Thursday -> Monday
    expect(weekStart('2026-12-13')).toBe('2026-12-07') // Sunday -> previous Monday
    expect(weekDates('2026-12-07')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('shiftRange and hours', () => {
  it('runs an overnight shift into the next day', () => {
    expect(shiftRange('2026-12-08', '22:00', '06:00', SG)).toEqual({
      start_at: '2026-12-08T14:00:00.000Z', end_at: '2026-12-08T22:00:00.000Z',
    })
  })

  it('subtracts the unpaid break', () => {
    expect(shiftHours(shift({}))).toBe(8)
    expect(shiftHours(shift({ break_minutes: 600 }))).toBe(0)
  })

  it('totals hours per person, skipping open shifts', () => {
    const totals = hoursByPerson([shift({ id: 'a' }), shift({ id: 'b' }), shift({ id: 'c', user_id: null })])
    expect(totals.get('u1')).toBe(16)
    expect(totals.size).toBe(1)
  })
})

describe('findConflicts', () => {
  it('flags overlapping shifts for the same person only', () => {
    const a = shift({ id: 'a' })
    const b = shift({ id: 'b', start_at: '2026-12-08T09:00:00.000Z', end_at: '2026-12-08T12:00:00.000Z' })
    const c = shift({ id: 'c', user_id: 'u2' })
    const d = shift({ id: 'd', start_at: '2026-12-08T10:00:00.000Z', end_at: '2026-12-08T12:00:00.000Z' }) // touches, no overlap with a
    const conflicts = findConflicts([a, b, c, d], [], SG)
    expect(conflicts.get('a')).toEqual(['Overlaps another shift'])
    expect(conflicts.get('c')).toBeUndefined()
    expect(conflicts.get('d')).toEqual(['Overlaps another shift']) // overlaps b
  })

  it('flags shifts on approved leave days in the workspace timezone', () => {
    const late = shift({ id: 'x', start_at: '2026-12-08T17:00:00.000Z', end_at: '2026-12-08T20:00:00.000Z' }) // 9 Dec 01:00 SG
    const conflicts = findConflicts([late], [{ user_id: 'u1', start_date: '2026-12-09', end_date: '2026-12-09' }], SG)
    expect(conflicts.get('x')).toEqual(['On approved leave'])
  })
})
