import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { shiftRange, zonedParts, type Shift } from './rosterUtils'

export interface RosterPerson { id: string; name: string }

interface Props {
  subAccount: string
  timezone: string
  people: RosterPerson[]
  /** Existing shift to edit, or defaults for a new one. */
  shift: Shift | null
  defaults: { date: string; userId: string | null }
  onClose: () => void
  onSaved: () => void
}

const inputCls = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500'

export function ShiftEditor({ subAccount, timezone, people, shift, defaults, onClose, onSaved }: Props) {
  const start = shift ? zonedParts(shift.start_at, timezone) : null
  const end = shift ? zonedParts(shift.end_at, timezone) : null
  const [userId, setUserId] = useState<string>(shift ? shift.user_id ?? '' : defaults.userId ?? '')
  const [date, setDate] = useState(start?.date ?? defaults.date)
  const [startTime, setStartTime] = useState(start?.time ?? '09:00')
  const [endTime, setEndTime] = useState(end?.time ?? '18:00')
  const [breakMinutes, setBreakMinutes] = useState(shift?.break_minutes ?? 60)
  const [title, setTitle] = useState(shift?.title ?? '')
  const [location, setLocation] = useState(shift?.location ?? '')
  const [notes, setNotes] = useState(shift?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setBusy(true)
    setError(null)
    const range = shiftRange(date, startTime, endTime, timezone)
    const row = {
      sub_account: subAccount,
      user_id: userId || null,
      ...range,
      break_minutes: breakMinutes,
      title: title.trim() || null,
      location: location.trim() || null,
      notes: notes.trim() || null,
    }
    const { error: saveError } = shift
      ? await supabase.from('shifts').update({ ...row, updated_at: new Date().toISOString() }).eq('id', shift.id)
      : await supabase.from('shifts').insert({ ...row, status: 'draft' })
    setBusy(false)
    if (saveError) { setError(saveError.message); return }
    onSaved()
  }

  async function remove() {
    if (!shift) return
    setBusy(true)
    const { error: delError } = await supabase.from('shifts').delete().eq('id', shift.id)
    setBusy(false)
    if (delError) { setError(delError.message); return }
    onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" role="dialog" aria-modal="true" aria-labelledby="shift-editor-title">
      <form className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onSubmit={e => { e.preventDefault(); void save() }}>
        <h2 id="shift-editor-title" className="text-lg font-bold text-slate-900">{shift ? 'Edit shift' : 'Add shift'}</h2>
        {shift?.status === 'published' && (
          <p className="mt-1 text-xs text-amber-700">This shift is published — the person will see your changes straight away.</p>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Person
            <select value={userId} onChange={e => setUserId(e.target.value)} className={inputCls}>
              <option value="">Open shift (anyone can pick it up)</option>
              {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">Date
            <input type="date" required value={date} onChange={e => setDate(e.target.value)} className={inputCls} />
          </label>
          <label className="text-sm font-semibold text-slate-700">Unpaid break (min)
            <input type="number" min={0} max={240} value={breakMinutes} onChange={e => setBreakMinutes(Number(e.target.value))} className={inputCls} />
          </label>
          <label className="text-sm font-semibold text-slate-700">Start
            <input type="time" required value={startTime} onChange={e => setStartTime(e.target.value)} className={inputCls} />
          </label>
          <label className="text-sm font-semibold text-slate-700">End
            <input type="time" required value={endTime} onChange={e => setEndTime(e.target.value)} className={inputCls} />
            {endTime <= startTime && <span className="mt-1 block text-xs font-normal text-slate-500">Ends the next day</span>}
          </label>
          <label className="text-sm font-semibold text-slate-700">Role / title
            <input value={title} maxLength={80} onChange={e => setTitle(e.target.value)} placeholder="e.g. Front desk" className={inputCls} />
          </label>
          <label className="text-sm font-semibold text-slate-700">Location
            <input value={location} maxLength={120} onChange={e => setLocation(e.target.value)} placeholder="e.g. Remote, Orchard store" className={inputCls} />
          </label>
          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Notes
            <textarea value={notes} maxLength={500} rows={2} onChange={e => setNotes(e.target.value)} className={inputCls} />
          </label>
        </div>

        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button type="submit" disabled={busy}
            className="rounded-lg bg-brand-gradient px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50">
            {busy ? 'Saving…' : shift ? 'Save changes' : 'Add as draft'}
          </button>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          {shift && (
            <button type="button" onClick={() => void remove()} disabled={busy}
              className="ml-auto rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
              Delete shift
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
