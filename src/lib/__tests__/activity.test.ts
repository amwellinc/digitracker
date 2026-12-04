import { describe, it, expect } from 'vitest'
import { getPresenceStatus, isIdle } from '../activity'

describe('isIdle (cosmetic 20-minute "Idle" badge — does not disconnect the session)', () => {
  it('returns false with no last-activity timestamp', () => {
    expect(isIdle(null)).toBe(false)
    expect(isIdle(undefined)).toBe(false)
  })

  it('returns true once last activity is older than 20 minutes', () => {
    const old = new Date(Date.now() - 25 * 60 * 1000).toISOString()
    expect(isIdle(old)).toBe(true)
  })

  it('returns false for recent activity', () => {
    const recent = new Date(Date.now() - 5 * 60 * 1000).toISOString()
    expect(isIdle(recent)).toBe(false)
  })
})

describe('getPresenceStatus', () => {
  const now = Date.parse('2026-11-27T05:00:00.000Z')

  it('is offline when there is no current-business-day active session', () => {
    expect(getPresenceStatus('working', '2026-11-26', '2026-11-27', '2026-11-27T04:59:00Z', null, now))
      .toBe('offline')
    expect(getPresenceStatus('clocked_out', '2026-11-27', '2026-11-27', null, null, now))
      .toBe('offline')
  })

  it('is offline when the heartbeat is stale even if the activity timestamp is recent', () => {
    expect(getPresenceStatus('working', '2026-11-27', '2026-11-27', '2026-11-27T04:30:00Z', '2026-11-27T04:59:00Z', now))
      .toBe('offline')
  })

  it('is idle when the heartbeat is live but work activity is stale', () => {
    expect(getPresenceStatus('working', '2026-11-27', '2026-11-27', '2026-11-27T04:59:00Z', '2026-11-27T04:30:00Z', now))
      .toBe('idle')
  })

  it('is online for fresh activity and for an active lunch session', () => {
    expect(getPresenceStatus('working', '2026-11-27', '2026-11-27', '2026-11-27T04:59:00Z', '2026-11-27T04:59:00Z', now))
      .toBe('online')
    expect(getPresenceStatus('lunch', '2026-11-27', '2026-11-27', '2026-11-27T04:59:00Z', '2026-11-27T04:00:00Z', now))
      .toBe('online')
  })
})
