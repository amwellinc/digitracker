import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import type { User } from '@/types'
import { CURRENCIES, fmtAmount, parseBaseAmount, PAYMENT_MODES, type BaseAmount, type PayrollRun } from './payrollShared'
import { fetchRunBaseAmounts } from './payrollBaseAmounts'
import { PayrollRunForm } from './PayrollRunForm'
import { PayslipView } from './PayslipView'

interface Props {
  isManager: boolean
  users: User[]
}

export function GeneratePayrollPanel({ isManager, users }: Props) {
  const { user } = useAuth()
  // Base (accounting) currency amounts are Admin-only: never Managers or Staff.
  const isAdmin = user?.role === 'Admin' || user?.role === 'Super-Admin'
  const [runs, setRuns] = useState<PayrollRun[]>([])
  const [baseByRun, setBaseByRun] = useState<Record<string, BaseAmount>>({})
  const [baseCurrency, setBaseCurrency] = useState('SGD')
  const [baseAmount, setBaseAmount] = useState('')
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [filterUser, setFilterUser] = useState('all')
  const [showForm, setShowForm] = useState(false)
  const [editingRun, setEditingRun] = useState<PayrollRun | null>(null)
  const [payslipRun, setPayslipRun] = useState<PayrollRun | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [payingRun, setPayingRun] = useState<PayrollRun | null>(null)
  const [paymentMode, setPaymentMode] = useState(PAYMENT_MODES[0])
  const [paymentReference, setPaymentReference] = useState('')
  const [savingPayment, setSavingPayment] = useState(false)
  const [sendingPayslipId, setSendingPayslipId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  const fetchRuns = useCallback(async () => {
    if (!user) return
    setLoading(true)
    const q = supabase
      .from('payroll_runs')
      .select('*, user:users!payroll_runs_user_id_fkey(name,email), paid_by_user:users!payroll_runs_paid_by_fkey(name)')
      .order('payment_date', { ascending: false })

    if (!isManager) q.eq('user_id', user.id)

    try {
      const { data, error } = await q
      if (error) {
        setActionError(`Could not load payroll records: ${error.message}`)
        setRuns([])
      } else {
        const rows = (data as PayrollRun[]) ?? []
        setRuns(rows)
        if (isAdmin) {
          try {
            setBaseByRun(await fetchRunBaseAmounts(rows.map(r => r.id)))
          } catch (baseError) {
            setActionError(baseError instanceof Error ? baseError.message : 'Could not load base currency amounts.')
          }
        }
      }
    } catch (error) {
      setActionError(`Could not load payroll records: ${error instanceof Error ? error.message : 'Unexpected error'}`)
      setRuns([])
    } finally {
      setLoading(false)
    }
  }, [user, isManager, isAdmin])

  useEffect(() => { void fetchRuns() }, [fetchRuns])

  // Defense-in-depth: never render a run for a user outside the already
  // correctly-scoped `users` list, even if the server ever returns more
  // than it should. Super-Admin is unrestricted by design.
  const allowedUserIds = new Set<string>(users.map(u => u.id))
  if (user) allowedUserIds.add(user.id)
  const scopedRuns = user?.role === 'Super-Admin'
    ? runs
    : runs.filter(r => allowedUserIds.has(r.user_id))

  const visible = filterUser === 'all' ? scopedRuns : scopedRuns.filter(r => r.user_id === filterUser)

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this payroll record? This cannot be undone.')) return
    setDeletingId(id)
    setActionError(null)
    const { error } = await supabase.from('payroll_runs').delete().eq('id', id)
    setDeletingId(null)
    if (error) { setActionError(`Could not delete payroll record: ${error.message}`); return }
    void fetchRuns()
  }

  async function sendPayslip(run: PayrollRun) {
    setSendingPayslipId(run.id)
    setActionError(null)
    setActionNotice(null)
    try {
      const { data, error } = await supabase.functions.invoke('send-payslip-email', {
        body: { run_id: run.id, resend: Boolean(run.payslip_sent_at) },
      })
      if (error || !data?.sent) {
        setActionError(`Payment is recorded, but the payslip email was not confirmed. You can retry from this row.${error?.message ? ` ${error.message}` : ''}`)
        return
      }
      const sentAt = data.sent_at ?? run.payslip_sent_at
      setRuns(prev => prev.map(item => item.id === run.id ? { ...item, payslip_sent_at: sentAt } : item))
      setActionNotice(data.already_sent
        ? 'This payslip had already been emailed.'
        : `Payslip emailed to ${run.user?.email ?? 'the employee'}.`)
    } catch (error) {
      setActionError(`Payment is recorded, but payslip email failed: ${error instanceof Error ? error.message : 'Unexpected error'}`)
    } finally {
      setSendingPayslipId(null)
    }
  }

  async function confirmPayment() {
    if (!user || !payingRun) return
    const base = isAdmin ? parseBaseAmount(baseCurrency, baseAmount) : { ok: true as const, value: null }
    if (!base.ok) { setPaymentError(base.error); return }
    setPaymentError(null)
    setSavingPayment(true)
    setActionError(null)
    setActionNotice(null)
    try {
      const { data, error } = await supabase.rpc('mark_payroll_run_paid', {
        p_run_id: payingRun.id,
        p_payment_mode: paymentMode,
        p_payment_reference: paymentReference.trim() || null,
        ...(base.value ? { p_base_currency: base.value.base_currency, p_base_amount: base.value.base_amount } : {}),
      })
      if (error) {
        setActionError(`Could not record payment: ${error.message}`)
        return
      }
      const paidAt = data && typeof data === 'object' && 'paid_at' in data && typeof data.paid_at === 'string'
        ? data.paid_at
        : new Date().toISOString()
      const paidRun = {
        ...payingRun,
        payment_status: 'paid' as const,
        paid_at: paidAt,
        paid_by: user.id,
        payment_mode: paymentMode,
        payment_reference: paymentReference.trim() || null,
      }
      setRuns(prev => prev.map(item => item.id === paidRun.id ? paidRun : item))
      if (base.value) {
        const recorded = base.value
        setBaseByRun(prev => ({ ...prev, [paidRun.id]: recorded }))
      }
      setPayingRun(null)
      setPaymentReference('')
      setSavingPayment(false)
      await sendPayslip(paidRun)
    } catch (error) {
      setActionError(`Could not record payment: ${error instanceof Error ? error.message : 'Unexpected error'}`)
    } finally {
      setSavingPayment(false)
    }
  }

  function openNew() { setEditingRun(null); setShowForm(true) }
  function openEdit(run: PayrollRun) { setEditingRun(run); setShowForm(true) }
  function openPayment(run: PayrollRun) {
    setPaymentMode(PAYMENT_MODES[0])
    setPaymentReference('')
    setBaseCurrency('SGD')
    setBaseAmount('')
    setPaymentError(null)
    setPayingRun(run)
  }

  if (!user) return null

  return (
    <div>
      {actionError && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm font-medium bg-red-50 border border-red-200 text-red-700">
          {actionError}
        </div>
      )}
      {actionNotice && (
        <div role="status" className="mb-4 px-4 py-3 rounded-lg text-sm font-medium bg-green-50 border border-green-200 text-green-700">
          {actionNotice}
        </div>
      )}

      <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
        {isManager && users.length > 0 ? (
          <select value={filterUser} onChange={e => setFilterUser(e.target.value)}
            className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-violet-400">
            <option value="all">All employees</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        ) : <div />}

        {isManager && (
          <button onClick={openNew}
            className="bg-violet-600 hover:bg-violet-700 text-white rounded-lg px-4 py-2 text-sm font-semibold transition-colors">
            + Generate Payroll
          </button>
        )}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-gray-400">Loading…</div>
        ) : visible.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-400">No payroll generated yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Date</th>
                  {isManager && <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Employee</th>}
                  <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Gross</th>
                  <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Net Pay</th>
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Base Amount</th>}
                  {isManager && <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 whitespace-nowrap">Payment</th>}
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {visible.map(r => (
                  <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap font-mono text-xs">
                      {new Date(r.payment_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    {isManager && (
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-gray-800 font-medium text-xs">{r.user?.name ?? '—'}</p>
                        <p className="text-gray-400 text-xs">{r.user?.email}</p>
                      </td>
                    )}
                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono text-gray-600">
                      {fmtAmount(r.gross_salary, r.currency)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-semibold text-gray-900">
                      {fmtAmount(r.net_pay, r.currency)}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono text-xs text-amber-800">
                        {baseByRun[r.id] ? fmtAmount(baseByRun[r.id].base_amount, baseByRun[r.id].base_currency) : <span className="text-gray-300">—</span>}
                      </td>
                    )}
                    {isManager && (
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                          r.payment_status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                        }`}>
                          {r.payment_status === 'paid' ? 'Paid' : 'Unpaid'}
                        </span>
                        {r.payment_status === 'paid' && (
                          <p className="mt-1 text-[10px] text-gray-400">
                            {r.payslip_sent_at ? 'Payslip emailed' : 'Payslip email pending'}
                          </p>
                        )}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-3">
                        <button onClick={() => setPayslipRun(r)} className="text-xs text-violet-600 hover:text-violet-800 font-medium">
                          Payslip
                        </button>
                        {isManager && (
                          <>
                            {r.payment_status === 'paid' ? (
                              <button onClick={() => void sendPayslip(r)} disabled={sendingPayslipId === r.id}
                                className="text-xs text-violet-600 hover:text-violet-800 disabled:opacity-40">
                                {sendingPayslipId === r.id ? 'Sending…' : r.payslip_sent_at ? 'Resend Email' : 'Send Payslip'}
                              </button>
                            ) : (
                              <>
                                <button onClick={() => openPayment(r)} className="text-xs font-medium text-green-700 hover:text-green-900">
                                  Mark Paid
                                </button>
                                <button onClick={() => openEdit(r)} className="text-xs text-gray-400 hover:text-violet-600">
                                  Edit
                                </button>
                                <button
                                  onClick={() => void handleDelete(r.id)}
                                  disabled={deletingId === r.id}
                                  className="text-xs text-red-400 hover:text-red-600 disabled:opacity-40"
                                >
                                  {deletingId === r.id ? '…' : 'Delete'}
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <PayrollRunForm
          users={users}
          run={editingRun}
          defaultUserId={filterUser !== 'all' ? filterUser : undefined}
          onClose={() => setShowForm(false)}
          onSaved={fetchRuns}
        />
      )}

      {payingRun && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !savingPayment && setPayingRun(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={event => event.stopPropagation()}>
            <h2 className="text-lg font-semibold text-gray-900">Confirm payment</h2>
            <p className="mt-1 text-sm text-gray-500">
              Record the completed payment of <strong>{fmtAmount(payingRun.net_pay, payingRun.currency)}</strong> to {payingRun.user?.name ?? 'this employee'}.
            </p>
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              Only confirm after you have paid outside DIGITRACKER. This records the payment and emails the payslip; it does not transfer funds.
            </p>
            <div className="mt-4 space-y-3">
              <label className="block text-xs font-medium text-gray-600">
                Payment method
                <select value={paymentMode} onChange={event => setPaymentMode(event.target.value)} className="input mt-1 text-sm">
                  {PAYMENT_MODES.map(mode => <option key={mode} value={mode}>{mode}</option>)}
                </select>
              </label>
              <label className="block text-xs font-medium text-gray-600">
                Payment reference (optional)
                <input value={paymentReference} onChange={event => setPaymentReference(event.target.value)}
                  maxLength={120} className="input mt-1 text-sm" placeholder="Transaction or cheque reference" />
              </label>
              {isAdmin && (
                <fieldset className="rounded-lg border border-dashed border-gray-200 bg-gray-50/60 p-3">
                  <legend className="px-1 text-xs font-semibold text-gray-700">
                    Base currency <span className="font-normal text-gray-400">(optional · Admin only, not shown to staff)</span>
                  </legend>
                  <p className="mb-2 text-xs text-gray-500">What this payment cost in the currency your business accounts in.</p>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-medium text-gray-600">
                      Base Currency
                      <select value={baseCurrency} onChange={event => setBaseCurrency(event.target.value)} className="input mt-1 text-sm">
                        {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-gray-600">
                      Base Amount
                      <input type="number" step="0.01" min="0.01" value={baseAmount}
                        onChange={event => setBaseAmount(event.target.value)}
                        placeholder="0.00" className="input mt-1 text-sm font-mono" />
                    </label>
                  </div>
                </fieldset>
              )}
              {paymentError && <p role="alert" className="text-xs text-red-600">{paymentError}</p>}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setPayingRun(null)} disabled={savingPayment}
                className="btn-ghost text-sm">Cancel</button>
              <button type="button" onClick={() => void confirmPayment()} disabled={savingPayment}
                className="btn-primary text-sm">
                {savingPayment ? 'Saving…' : 'Confirm Paid & Email Payslip'}
              </button>
            </div>
          </div>
        </div>
      )}

      {payslipRun && <PayslipView run={payslipRun} onClose={() => setPayslipRun(null)} />}
    </div>
  )
}
