// Builds the per-person rows for the Activity page from raw query results.
import { activityPercent } from '@/lib/activityLedger'

export interface IntervalRow { user_id: string; bucket_start: string; active_seconds: number; idle_seconds: number; locked_seconds: number }
export interface IdleRow { id: string; user_id: string; started_at: string; ended_at: string; minutes: number; decision: 'pending' | 'worked' | 'break'; note: string | null }
export interface InsightRow { user_id: string; captured_at: string; app_name: string | null; site: string | null; category: 'productive' | 'neutral' | 'unproductive'; summary: string | null }
export interface LogRow { user_id: string; total_minutes: number | null; clock_in: string; clock_out: string | null; status: string }

export interface UsageItem { label: string; count: number; category: InsightRow['category'] }

export interface PersonActivity {
  userId: string
  workedMinutes: number
  activeMinutes: number
  idleMinutes: number
  activityPct: number | null
  idle: { pending: number; workedMinutes: number; breakMinutes: number; periods: IdleRow[] }
  productivePct: number | null
  topUsage: UsageItem[]
  intervals: IntervalRow[]
  insights: InsightRow[]
}

function minutesOf(log: LogRow, now: number): number {
  if (log.total_minutes != null && log.status === 'clocked_out') return log.total_minutes
  const end = log.clock_out ? new Date(log.clock_out).getTime() : now
  return Math.max(0, Math.round((end - new Date(log.clock_in).getTime()) / 60_000))
}

export function usageLabel(i: InsightRow): string | null {
  return i.site ?? i.app_name
}

export function summarizeActivity(
  userIds: string[],
  logs: LogRow[],
  intervals: IntervalRow[],
  idle: IdleRow[],
  insights: InsightRow[],
  now = Date.now(),
): PersonActivity[] {
  return userIds.map(userId => {
    const mine = intervals.filter(i => i.user_id === userId)
    const active = mine.reduce((s, i) => s + i.active_seconds, 0)
    const idleSecs = mine.reduce((s, i) => s + i.idle_seconds + i.locked_seconds, 0)
    const periods = idle.filter(p => p.user_id === userId)
    const shots = insights.filter(i => i.user_id === userId)

    const usage = new Map<string, UsageItem>()
    for (const s of shots) {
      const label = usageLabel(s)
      if (!label) continue
      const item = usage.get(label) ?? { label, count: 0, category: s.category }
      item.count += 1
      usage.set(label, item)
    }
    const productive = shots.filter(s => s.category === 'productive').length
    const classified = shots.filter(s => s.category !== 'neutral').length

    return {
      userId,
      workedMinutes: logs.filter(l => l.user_id === userId).reduce((s, l) => s + minutesOf(l, now), 0),
      activeMinutes: Math.round(active / 60),
      idleMinutes: Math.round(idleSecs / 60),
      activityPct: activityPercent(active, idleSecs),
      idle: {
        pending: periods.filter(p => p.decision === 'pending').length,
        workedMinutes: periods.filter(p => p.decision === 'worked').reduce((s, p) => s + p.minutes, 0),
        breakMinutes: periods.filter(p => p.decision === 'break').reduce((s, p) => s + p.minutes, 0),
        periods,
      },
      productivePct: classified > 0 ? Math.round((100 * productive) / classified) : null,
      topUsage: [...usage.values()].sort((a, b) => b.count - a.count).slice(0, 5),
      intervals: mine.sort((a, b) => a.bucket_start.localeCompare(b.bucket_start)),
      insights: shots,
    }
  })
}

/** Colour band for an activity %: matches industry convention. */
export function activityBand(pct: number | null): 'none' | 'low' | 'medium' | 'high' {
  if (pct === null) return 'none'
  if (pct < 40) return 'low'
  if (pct < 70) return 'medium'
  return 'high'
}
