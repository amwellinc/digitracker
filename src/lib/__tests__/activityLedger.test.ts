import { describe, expect, it } from 'vitest'
import { ActivityLedger, BUCKET_MS, activityPercent } from '../activityLedger'

const T0 = 1_800_000_000_000 - (1_800_000_000_000 % BUCKET_MS) // a bucket boundary
const min = (n: number) => n * 60_000

describe('ActivityLedger', () => {
  it('counts active seconds into the 5-minute bucket', () => {
    const ledger = new ActivityLedger(T0)
    const [bucket] = ledger.flush(T0 + min(2))
    expect(bucket).toEqual({ bucketStart: T0, active: 120, idle: 0, locked: 0 })
  })

  it('splits time across bucket boundaries and states', () => {
    const ledger = new ActivityLedger(T0)
    ledger.setState('idle', T0 + min(4))
    const buckets = ledger.flush(T0 + min(7))
    expect(buckets).toEqual([
      { bucketStart: T0, active: 240, idle: 60, locked: 0 },
      { bucketStart: T0 + BUCKET_MS, active: 0, idle: 120, locked: 0 },
    ])
  })

  it('drops finished buckets after reporting them once but keeps the open one cumulative', () => {
    const ledger = new ActivityLedger(T0)
    ledger.flush(T0 + min(6))
    const next = ledger.flush(T0 + min(8))
    expect(next).toEqual([{ bucketStart: T0 + BUCKET_MS, active: 180, idle: 0, locked: 0 }])
  })

  it('reports the idle stretch when the person comes back, backdated to when idle began', () => {
    const ledger = new ActivityLedger(T0)
    ledger.setState('idle', T0 + min(3), T0 + min(2))
    ledger.setState('locked', T0 + min(5))
    const stretch = ledger.setState('active', T0 + min(20))
    expect(stretch).toEqual({ startedAt: T0 + min(2), endedAt: T0 + min(20) })
    expect(ledger.idleStartedAt).toBeNull()
  })

  it('does not report a stretch when going from active to active', () => {
    const ledger = new ActivityLedger(T0)
    expect(ledger.setState('active', T0 + min(1))).toBeNull()
  })

  it('never exceeds 300 seconds per bucket', () => {
    const ledger = new ActivityLedger(T0)
    const [bucket] = ledger.flush(T0 + BUCKET_MS - 1)
    expect(bucket.active).toBeLessThanOrEqual(300)
  })
})

describe('activityPercent', () => {
  it('returns rounded active share or null when nothing tracked', () => {
    expect(activityPercent(240, 60)).toBe(80)
    expect(activityPercent(100, 50, 50)).toBe(50)
    expect(activityPercent(0, 0)).toBeNull()
  })
})
