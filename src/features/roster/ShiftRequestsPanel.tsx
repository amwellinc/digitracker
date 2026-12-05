import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { zonedParts } from './rosterUtils'

export interface ShiftRequest {
  id: string
  shift_id: string
  requester_id: string
  type: 'claim' | 'drop' | 'swap'
  target_user_id: string | null
  note: string | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  created_at: string
  shift: { start_at: string; end_at: string; title: string | null } | null
}

interface Props {
  requests: ShiftRequest[]
  names: Map<string, string>
  timezone: string
  canDecide: boolean
  currentUserId: string
  onChanged: () => void
}

const TYPE_LABEL = { claim: 'Pick up open shift', drop: 'Drop shift', swap: 'Swap shift' } as const

export function ShiftRequestsPanel({ requests, names, timezone, canDecide, currentUserId, onChanged }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pending = requests.filter(r => r.status === 'pending')
  if (pending.length === 0) return null

  async function act(id: string, run: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(id)
    setError(null)
    const { error: rpcError } = await run()
    setBusy(null)
    if (rpcError) setError(rpcError.message)
    else onChanged()
  }

  return (
    <section aria-labelledby="shift-requests" className="rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
      <h2 id="shift-requests" className="text-sm font-bold text-slate-900">
        Shift requests <span className="ml-1 rounded-full bg-violet-600 px-2 py-0.5 text-xs text-white">{pending.length}</span>
      </h2>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      <ul className="mt-3 space-y-2">
        {pending.map(r => {
          const when = r.shift ? `${zonedParts(r.shift.start_at, timezone).date} ${zonedParts(r.shift.start_at, timezone).time}–${zonedParts(r.shift.end_at, timezone).time}` : ''
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
              <span className="flex-1 min-w-[14rem]">
                <strong>{names.get(r.requester_id) ?? 'Someone'}</strong> · {TYPE_LABEL[r.type]}
                {r.type === 'swap' && r.target_user_id && <> to <strong>{names.get(r.target_user_id) ?? 'a coworker'}</strong></>}
                <span className="block text-xs text-slate-500">{when}{r.shift?.title ? ` · ${r.shift.title}` : ''}{r.note ? ` · “${r.note}”` : ''}</span>
              </span>
              {canDecide ? (
                <span className="flex gap-2">
                  <button type="button" disabled={busy === r.id}
                    onClick={() => void act(r.id, () => supabase.rpc('decide_shift_request', { p_request_id: r.id, p_approve: true }))}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                    Approve
                  </button>
                  <button type="button" disabled={busy === r.id}
                    onClick={() => void act(r.id, () => supabase.rpc('decide_shift_request', { p_request_id: r.id, p_approve: false }))}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    Reject
                  </button>
                </span>
              ) : r.requester_id === currentUserId ? (
                <button type="button" disabled={busy === r.id}
                  onClick={() => void act(r.id, () => supabase.rpc('cancel_shift_request', { p_request_id: r.id }))}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  Withdraw
                </button>
              ) : <span className="text-xs text-slate-500">Waiting for approval</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
