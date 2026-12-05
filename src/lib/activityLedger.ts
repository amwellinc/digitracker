// Splits a working session's time into 5-minute buckets of active / idle /
// locked seconds, and reports long idle stretches. Pure (no browser APIs)
// so it can be unit-tested; useActivityTracker feeds it Idle Detection API
// state changes and ships the buckets to record_activity().

export type ActivityState = 'active' | 'idle' | 'locked'

export const BUCKET_MS = 5 * 60 * 1000

export interface BucketTotals {
  bucketStart: number
  active: number
  idle: number
  locked: number
}

export interface IdleStretch {
  startedAt: number
  endedAt: number
}

function bucketOf(ms: number): number {
  return Math.floor(ms / BUCKET_MS) * BUCKET_MS
}

export class ActivityLedger {
  private state: ActivityState
  private since: number
  private idleSince: number | null
  private readonly buckets = new Map<number, BucketTotals>()

  constructor(startAt: number, initial: ActivityState = 'active') {
    this.state = initial
    this.since = startAt
    this.idleSince = initial === 'active' ? null : startAt
  }

  get currentState(): ActivityState {
    return this.state
  }

  /** When the person went idle, if they are idle now. */
  get idleStartedAt(): number | null {
    return this.idleSince
  }

  /**
   * Records a state change at `at`. `idleBeganAt` lets the caller backdate
   * the start of an idle stretch (the browser only reports idle after its
   * threshold has already passed). Returns the idle stretch that just ended,
   * if the person came back from idle/locked.
   */
  setState(next: ActivityState, at: number, idleBeganAt?: number): IdleStretch | null {
    this.accumulate(at)
    let ended: IdleStretch | null = null
    if (next === 'active' && this.idleSince !== null) {
      ended = { startedAt: this.idleSince, endedAt: at }
      this.idleSince = null
    } else if (next !== 'active' && this.idleSince === null) {
      this.idleSince = Math.min(idleBeganAt ?? at, at)
    }
    this.state = next
    return ended
  }

  /**
   * Accounts time up to `at` and returns every bucket touched so far
   * (cumulative per bucket, safe to re-send). Buckets that ended before the
   * current one are dropped after being returned once.
   */
  flush(at: number): BucketTotals[] {
    this.accumulate(at)
    const current = bucketOf(at)
    const out = [...this.buckets.values()].map(b => ({ ...b }))
    for (const key of [...this.buckets.keys()]) {
      if (key < current) this.buckets.delete(key)
    }
    return out.sort((a, b) => a.bucketStart - b.bucketStart)
  }

  private accumulate(at: number): void {
    let cursor = this.since
    while (cursor < at) {
      const bucketStart = bucketOf(cursor)
      const bucketEnd = bucketStart + BUCKET_MS
      const sliceEnd = Math.min(at, bucketEnd)
      const seconds = (sliceEnd - cursor) / 1000
      const totals = this.buckets.get(bucketStart) ?? { bucketStart, active: 0, idle: 0, locked: 0 }
      totals[this.state] = Math.min(300, totals[this.state] + seconds)
      this.buckets.set(bucketStart, totals)
      cursor = sliceEnd
    }
    this.since = Math.max(this.since, at)
  }
}

/** Activity % for display: active / (active + idle + locked), or null. */
export function activityPercent(active: number, idle: number, locked = 0): number | null {
  const total = active + idle + locked
  return total > 0 ? Math.round((100 * active) / total) : null
}
