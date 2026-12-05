import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { zonedParts, type Shift } from './rosterUtils'
import type { RosterPerson } from './ShiftEditor'

interface Props {
  shift: Shift
  timezone: string
  currentUserId: string
  coworkers: RosterPerson[]
  onClose: () => void
  onDone: () => void
}

const inputCls = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500'

/** Staff: pick up an open shift, or ask to drop / swap their own. */
export function ShiftActionDialog({ shift, timezone, currentUserId, coworkers, onClose, onDone }: Props) {
  const isOpenShift = shift.user_id === null
  const [type, setType] = useState<'claim' | 'drop' | 'swap'>(isOpenShift ? 'claim' : 'swap')
  const [target, setTarget] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const start = zonedParts(shift.start_at, timezone)
  const end = zonedParts(shift.end_at, timezone)

  async function submit() {
    setBusy(true)
    setError(null)
    const { error: rpcError } = await supabase.rpc('request_shift_change', {
      p_shift_id: shift.id,
      p_type: type,
      p_target_user_id: type === 'swap' ? target || null : null,
      p_note: note.trim() || null,
    })
    setBusy(false)
    if (rpcError) { setError(rpcError.message); return }
    onDone()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" role="dialog" aria-modal="true" aria-labelledby="shift-action-title">
      <form className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onSubmit={e => { e.preventDefault(); void submit() }}>
        <h2 id="shift-action-title" className="text-lg font-bold text-slate-900">
          {isOpenShift ? 'Pick up this shift?' : 'Change your shift'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {start.date} · {start.time}–{end.time}{shift.title ? ` · ${shift.title}` : ''}{shift.location ? ` · ${shift.location}` : ''}
        </p>

        {!isOpenShift && (
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold text-slate-700">I want to</legend>
            <div className="mt-2 flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="t" checked={type === 'swap'} onChange={() => setType('swap')} /> Swap with a coworker</label>
              <label className="flex items-center gap-2"><input type="radio" name="t" checked={type === 'drop'} onChange={() => setType('drop')} /> Drop it (make it open)</label>
            </div>
          </fieldset>
        )}

        {type === 'swap' && (
          <label className="mt-3 block text-sm font-semibold text-slate-700">Coworker
            <select required value={target} onChange={e => setTarget(e.target.value)} className={inputCls}>
              <option value="">Choose…</option>
              {coworkers.filter(c => c.id !== currentUserId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}

        <label className="mt-3 block text-sm font-semibold text-slate-700">Note for your manager (optional)
          <input value={note} maxLength={300} onChange={e => setNote(e.target.value)} className={inputCls} />
        </label>

        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <p className="mt-3 text-xs text-slate-500">Your manager approves this before the roster changes.</p>

        <div className="mt-4 flex gap-2">
          <button type="submit" disabled={busy}
            className="rounded-lg bg-brand-gradient px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50">
            {busy ? 'Sending…' : 'Send request'}
          </button>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
