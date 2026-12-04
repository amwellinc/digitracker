import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { downloadCsv } from '@/lib/reportData'
import { fmtAmount, toPayrollCsv, type PayrollCsvCell } from './payrollShared'

interface PayrollRunRecord {
  id: string
  payment_date: string
  currency: string
  gross_salary: number
  gross_salary_desc: string
  overtime_amount: number
  overtime_desc: string
  incentive_amount: number
  incentive_desc: string
  commission_amount: number
  commission_desc: string
  cpf_amount: number
  cpf_desc: string
  insurance_amount: number
  insurance_desc: string
  other_deduction_amount: number
  other_deduction_desc: string
  net_pay: number
  payment_status: 'unpaid' | 'paid'
  paid_at: string | null
  payment_mode: string | null
  payment_reference: string | null
  payslip_sent_at: string | null
  user?: { name: string; email: string }
  creator?: { name: string }
  paid_by_user?: { name: string }
}

interface PaymentEntryRecord {
  id: string
  payment_date: string
  description: string
  amount: number
  currency: string
  payment_mode: string
  user?: { name: string; email: string }
  creator?: { name: string }
}

interface PayrollReportRow {
  type: 'Payroll' | 'Payment entry'
  date: string
  employee: string
  email: string
  description: string
  gross: number | null
  overtime: number | null
  incentive: number | null
  commission: number | null
  cpf: number | null
  insurance: number | null
  otherDeduction: number | null
  netPay: number | null
  paymentAmount: number
  currency: string
  status: string
  mode: string
  reference: string
  paidAt: string
  payslipSentAt: string
  enteredBy: string
}

const REPORT_HEADERS = [
  'Record Type', 'Payment Date', 'Employee', 'Employee Email', 'Description',
  'Gross Salary', 'Overtime', 'Incentive', 'Commission', 'CPF', 'Insurance',
  'Other Deduction', 'Net Pay', 'Payment Amount', 'Currency', 'Status',
  'Payment Mode', 'Payment Reference', 'Paid At', 'Payslip Emailed At', 'Entered By',
]

function dateLabel(value: string | null): string {
  return value
    ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', ...(value.includes('T') ? { timeStyle: 'short' as const } : {}) })
    : ''
}

function amountCells(row: PayrollReportRow): PayrollCsvCell[] {
  return [
    row.type, row.date, row.employee, row.email, row.description,
    row.gross, row.overtime, row.incentive, row.commission, row.cpf,
    row.insurance, row.otherDeduction, row.netPay, row.paymentAmount,
    row.currency, row.status, row.mode, row.reference, row.paidAt,
    row.payslipSentAt, row.enteredBy,
  ]
}

function mapReportRows(runs: PayrollRunRecord[], entries: PaymentEntryRecord[]): PayrollReportRow[] {
  const payrollRows = runs.map(run => ({
    type: 'Payroll' as const,
    date: run.payment_date,
    employee: run.user?.name ?? '',
    email: run.user?.email ?? '',
    description: [
      run.gross_salary_desc,
      run.overtime_desc && `Overtime: ${run.overtime_desc}`,
      run.incentive_desc && `Incentive: ${run.incentive_desc}`,
      run.commission_desc && `Commission: ${run.commission_desc}`,
      run.cpf_desc && `CPF: ${run.cpf_desc}`,
      run.insurance_desc && `Insurance: ${run.insurance_desc}`,
      run.other_deduction_desc && `Other: ${run.other_deduction_desc}`,
    ].filter(Boolean).join(' | '),
    gross: Number(run.gross_salary),
    overtime: Number(run.overtime_amount),
    incentive: Number(run.incentive_amount),
    commission: Number(run.commission_amount),
    cpf: Number(run.cpf_amount),
    insurance: Number(run.insurance_amount),
    otherDeduction: Number(run.other_deduction_amount),
    netPay: Number(run.net_pay),
    paymentAmount: Number(run.net_pay),
    currency: run.currency,
    status: run.payment_status,
    mode: run.payment_mode ?? '',
    reference: run.payment_reference ?? '',
    paidAt: dateLabel(run.paid_at),
    payslipSentAt: dateLabel(run.payslip_sent_at),
    enteredBy: run.paid_by_user?.name ?? run.creator?.name ?? '',
  }))
  const paymentRows = entries.map(entry => ({
    type: 'Payment entry' as const,
    date: entry.payment_date,
    employee: entry.user?.name ?? '',
    email: entry.user?.email ?? '',
    description: entry.description,
    gross: null,
    overtime: null,
    incentive: null,
    commission: null,
    cpf: null,
    insurance: null,
    otherDeduction: null,
    netPay: null,
    paymentAmount: Number(entry.amount),
    currency: entry.currency,
    status: 'recorded',
    mode: entry.payment_mode,
    reference: '',
    paidAt: '',
    payslipSentAt: '',
    enteredBy: entry.creator?.name ?? '',
  }))
  return [...payrollRows, ...paymentRows].sort((a, b) => b.date.localeCompare(a.date))
}

export function PayrollReportExport() {
  const { user } = useAuth()
  const [report, setReport] = useState<PayrollReportRow[] | null>(null)
  const [showPdf, setShowPdf] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!user || !['Admin', 'Manager', 'Super-Admin'].includes(user.role)) return null

  async function loadReport(): Promise<PayrollReportRow[] | null> {
    setLoading(true)
    setError(null)
    try {
      const [runsResult, entriesResult] = await Promise.all([
        supabase.from('payroll_runs')
          .select('*, user:users!payroll_runs_user_id_fkey(name,email), creator:users!payroll_runs_created_by_fkey(name), paid_by_user:users!payroll_runs_paid_by_fkey(name)')
          .order('payment_date', { ascending: false }),
        supabase.from('payroll_entries')
          .select('*, user:users!payroll_entries_user_id_fkey(name,email), creator:users!payroll_entries_created_by_fkey(name)')
          .is('payroll_run_id', null)
          .order('payment_date', { ascending: false }),
      ])
      const queryError = runsResult.error ?? entriesResult.error
      if (queryError) throw new Error(queryError.message)
      const rows = mapReportRows(
        (runsResult.data ?? []) as PayrollRunRecord[],
        (entriesResult.data ?? []) as PaymentEntryRecord[],
      )
      setReport(rows)
      return rows
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load payroll report.')
      return null
    } finally {
      setLoading(false)
    }
  }

  async function exportSheet() {
    const rows = await loadReport()
    if (!rows) return
    const csvRows = rows.map(amountCells)
    const csv = toPayrollCsv(REPORT_HEADERS, csvRows)
    const date = new Date().toISOString().slice(0, 10)
    downloadCsv(`payroll-payment-report-${date}.csv`, csv)
  }

  async function preparePdf() {
    const rows = await loadReport()
    if (rows) setShowPdf(true)
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void exportSheet()} disabled={loading}
          className="btn-ghost text-xs disabled:opacity-50">
          {loading ? 'Preparing…' : 'Download Spreadsheet'}
        </button>
        <button type="button" onClick={() => void preparePdf()} disabled={loading}
          className="btn-ghost text-xs disabled:opacity-50">
          {loading ? 'Preparing…' : 'Prepare PDF'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}

      {showPdf && report && (
        <div className="fixed inset-0 z-[60] flex flex-col items-center bg-black/50 p-4 overflow-y-auto">
          <div className="no-print flex w-full max-w-5xl justify-end gap-3 mb-3">
            <button type="button" onClick={() => window.print()}
              className="bg-white rounded-lg px-4 py-2 text-sm font-semibold text-gray-900">
              Print / Save as PDF
            </button>
            <button type="button" onClick={() => setShowPdf(false)}
              className="text-white text-sm font-medium">Close ✕</button>
          </div>
          <section className="print-area w-full max-w-5xl bg-white p-6 sm:p-8">
            <h1 className="text-xl font-bold text-gray-900">Payroll &amp; Payment Report</h1>
            <p className="mt-1 text-xs text-gray-500">
              Workspace {user.sub_account} · Generated {new Date().toLocaleString('en-GB')}
            </p>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="border-b border-gray-300 text-left">
                    {['Type', 'Date', 'Employee', 'Details', 'Gross', 'Additions', 'Deductions', 'Net / Amount', 'Currency', 'Status', 'Method / Reference'].map(label => (
                      <th key={label} className="px-1.5 py-2 font-semibold">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.map((row, index) => (
                    <tr key={`${row.type}-${row.date}-${row.employee}-${index}`} className="border-b border-gray-100 align-top">
                      <td className="px-1.5 py-1.5">{row.type}</td>
                      <td className="px-1.5 py-1.5 whitespace-nowrap">{row.date}</td>
                      <td className="px-1.5 py-1.5">{row.employee}<br />{row.email}</td>
                      <td className="px-1.5 py-1.5">{row.description}</td>
                      <td className="px-1.5 py-1.5 text-right whitespace-nowrap">{row.gross == null ? '—' : fmtAmount(row.gross, row.currency)}</td>
                      <td className="px-1.5 py-1.5 text-right whitespace-nowrap">
                        {row.gross == null ? '—' : fmtAmount((row.overtime ?? 0) + (row.incentive ?? 0) + (row.commission ?? 0), row.currency)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right whitespace-nowrap">
                        {row.gross == null ? '—' : fmtAmount((row.cpf ?? 0) + (row.insurance ?? 0) + (row.otherDeduction ?? 0), row.currency)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right whitespace-nowrap">{fmtAmount(row.paymentAmount, row.currency)}</td>
                      <td className="px-1.5 py-1.5">{row.currency}</td>
                      <td className="px-1.5 py-1.5">{row.status}</td>
                      <td className="px-1.5 py-1.5">{[row.mode, row.reference].filter(Boolean).join(' / ') || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
