import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// An open "working" session already exists in the database for today.
const openLog = {
  id: 'log-1', user_id: 'u1', date: '2026-12-05', clock_in: new Date().toISOString(),
  clock_out: null, status: 'working', total_minutes: 0, lunch_minutes: 0,
  last_seen_at: new Date().toISOString(), last_activity_at: new Date().toISOString(),
  lunch_started_at: null,
}

// Chainable query builder: every filter returns itself; terminal calls resolve.
function query(result: { data: unknown; error: null }) {
  const list = { data: [result.data], error: null }
  const qb: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'order', 'update', 'insert']) qb[m] = vi.fn(() => qb)
  qb.maybeSingle = vi.fn(() => Promise.resolve(result))
  qb.single = vi.fn(() => Promise.resolve(result))
  // Awaiting the builder directly (no .single()) is a list query.
  qb.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(list).then(res, rej)
  return qb
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => query({ data: openLog, error: null })),
    auth: {
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      refreshSession: vi.fn(),
    },
  },
}))
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('@/hooks/useSubAccountTimezone', () => ({ useSubAccountTimezone: () => 'Asia/Singapore' }))
vi.mock('@/lib/timezone', async () => {
  const actual = await vi.importActual<typeof import('@/lib/timezone')>('@/lib/timezone')
  return { ...actual, todayInTz: () => '2026-12-05' }
})

const startCapture = vi.fn()
vi.mock('@/hooks/useScreenCapture', () => ({
  useScreenCapture: () => ({ isCapturing: false, error: null, start: startCapture, stop: vi.fn() }),
}))

import { ClockProvider, useClockContext } from '../ClockContext'

let ctx: ReturnType<typeof useClockContext>
function Probe() {
  ctx = useClockContext()
  return <div>status:{ctx.activeLog?.status ?? 'none'} resume:{String(ctx.captureResumeRequired)}</div>
}

describe('ClockProvider — screen capture cannot be skipped', () => {
  beforeEach(() => {
    sessionStorage.clear()
    startCapture.mockReset()
  })

  it('flags a restored working session that has no screen capture running', async () => {
    render(<ClockProvider><Probe /></ClockProvider>)
    await waitFor(() => expect(screen.getByText(/status:working/)).toBeInTheDocument())
    expect(screen.getByText(/resume:true/)).toBeInTheDocument()
    await waitFor(() => expect(ctx.captureResumeDeadline).toBeGreaterThan(Date.now()))
  })

  it('asks for screen sharing before re-joining an open session via Clock In', async () => {
    startCapture.mockResolvedValue(false) // employee cancels the share dialog
    render(<ClockProvider><Probe /></ClockProvider>)
    await waitFor(() => expect(screen.getByText(/status:working/)).toBeInTheDocument())

    await act(async () => { await ctx.handleClockIn() })
    expect(startCapture).toHaveBeenCalledOnce()
  })
})
