import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { readFunctionError } from '@/lib/functionError'
import { MAX_SELF_SERVE_USERS, clampUsers } from '@/lib/seatPricing'
import { resetWorkspacePlanCache } from '@/lib/planFeatures'

interface Props {
  currentSeats: number
  includedUsers: number
  extraPerUserLabel: string
  onChanged: (seats: number) => void
}

/** Paid plans: change how many users the workspace pays for (prorated). */
export function ChangeUsersPanel({ currentSeats, includedUsers, extraPerUserLabel, onChanged }: Props) {
  const [users, setUsers] = useState(currentSeats)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function save() {
    setBusy(true)
    setMessage(null)
    const { data, error } = await supabase.functions.invoke('update-seats', { body: { users } })
    setBusy(false)
    if (error) { setMessage({ ok: false, text: await readFunctionError(error) }); return }
    const seats = Number((data as { seats?: number } | null)?.seats ?? users)
    resetWorkspacePlanCache()
    setMessage({ ok: true, text: `Updated — your workspace now has ${seats} users. Stripe adjusts your next invoice for the change.` })
    onChanged(seats)
  }

  return (
    <section aria-labelledby="change-users" className="mb-6 rounded-2xl border border-gray-200 bg-white p-5">
      <h3 id="change-users" className="text-base font-bold text-gray-900">Users on your plan</h3>
      <p className="mt-1 text-sm text-gray-500">
        Your plan includes {includedUsers} users. Each extra user is {extraPerUserLabel}. You currently pay for {currentSeats}.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          Users
          <input type="number" min={1} max={MAX_SELF_SERVE_USERS} value={users}
            onChange={e => setUsers(clampUsers(Number(e.target.value)))}
            className="w-24 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        </label>
        <button type="button" disabled={busy || users === currentSeats} onClick={() => void save()}
          className="rounded-lg bg-brand-gradient px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-40">
          {busy ? 'Updating…' : 'Update users'}
        </button>
      </div>
      {message && (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>
      )}
    </section>
  )
}
