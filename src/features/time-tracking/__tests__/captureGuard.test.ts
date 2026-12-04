import { beforeEach, describe, expect, it } from 'vitest'
import {
  CAPTURE_RESUME_GRACE_MS,
  clearResumeDeadline,
  getResumeDeadline,
  needsCaptureResume,
} from '../captureGuard'
import type { TimeLog } from '@/types'

const log = { id: 'log-1', status: 'working' } as TimeLog

describe('needsCaptureResume', () => {
  it('is true for a working session with no screen capture running', () => {
    expect(needsCaptureResume(log, false)).toBe(true)
  })

  it('is false while capturing, on lunch, or with no session', () => {
    expect(needsCaptureResume(log, true)).toBe(false)
    expect(needsCaptureResume({ ...log, status: 'lunch' }, false)).toBe(false)
    expect(needsCaptureResume(null, false)).toBe(false)
  })
})

describe('getResumeDeadline', () => {
  beforeEach(() => sessionStorage.clear())

  it('starts the grace period the first time it is asked for a session', () => {
    expect(getResumeDeadline('log-1', 1_000)).toBe(1_000 + CAPTURE_RESUME_GRACE_MS)
  })

  it('keeps the original deadline across page reloads so refreshing cannot reset it', () => {
    const first = getResumeDeadline('log-1', 1_000)
    expect(getResumeDeadline('log-1', 120_000)).toBe(first)
  })

  it('starts a fresh grace period once cleared (capture resumed)', () => {
    getResumeDeadline('log-1', 1_000)
    clearResumeDeadline('log-1')
    expect(getResumeDeadline('log-1', 500_000)).toBe(500_000 + CAPTURE_RESUME_GRACE_MS)
  })
})
