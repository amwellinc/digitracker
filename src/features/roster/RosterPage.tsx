import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { useSubAccountTimezone } from '@/hooks/useSubAccountTimezone'
import { todayInTz } from '@/lib/timezone'
import {
  addDays, findConflicts, hoursByPerson, weekDates, weekStart, zonedParts, zonedToUtcIso,
  type LeaveRange, type Shift,
} from './rosterUtils'
import { ShiftEditor, type RosterPerson } from './ShiftEditor'
import { ShiftActionDialog } from './ShiftActionDialog'
import { ShiftRequestsPanel, type ShiftRequest } from './ShiftRequestsPanel'
import { UpgradeNotice } from '@/components/UpgradeNotice'
import { useWorkspacePlan } from '@/lib/planFeatures'

interface Person extends RosterPerson { manager_id: string | null }
type EditorState = { shift: Shift | null; date: string; userId: string | null } | null

const OPEN_ROW = '__open__'

function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function RosterPage() {
  const { user } = useAuth()
  const timezone = useSubAccountTimezone()
  const { has, loading: planLoading } = useWorkspacePlan()
  const rosterOn = has('roster')
  const isLead = user?.role === 'Admin' || user?.role === 'Manager'
  // On plans without rostering the published roster stays readable, but
  // nobody can plan shifts or send requests.
  const isManager = isLead && rosterOn
  const [week, setWeek] = useState(() => weekStart(todayInTz(timezone)))
  const [people, setPeople] = useState<Person[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [leaves, setLeaves] = useState<LeaveRange[]>([])
  const [requests, setRequests] = useState<ShiftRequest[]>([])
  const [editor, setEditor] = useState<EditorState>(null)
  const [action, setAction] = useState<Shift | null>(null)
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null)

  const days = useMemo(() => weekDates(week), [week])
  const fromIso = useMemo(() => zonedToUtcIso(week, '00:00', timezone), [week, timezone])
  const toIso = useMemo(() => zonedToUtcIso(addDays(week, 7), '00:00', timezone), [week, timezone])

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    const [usersRes, shiftsRes, leaveRes, reqRes] = await Promise.all([
      supabase.from('users').select('id, name, manager_id').eq('sub_account', user.sub_account).eq('status', 'active').order('name'),
      supabase.from('shifts').select('id, user_id, start_at, end_at, break_minutes, title, location, notes, status')
        .eq('sub_account', user.sub_account).gte('start_at', fromIso).lt('start_at', toIso).order('start_at'),
      supabase.from('leave_requests').select('user_id, start_date, end_date').eq('status', 'approved')
        .lte('start_date', days[6]).gte('end_date', days[0]),
      supabase.from('shift_requests')
        .select('id, shift_id, requester_id, type, target_user_id, note, status, created_at, shift:shifts(start_at, end_at, title)')
        .eq('status', 'pending').order('created_at'),
    ])
    const firstError = usersRes.error ?? shiftsRes.error ?? leaveRes.error ?? reqRes.error
    if (firstError) setBanner({ ok: false, text: firstError.message })
    setPeople((usersRes.data ?? []) as Person[])
    setShifts((shiftsRes.data ?? []) as Shift[])
    setLeaves((leaveRes.data ?? []) as LeaveRange[])
    setRequests((reqRes.data ?? []) as unknown as ShiftRequest[])
    setLoading(false)
  }, [user, fromIso, toIso, days])

  useEffect(() => { void load() }, [load])

  const editable = useMemo(() => people.filter(p =>
    user?.role === 'Admin' || p.id === user?.id || p.manager_id === user?.id), [people, user])
  const names = useMemo(() => new Map(people.map(p => [p.id, p.name])), [people])
  const conflicts = useMemo(() => findConflicts(shifts, leaves, timezone), [shifts, leaves, timezone])
  const hours = useMemo(() => hoursByPerson(shifts), [shifts])
  const drafts = shifts.filter(s => s.status === 'draft').length
  const rows = [OPEN_ROW, ...people.map(p => p.id)]

  const cellShifts = (rowId: string, date: string) => shifts.filter(s =>
    (rowId === OPEN_ROW ? s.user_id === null : s.user_id === rowId) && zonedParts(s.start_at, timezone).date === date)
  const onLeave = (rowId: string, date: string) =>
    leaves.some(l => l.user_id === rowId && date >= l.start_date && date <= l.end_date)
  const canEdit = (rowId: string) => isManager && (rowId === OPEN_ROW || editable.some(p => p.id === rowId))

  async function runRpc(name: string, args: Record<string, unknown>, ok: (n: number) => string) {
    setBanner(null)
    const { data, error } = await supabase.rpc(name, args)
    if (error) setBanner({ ok: false, text: error.message })
    else { setBanner({ ok: true, text: ok(Number(data ?? 0)) }); void load() }
  }

  function openShift(s: Shift) {
    if (canEdit(s.user_id ?? OPEN_ROW)) setEditor({ shift: s, date: zonedParts(s.start_at, timezone).date, userId: s.user_id })
    else if (rosterOn && s.status === 'published' && (s.user_id === null || s.user_id === user?.id) && s.start_at > new Date().toISOString()) setAction(s)
  }

  if (!user) return null

  return (
    <main className="max-w-7xl mx-auto space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-slate-900">Roster</h1>
          <p className="text-sm text-slate-500">
            {isManager ? 'Plan shifts, publish the week, and handle pick-up, drop and swap requests.'
                       : 'Your shifts and open shifts you can pick up. Click a shift to change it.'}
          </p>
        </div>
        <nav aria-label="Week" className="flex items-center gap-2">
          <button type="button" onClick={() => setWeek(addDays(week, -7))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50" aria-label="Previous week">←</button>
          <span className="min-w-[11rem] text-center text-sm font-semibold text-slate-700">{dayLabel(days[0])} – {dayLabel(days[6])}</span>
          <button type="button" onClick={() => setWeek(addDays(week, 7))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50" aria-label="Next week">→</button>
          <button type="button" onClick={() => setWeek(weekStart(todayInTz(timezone)))} className="rounded-lg px-3 py-2 text-sm text-violet-700 hover:bg-violet-50">This week</button>
        </nav>
      </header>

      {isLead && !rosterOn && !planLoading && (
        <UpgradeNotice feature="roster" compact
          description="Plan shifts by the week, publish them to your team, and let staff pick up, drop or swap shifts." />
      )}

      {isManager && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditor({ shift: null, date: days[0], userId: null })}
            className="rounded-lg bg-brand-gradient px-4 py-2 text-sm font-semibold text-white hover:opacity-95">+ Add shift</button>
          <button type="button" onClick={() => void runRpc('copy_week_shifts',
              { p_from_week: zonedToUtcIso(addDays(week, -7), '00:00', timezone), p_to_week: fromIso },
              n => n ? `Copied ${n} shift${n === 1 ? '' : 's'} from last week as drafts.` : 'Nothing new to copy from last week.')}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Copy last week</button>
          <button type="button" disabled={drafts === 0}
            onClick={() => void runRpc('publish_shifts', { p_from: fromIso, p_to: toIso },
              n => `Published ${n} shift${n === 1 ? '' : 's'}. Staff have been notified.`)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">
            Publish week{drafts ? ` (${drafts} draft${drafts === 1 ? '' : 's'})` : ''}
          </button>
        </div>
      )}

      {banner && <div role="status" className={`rounded-xl px-4 py-3 text-sm ${banner.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>{banner.text}</div>}

      <ShiftRequestsPanel requests={requests} names={names} timezone={timezone} canDecide={isManager}
        currentUserId={user.id} onChanged={() => void load()} />

      <section aria-label="Weekly roster" className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        {loading ? <p className="p-6 text-sm text-slate-500">Loading…</p> : (
          <table className="w-full min-w-[56rem] table-fixed text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="w-44 px-3 py-2 text-left font-semibold">Person</th>
                {days.map(d => <th key={d} className="px-2 py-2 text-left font-semibold">{dayLabel(d)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(rowId => (
                <tr key={rowId} className={rowId === user.id ? 'bg-violet-50/40' : undefined}>
                  <th scope="row" className="px-3 py-2 text-left align-top font-semibold text-slate-800">
                    {rowId === OPEN_ROW ? <span className="text-violet-700">Open shifts</span> : names.get(rowId)}
                    {rowId !== OPEN_ROW && hours.get(rowId) ? <span className="block text-[11px] font-normal text-slate-500">{hours.get(rowId)} h this week</span> : null}
                  </th>
                  {days.map(d => (
                    <td key={d} className="px-1.5 py-1.5 align-top">
                      <div className="flex min-h-[3rem] flex-col gap-1">
                        {onLeave(rowId, d) && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">On leave</span>}
                        {cellShifts(rowId, d).map(s => {
                          const st = zonedParts(s.start_at, timezone).time
                          const en = zonedParts(s.end_at, timezone).time
                          const warn = conflicts.get(s.id)
                          return (
                            <button key={s.id} type="button" onClick={() => openShift(s)} title={warn?.join(' · ')}
                              className={`rounded-md border px-1.5 py-1 text-left leading-tight transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                                s.status === 'draft' ? 'border-dashed border-slate-400 bg-white text-slate-600 hover:bg-slate-50'
                                  : rowId === OPEN_ROW ? 'border-violet-300 bg-violet-100 text-violet-900 hover:bg-violet-200'
                                  : 'border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100'} ${warn ? 'ring-1 ring-rose-400' : ''}`}>
                              <span className="block font-semibold">{st}–{en}</span>
                              {s.title && <span className="block truncate">{s.title}</span>}
                              {s.status === 'draft' && <span className="block text-[10px] uppercase tracking-wide">Draft</span>}
                              {warn && <span className="block text-[10px] font-semibold text-rose-600">⚠ {warn[0]}</span>}
                            </button>
                          )
                        })}
                        {canEdit(rowId) && (
                          <button type="button" onClick={() => setEditor({ shift: null, date: d, userId: rowId === OPEN_ROW ? null : rowId })}
                            className="rounded-md py-1 text-[11px] text-slate-400 hover:bg-slate-50 hover:text-violet-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                            aria-label={`Add shift for ${rowId === OPEN_ROW ? 'open shifts' : names.get(rowId)} on ${dayLabel(d)}`}>
                            +
                          </button>
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {editor && (
        <ShiftEditor subAccount={user.sub_account} timezone={timezone} people={editable} shift={editor.shift}
          defaults={{ date: editor.date, userId: editor.userId }}
          onClose={() => setEditor(null)} onSaved={() => { setEditor(null); void load() }} />
      )}
      {action && (
        <ShiftActionDialog shift={action} timezone={timezone} currentUserId={user.id} coworkers={people}
          onClose={() => setAction(null)}
          onDone={() => { setAction(null); setBanner({ ok: true, text: 'Request sent to your manager.' }); void load() }} />
      )}
    </main>
  )
}
