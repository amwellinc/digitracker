import { describe, expect, it } from 'vitest'
import { activityBand, summarizeActivity, type IdleRow, type InsightRow, type IntervalRow, type LogRow } from '../activitySummary'

const logs: LogRow[] = [
  { user_id: 'a', total_minutes: 240, clock_in: '2026-12-08T01:00:00Z', clock_out: '2026-12-08T05:00:00Z', status: 'clocked_out' },
  { user_id: 'a', total_minutes: null, clock_in: '2026-12-08T06:00:00Z', clock_out: null, status: 'working' },
]
const intervals: IntervalRow[] = [
  { user_id: 'a', bucket_start: '2026-12-08T01:05:00Z', active_seconds: 300, idle_seconds: 0, locked_seconds: 0 },
  { user_id: 'a', bucket_start: '2026-12-08T01:00:00Z', active_seconds: 120, idle_seconds: 120, locked_seconds: 60 },
  { user_id: 'b', bucket_start: '2026-12-08T01:00:00Z', active_seconds: 0, idle_seconds: 300, locked_seconds: 0 },
]
const idle: IdleRow[] = [
  { id: '1', user_id: 'a', started_at: 'x', ended_at: 'y', minutes: 12, decision: 'worked', note: 'call' },
  { id: '2', user_id: 'a', started_at: 'x', ended_at: 'y', minutes: 20, decision: 'break', note: null },
  { id: '3', user_id: 'a', started_at: 'x', ended_at: 'y', minutes: 7, decision: 'pending', note: null },
]
const insights: InsightRow[] = [
  { user_id: 'a', captured_at: 't', app_name: 'Chrome', site: 'docs.google.com', category: 'productive', summary: null },
  { user_id: 'a', captured_at: 't', app_name: 'Chrome', site: 'docs.google.com', category: 'productive', summary: null },
  { user_id: 'a', captured_at: 't', app_name: 'Chrome', site: 'youtube.com', category: 'unproductive', summary: null },
  { user_id: 'a', captured_at: 't', app_name: 'Slack', site: null, category: 'neutral', summary: null },
]

describe('summarizeActivity', () => {
  const now = new Date('2026-12-08T07:00:00Z').getTime()
  const [a, b] = summarizeActivity(['a', 'b'], logs, intervals, idle, insights, now)

  it('adds finished and live session minutes', () => {
    expect(a.workedMinutes).toBe(240 + 60)
  })

  it('computes activity % from active vs idle + locked seconds', () => {
    expect(a.activeMinutes).toBe(7)
    expect(a.idleMinutes).toBe(3)
    expect(a.activityPct).toBe(70)
    expect(b.activityPct).toBe(0)
  })

  it('sorts the timeline by time', () => {
    expect(a.intervals.map(i => i.bucket_start)).toEqual(['2026-12-08T01:00:00Z', '2026-12-08T01:05:00Z'])
  })

  it('splits idle periods by the employee answer', () => {
    expect(a.idle).toMatchObject({ pending: 1, workedMinutes: 12, breakMinutes: 20 })
  })

  it('ranks top apps/sites and ignores neutral for productive %', () => {
    expect(a.topUsage[0]).toEqual({ label: 'docs.google.com', count: 2, category: 'productive' })
    expect(a.productivePct).toBe(67)
    expect(b.productivePct).toBeNull()
  })
})

describe('activityBand', () => {
  it('maps percentages to colour bands', () => {
    expect(activityBand(null)).toBe('none')
    expect(activityBand(25)).toBe('low')
    expect(activityBand(55)).toBe('medium')
    expect(activityBand(85)).toBe('high')
  })
})
