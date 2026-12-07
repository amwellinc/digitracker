import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import type { User } from '@/types'
import { todayInTz } from '@/lib/timezone'
import { useSubAccountTimezone } from '@/hooks/useSubAccountTimezone'
import { CURRENCIES, fmtAmount, parseBaseAmount, PAYMENT_MODES } from './payrollShared'
import type { BaseAmount } from './payrollShared'
import { PayrollSettingsPanel } from './PayrollSettingsPanel'
import { GeneratePayrollPanel } from './GeneratePayrollPanel'
import { PayrollReportExport } from './PayrollReportExport'

type SubTab = 'history' | 'settings' | 'generate'

interface PayrollEntry {
  id: string
  user_id: string
  payment_date: string
  description: string
  amount: number
  currency: string
  payment_mode: string
  payroll_run_id: string | null
  created_at: string
  created_by: string | null
  user?: { name: string; email: string }
  creator?: { name: string }
}

interface EntryForm {
  user_id: string
  payment_date: string
  description: string
  amount: string
  currency: string
  payment_mode: string
  base_currency: string
  base_amount: string
}

const emptyForm = (userId: string, timezone: string): EntryForm => ({
  user_id: userId,
  payment_date: todayInTz(timezone),
  description: '',
  amount: '',
  currency: 'SGD',
  payment_mode: 'Bank Transfer',
  base_currency: 'SGD',
  base_amount: '',
})

export function PayrollTab() {
  const { user } = useAuth()
  const timezone = useSubAccountTimezone()
  const isManager = user?.role === 'Admin' || user?.role === 'Manager' || user?.role === 'Super-Admin'
  // Base (accounting) currency amounts are Admin-only: never Staff, never Managers.
  const isAdmin = user?.role === 'Admin' || user?.role === 'Super-Admin'

  const [entries, setEntries]   = useState<PayrollEntry[]>([])
  const [baseAmounts, setBaseAmounts] = useState<Record<string, BaseAmount>>({})
  const [users, setUsers]       = useState<User[]>([])
  const [loading, setLoading]   = useState(true)
  const [saving, setSaving]     = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [form, setForm]         = useState<EntryForm>(emptyForm(user?.id ?? '', timezone))
  const [msg, setMsg]           = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [filterUser, setFilterUser] = useState<string>('all')
  const [subTab, setSubTab] = useState<SubTab>('history')

  const fetchEntries = useCallback(async () => {
    if (!user) {
      setLoading(false)
      return
    }
    setLoading(true)
    const q = supabase
      .from('payroll_entries')
      .select('*, user:users!payroll_entries_user_id_fkey(name,email), creator:users!payroll_entries_created_by_fkey(name)')
      .order('payment_date', { ascending: false })

    if (!isManager) q.eq('user_id', user.id)

    try {
      const { data, error } = await q
      if (error) {
        setEntries([])
        setMsg({ type: 'error', text: `Could not load payment history: ${error.message}` })
      } else {
        const rows = (data as PayrollEntry[]) ?? []
        setEntries(rows)
        if (isAdmin) await fetchBaseAmounts(rows.map(r => r.id))
      }
    } catch (error) {
      setEntries([])
      setMsg({
        type: 'error',
        text: `Could not load payment history: ${error instanceof Error ? error.message : 'Unexpected error'}`,
      })
    } finally {
      setLoading(false)
    }
  }, [user, isManager, isAdmin])

  async function fetchBaseAmounts(entryIds: string[]) {
    if (entryIds.length === 0) { setBaseAmounts({}); return }
    const { data, error } = await supabase
      .from('payroll_entry_base_amounts')
      .select('entry_id, base_currency, base_amount')
      .in('entry_id', entryIds)
    if (error) {
      setMsg({ type: 'error', text: `Could not load base currency amounts: ${error.message}` })
      return
    }
    const rows = (data as (BaseAmount & { entry_id: string })[]) ?? []
    setBaseAmounts(Object.fromEntries(rows.map(r => [r.entry_id, { base_currency: r.base_currency, base_amount: Number(r.base_amount) }])))
  }

  useEffect(() => {
    if (isManager && user) {
      const scoped = user.role === 'Manager'
        ? supabase.rpc('get_manager_downline')
        : supabase.from('users').select('id, name, email, role, status').eq('sub_account', user.sub_account).order('name')
      void scoped.then(({ data }) => setUsers(((data as User[]) ?? []).filter(u => u.status === 'active')))
    }
  }, [isManager, user])

  useEffect(() => {
    if (subTab === 'history') void fetchEntries()
  }, [fetchEntries, subTab])

  function patch(key: keyof EntryForm, val: string) {
    setForm(f => ({ ...f, [key]: val }))
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const amt = parseFloat(form.amount)
    if (isNaN(amt) || amt <= 0) {
      setMsg({ type: 'error', text: 'Enter a valid amount.' }); return
    }
    const base = isAdmin ? parseBaseAmount(form.base_currency, form.base_amount) : { ok: true as const, value: null }
    if (!base.ok) { setMsg({ type: 'error', text: base.error }); return }
    setSaving(true); setMsg(null)
    const { data: inserted, error } = await supabase.from('payroll_entries').insert({
      user_id: form.user_id,
      payment_date: form.payment_date,
      description: form.description.trim(),
      amount: amt,
      currency: form.currency,
      payment_mode: form.payment_mode,
      created_by: user.id,
    }).select('id').single()
    if (error || !inserted) {
      setSaving(false)
      setMsg({ type: 'error', text: error?.message ?? 'Could not add payroll entry.' }); return
    }
    if (base.value) {
      const { error: baseErr } = await supabase.from('payroll_entry_base_amounts').insert({
        entry_id: inserted.id,
        ...base.value,
        created_by: user.id,
      })
      if (baseErr) {
        setSaving(false)
        setMsg({ type: 'error', text: `Payroll entry added, but the base currency amount was not saved: ${baseErr.message}` })
        void fetchEntries()
        return
      }
    }
    setSaving(false)
    setForm(emptyForm(user.id, timezone))
    setMsg({ type: 'success', text: 'Payroll entry added.' })
    void fetchEntries()
    setTimeout(() => setMsg(null), 3000)
  }

  async function handleDelete(id: string) {
    setDeleting(id)
    const { error } = await supabase.from('payroll_entries').delete().eq('id', id)
    setDeleting(null)
    if (error) { setMsg({ type: 'error', text: `Could not delete payroll entry: ${error.message}` }); return }
    void fetchEntries()
  }

  // Defense-in-depth: never render an entry for a user outside the already
  // correctly-scoped `users` list (same sub-account / downline), even if the
  // server ever returns more than it should. Super-Admin is unrestricted by
  // design. See: cross-tenant payroll data leak, 2026-08-05.
  const allowedUserIds = new Set<string>(users.map(u => u.id))
  if (user) allowedUserIds.add(user.id)
  const scopedEntries = user?.role === 'Super-Admin'
    ? entries
    : entries.filter(e => allowedUserIds.has(e.user_id))

  const visible = filterUser === 'all'
    ? scopedEntries
    : scopedEntries.filter(e => e.user_id === filterUser)

  const totalByCurrency = visible.reduce<Record<string, number>>((acc, e) => {
    acc[e.currency] = (acc[e.currency] ?? 0) + Number(e.amount)
    return acc
  }, {})

  const baseTotals = isAdmin
    ? visible.reduce<Record<string, number>>((acc, e) => {
        const b = baseAmounts[e.id]
        if (b) acc[b.base_currency] = (acc[b.base_currency] ?? 0) + b.base_amount
        return acc
      }, {})
    : {}

  return (
    <div className="max-w-3xl">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
        <h2 className="text-base font-semibold text-gray-900">Payroll</h2>
        <p className="text-sm text-gray-500 mt-0.5">
          {isManager ? 'Manage salary structure and generate payroll for your team.' : 'Your payroll and payslips.'}
        </p>
        </div>
        {isManager && <PayrollReportExport />}
      </div>

      <div className="border-b border-gray-200 mb-5">
        <nav className="-mb-px flex gap-1 sm:gap-4 overflow-x-auto scrollbar-hide pb-px">
          {([
            ['history', 'Payment History'],
            ['settings', 'Payroll Settings'],
            ['generate', 'Generate Payroll'],
          ] as [SubTab, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setSubTab(key)}
              className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                subTab === key
                  ? 'border-violet-600 text-violet-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {subTab === 'settings' && <PayrollSettingsPanel isManager={isManager} users={users} />}
      {subTab === 'generate' && <GeneratePayrollPanel isManager={isManager} users={users} />}

      {subTab === 'history' && (
      <>
      {msg && (
        <div className={`mb-4 px-4 py-3 rounded-lg text-sm font-medium ${
          msg.type === 'success' ? 'bg-green-50 border border-green-200 text-green-700' : 'bg-red-50 border border-red-200 text-red-700'
        }`}>
          {msg.text}
        </div>
      )}

      {/* Add Entry Form — managers only */}
      {isManager && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 mb-6">
          <h3 className="text-sm font-semibold text-gray-800 mb-4">Add Payroll Entry</h3>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Employee</label>
                <select value={form.user_id} onChange={e => patch('user_id', e.target.value)}
                  required className="input text-sm">
                  <option value="">Select employee…</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Payment Date</label>
                <input type="date" value={form.payment_date} onChange={e => patch('payment_date', e.target.value)}
                  required className="input text-sm" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Description</label>
              <input value={form.description} onChange={e => patch('description', e.target.value)}
                required placeholder="e.g. July 2026 Salary, Performance Bonus…" className="input text-sm" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Currency</label>
                <select value={form.currency} onChange={e => patch('currency', e.target.value)}
                  className="input text-sm">
                  {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Amount</label>
                <input type="number" step="0.01" min="0.01" value={form.amount}
                  onChange={e => patch('amount', e.target.value)}
                  required placeholder="0.00" className="input text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Payment Mode</label>
                <select value={form.payment_mode} onChange={e => patch('payment_mode', e.target.value)}
                  className="input text-sm">
                  {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            </div>

            {isAdmin && (
              <fieldset className="rounded-lg border border-dashed border-gray-200 bg-gray-50/60 p-4">
                <legend className="px-1 text-xs font-semibold text-gray-700">
                  Base currency <span className="font-normal text-gray-400">(optional · Admin only, not shown to staff)</span>
                </legend>
                <p className="text-xs text-gray-500 mb-3">
                  What this payment cost in the currency your business accounts in, e.g. INR 38,000 paid = SGD 523.90.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="base-currency" className="block text-xs font-medium text-gray-600 mb-1">Base Currency</label>
                    <select id="base-currency" value={form.base_currency} onChange={e => patch('base_currency', e.target.value)}
                      className="input text-sm">
                      {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="base-amount" className="block text-xs font-medium text-gray-600 mb-1">Base Amount</label>
                    <input id="base-amount" type="number" step="0.01" min="0.01" value={form.base_amount}
                      onChange={e => patch('base_amount', e.target.value)}
                      placeholder="0.00" className="input text-sm font-mono" />
                  </div>
                </div>
              </fieldset>
            )}

            <button type="submit" disabled={saving}
              className="bg-violet-600 hover:bg-violet-700 text-white rounded-lg px-5 py-2 text-sm font-semibold disabled:opacity-50 transition-colors">
              {saving ? 'Adding…' : '+ Add Entry'}
            </button>
          </form>
        </div>
      )}

      {/* Transactions List */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-800">
            Payment History {!loading && `(${visible.length})`}
          </h3>
          <div className="flex items-center gap-3">
            {/* Totals */}
            {Object.entries(totalByCurrency).map(([cur, tot]) => (
              <span key={cur} className="text-xs font-mono bg-violet-50 text-violet-700 px-2 py-0.5 rounded">
                {fmtAmount(tot, cur)}
              </span>
            ))}
            {Object.entries(baseTotals).map(([cur, tot]) => (
              <span key={`base-${cur}`} title="Total in base currency (Admin only)"
                className="text-xs font-mono bg-amber-50 text-amber-800 px-2 py-0.5 rounded">
                Base {fmtAmount(tot, cur)}
              </span>
            ))}
            {isManager && users.length > 0 && (
              <select value={filterUser} onChange={e => setFilterUser(e.target.value)}
                className="text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-violet-400">
                <option value="all">All employees</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-gray-400">Loading…</div>
        ) : visible.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-400">No payroll entries yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Date</th>
                  {isManager && <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Employee</th>}
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Description</th>
                  <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Amount</th>
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Base Amount</th>}
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Mode</th>
                  {isManager && <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Added by</th>}
                  {isManager && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {visible.map(e => (
                  <tr key={e.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap font-mono text-xs">
                      {new Date(e.payment_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    {isManager && (
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-gray-800 font-medium text-xs">{e.user?.name ?? '—'}</p>
                        <p className="text-gray-400 text-xs">{e.user?.email}</p>
                      </td>
                    )}
                    <td className="px-4 py-3 text-gray-700">{e.description}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-semibold text-gray-900">
                      {fmtAmount(e.amount, e.currency)}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono text-xs text-amber-800">
                        {baseAmounts[e.id] ? fmtAmount(baseAmounts[e.id].base_amount, baseAmounts[e.id].base_currency) : <span className="text-gray-300">—</span>}
                      </td>
                    )}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-block text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                        {e.payment_mode}
                      </span>
                    </td>
                    {isManager && (
                      <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
                        {e.creator?.name ?? '—'}
                      </td>
                    )}
                    {isManager && (
                      <td className="px-4 py-3 text-right">
                        {!e.payroll_run_id && (
                          <button
                            onClick={() => void handleDelete(e.id)}
                            disabled={deleting === e.id}
                            className="text-xs text-red-400 hover:text-red-600 disabled:opacity-40"
                          >
                            {deleting === e.id ? '…' : 'Delete'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
      )}
    </div>
  )
}
