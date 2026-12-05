// Pure roster helpers: workspace-timezone conversion, week maths, hours and
// conflict detection. No React, no Supabase — unit-tested.

export interface Shift {
  id: string
  user_id: string | null
  start_at: string
  end_at: string
  break_minutes: number
  title: string | null
  location: string | null
  notes: string | null
  status: 'draft' | 'published'
}

export interface LeaveRange { user_id: string; start_date: string; end_date: string }

function partsIn(date: Date, timezone: string): Record<string, number> {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const out: Record<string, number> = {}
  for (const p of fmt.formatToParts(date)) if (p.type !== 'literal') out[p.type] = Number(p.value)
  return out
}

function offsetMs(date: Date, timezone: string): number {
  const p = partsIn(date, timezone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(date.getTime() / 1000) * 1000
}

/** "2026-12-08" + "09:00" in the workspace timezone -> UTC ISO string. */
export function zonedToUtcIso(date: string, time: string, timezone: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  let utc = guess - offsetMs(new Date(guess), timezone)
  utc = guess - offsetMs(new Date(utc), timezone) // settle DST edges
  return new Date(utc).toISOString()
}

/** UTC ISO -> { date: 'YYYY-MM-DD', time: 'HH:mm' } in the workspace timezone. */
export function zonedParts(iso: string, timezone: string): { date: string; time: string } {
  const p = partsIn(new Date(iso), timezone)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` }
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = Sunday
  return addDays(date, -((dow + 6) % 7))
}

export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

/** Start/end ISO for a shift entered as date + times; an end at or before the start runs past midnight. */
export function shiftRange(date: string, startTime: string, endTime: string, timezone: string): { start_at: string; end_at: string } {
  const endDate = endTime <= startTime ? addDays(date, 1) : date
  return { start_at: zonedToUtcIso(date, startTime, timezone), end_at: zonedToUtcIso(endDate, endTime, timezone) }
}

/** Paid hours: duration minus unpaid break, never negative. */
export function shiftHours(shift: Pick<Shift, 'start_at' | 'end_at' | 'break_minutes'>): number {
  const minutes = (new Date(shift.end_at).getTime() - new Date(shift.start_at).getTime()) / 60_000 - shift.break_minutes
  return Math.max(0, Math.round((minutes / 60) * 100) / 100)
}

/** Overlapping shifts for the same person, and shifts on approved leave days. */
export function findConflicts(shifts: Shift[], leaves: LeaveRange[], timezone: string): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const add = (id: string, msg: string) => out.set(id, [...(out.get(id) ?? []), msg])

  const assigned = shifts.filter(s => s.user_id)
  for (let i = 0; i < assigned.length; i++) {
    for (let j = i + 1; j < assigned.length; j++) {
      const a = assigned[i]
      const b = assigned[j]
      if (a.user_id !== b.user_id) continue
      if (a.start_at < b.end_at && b.start_at < a.end_at) {
        add(a.id, 'Overlaps another shift')
        add(b.id, 'Overlaps another shift')
      }
    }
  }
  for (const s of assigned) {
    const day = zonedParts(s.start_at, timezone).date
    if (leaves.some(l => l.user_id === s.user_id && day >= l.start_date && day <= l.end_date)) {
      add(s.id, 'On approved leave')
    }
  }
  return out
}

/** Total paid hours per person for the visible week. */
export function hoursByPerson(shifts: Shift[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const s of shifts) {
    if (!s.user_id) continue
    totals.set(s.user_id, Math.round(((totals.get(s.user_id) ?? 0) + shiftHours(s)) * 100) / 100)
  }
  return totals
}
