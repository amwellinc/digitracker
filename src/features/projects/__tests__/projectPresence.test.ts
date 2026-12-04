import { describe, it, expect } from 'vitest'
import { presenceFromStatus } from '../projectPresence'

describe('presenceFromStatus', () => {
  it('is offline when there is no active session', () => {
    expect(presenceFromStatus(null, null, null)).toBe('offline')
  })

  it('is online when the heartbeat and activity are recent', () => {
    const now = Date.now()
    const recent = new Date(now - 5 * 60 * 1000).toISOString()
    expect(presenceFromStatus('working', recent, recent, now)).toBe('online')
  })

  it('is idle when working but inactive while the heartbeat remains fresh', () => {
    const now = Date.now()
    const recent = new Date(now - 5 * 60 * 1000).toISOString()
    const old = new Date(now - 25 * 60 * 1000).toISOString()
    expect(presenceFromStatus('working', old, recent, now)).toBe('idle')
  })

  it('is offline for a stale heartbeat, including during lunch', () => {
    const now = Date.now()
    const old = new Date(now - 25 * 60 * 1000).toISOString()
    expect(presenceFromStatus('lunch', old, old, now)).toBe('offline')
  })

  it('is online while on lunch with a fresh heartbeat, regardless of activity', () => {
    const now = Date.now()
    const recent = new Date(now - 5 * 60 * 1000).toISOString()
    const old = new Date(now - 3 * 60 * 60 * 1000).toISOString()
    expect(presenceFromStatus('lunch', old, recent, now)).toBe('online')
  })
})
