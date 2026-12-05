import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { useSubAccountTimezone } from '@/hooks/useSubAccountTimezone'
import { todayInTz } from '@/lib/timezone'
import { ActivityTimeline } from './ActivityTimeline'
import { ActivitySettingsPanel } from './ActivitySettingsPanel'
import { UpgradeNotice } from '@/components/UpgradeNotice'
import { useWorkspacePlan } from '@/lib/planFeatures'
import {
  activityBand, summarizeActivity,
  type IdleRow, type InsightRow, type IntervalRow, type LogRow, type PersonActivity,
} from './activitySummary'

interface Person { id: string; name: string; role: string; manager_id: string | null }

const BAND_STYLE: Record<ReturnType<typeof activityBand>, string> = {
  none: 'bg-slate-100 text-slate-500',
  low: 'bg-rose-100 text-rose-700',
  medium: 'bg-amber-100 text-amber-800',
  high: 'bg-emerald-100 text-emerald-700',
}
const CATEGORY_STYLE = {
  productive: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  neutral: 'bg-slate-50 text-slate-600 border-slate-200',
  unproductive: 'bg-rose-50 text-rose-700 border-rose-200',
} as const

function hm(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

function fmtTime(iso: string, timezone: string): string {
  return new Date(iso).toLocaleTimeString('en-SG', { hour: '2-digit', minute: '2-digit', timeZone: timezone })
}

export function ActivityPage() {
  const { user } = useAuth()
  const timezone = useSubAccountTimezone()
  const [date, setDate] = useState(() => todayInTz(timezone))
  const [people, setPeople] = useState<Person[]>([])
  const [rows, setRows] = useState<PersonActivity[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError(null)
    try {
      const { data: users, error: usersErr } = await supabase
        .from('users').select('id, name, role, manager_id')
        .eq('sub_account', user.sub_account).eq('status', 'active').order('name')
      if (usersErr) throw usersErr
      const { data: logs, error: logsErr } = await supabase
        .from('time_logs').select('id, user_id, total_minutes, clock_in, clock_out, status').eq('date', date)
      if (logsErr) throw logsErr
      const logIds = (logs ?? []).map(l => l.id as string)

      const [intervalRes, idleRes, insightRes] = logIds.length === 0
        ? [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }]
        : await Promise.all([
            supabase.from('activity_intervals')
              .select('user_id, bucket_start, active_seconds, idle_seconds, locked_seconds').in('time_log_id', logIds),
            supabase.from('idle_periods')
              .select('id, user_id, started_at, ended_at, minutes, decision, note').in('time_log_id', logIds)
              .order('started_at'),
            supabase.from('screenshot_insights')
              .select('user_id, captured_at, app_name, site, category, summary, screenshots!inner(date)')
              .eq('screenshots.date', date),
          ])
      const queryErr = intervalRes.error ?? idleRes.error ?? insightRes.error
      if (queryErr) throw queryErr

      // RLS already limits Managers to their downline; only list people they
      // manage or who have visible data for the day.
      const visibleIds = new Set((logs ?? []).map(l => l.user_id as string))
      const scoped = ((users ?? []) as Person[]).filter(p =>
        user.role === 'Admin' || p.manager_id === user.id || visibleIds.has(p.id))
      setPeople(scoped)
      setRows(summarizeActivity(
        scoped.map(p => p.id),
        (logs ?? []) as LogRow[],
        (intervalRes.data ?? []) as IntervalRow[],
        (idleRes.data ?? []) as IdleRow[],
        (insightRes.data ?? []) as unknown as InsightRow[],
      ))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load activity.')
    } finally {
      setLoading(false)
    }
  }, [user, date])

  useEffect(() => { void load() }, [load])

  const byId = useMemo(() => new Map(people.map(p => [p.id, p])), [people])
  const tracked = rows.filter(r => r.workedMinutes > 0)
  const { has, loading: planLoading } = useWorkspacePlan()

  if (!planLoading && !has('activity')) {
    return (
      <main className="max-w-3xl mx-auto">
        <UpgradeNotice feature="activity" description="See each person’s active vs. idle time, a 5-minute timeline and their answers about time away from the keyboard." />
      </main>
    )
  }

  return (
    <main className="max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-slate-900">Activity</h1>
          <p className="text-sm text-slate-500">Active vs. idle time, idle answers, and the apps &amp; websites your team used.</p>
        </div>
        <label className="text-sm text-slate-600">
          <span className="mr-2 font-semibold">Day</span>
          <input type="date" value={date} max={todayInTz(timezone)} onChange={e => setDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        </label>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      <section aria-label="Team activity" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : tracked.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">Nobody clocked in on this day.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Person</th>
                <th className="px-4 py-3">Worked</th>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3 hidden md:table-cell">Idle answers</th>
                <th className="px-4 py-3 hidden lg:table-cell">Top apps &amp; sites</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tracked.map(r => (
                <PersonRow key={r.userId} row={r} name={byId.get(r.userId)?.name ?? 'Unknown'}
                  expanded={open === r.userId} onToggle={() => setOpen(open === r.userId ? null : r.userId)}
                  timezone={timezone} />
              ))}
            </tbody>
          </table>
        )}
      </section>

      {user?.role === 'Admin' && <ActivitySettingsPanel subAccount={user.sub_account} />}
    </main>
  )
}

interface RowProps { row: PersonActivity; name: string; expanded: boolean; onToggle: () => void; timezone: string }

function PersonRow({ row, name, expanded, onToggle, timezone }: RowProps) {
  const band = activityBand(row.activityPct)
  return (
    <>
      <tr className="hover:bg-slate-50">
        <td className="px-4 py-3">
          <button type="button" onClick={onToggle} aria-expanded={expanded}
            className="font-semibold text-slate-800 hover:text-violet-700 focus:outline-none focus-visible:underline">
            {expanded ? '▾' : '▸'} {name}
          </button>
        </td>
        <td className="px-4 py-3 text-slate-700">{hm(row.workedMinutes)}</td>
        <td className="px-4 py-3">
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${BAND_STYLE[band]}`}>
            {row.activityPct === null ? 'Not tracked' : `${row.activityPct}%`}
          </span>
          {row.idleMinutes > 0 && <span className="ml-2 text-xs text-slate-500">{hm(row.idleMinutes)} idle</span>}
        </td>
        <td className="px-4 py-3 hidden md:table-cell text-xs text-slate-600">
          {row.idle.periods.length === 0 ? '—' : (
            <>
              {row.idle.workedMinutes > 0 && <span className="mr-2">✓ {hm(row.idle.workedMinutes)} work</span>}
              {row.idle.breakMinutes > 0 && <span className="mr-2">☕ {hm(row.idle.breakMinutes)} break</span>}
              {row.idle.pending > 0 && <span className="text-amber-700">{row.idle.pending} unanswered</span>}
            </>
          )}
        </td>
        <td className="px-4 py-3 hidden lg:table-cell">
          <div className="flex flex-wrap gap-1">
            {row.topUsage.slice(0, 3).map(u => (
              <span key={u.label} className={`rounded border px-1.5 py-0.5 text-[11px] ${CATEGORY_STYLE[u.category]}`}>{u.label}</span>
            ))}
            {row.topUsage.length === 0 && <span className="text-xs text-slate-400">—</span>}
          </div>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={5} className="bg-slate-50/60 px-4 py-4">
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Activity timeline</h3>
                <ActivityTimeline intervals={row.intervals} timezone={timezone} />
              </div>
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Apps &amp; websites {row.productivePct !== null && <span className="normal-case font-semibold text-emerald-700">· {row.productivePct}% productive</span>}
                </h3>
                {row.topUsage.length === 0 ? (
                  <p className="text-sm text-slate-500">No AI insights for this day (an Admin can turn them on below).</p>
                ) : (
                  <ul className="space-y-1">
                    {row.topUsage.map(u => (
                      <li key={u.label} className="flex items-center justify-between text-sm">
                        <span className={`rounded border px-1.5 py-0.5 text-xs ${CATEGORY_STYLE[u.category]}`}>{u.label}</span>
                        <span className="text-xs text-slate-500">{u.count} screenshot{u.count === 1 ? '' : 's'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="lg:col-span-2">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Idle periods</h3>
                {row.idle.periods.length === 0 ? (
                  <p className="text-sm text-slate-500">No idle periods over the workspace limit.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
                    {row.idle.periods.map(p => (
                      <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span>{fmtTime(p.started_at, timezone)}–{fmtTime(p.ended_at, timezone)} · {p.minutes} min</span>
                        <span className={p.decision === 'worked' ? 'text-emerald-700' : p.decision === 'break' ? 'text-slate-600' : 'text-amber-700'}>
                          {p.decision === 'worked' ? `Work${p.note ? ` — ${p.note}` : ''}` : p.decision === 'break' ? 'Break' : 'Not answered yet'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
