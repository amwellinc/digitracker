import { describe, expect, it } from 'vitest'
import { reportCells, reportHeaders, type PayrollReportRow } from '../PayrollReportExport'

const row: PayrollReportRow = {
  type: 'Payment entry', date: '2026-12-07', employee: 'Darshana', email: 'darshana@example.com',
  description: 'December salary', gross: null, overtime: null, incentive: null, commission: null,
  cpf: null, insurance: null, otherDeduction: null, netPay: null, paymentAmount: 38000,
  currency: 'INR', status: 'recorded', mode: 'Bank Transfer', reference: '', paidAt: '',
  payslipSentAt: '', enteredBy: 'Admin', base: { base_currency: 'SGD', base_amount: 523.9 },
}

describe('payroll report base currency columns', () => {
  it('adds Base Currency and Base Amount right after Currency for Admin exports', () => {
    const headers = reportHeaders(true)
    const cells = reportCells(row, true)
    const at = headers.indexOf('Currency')
    expect(headers.slice(at, at + 3)).toEqual(['Currency', 'Base Currency', 'Base Amount'])
    expect(cells.slice(at, at + 3)).toEqual(['INR', 'SGD', 523.9])
    expect(cells).toHaveLength(headers.length)
  })

  it('leaves base cells empty when an entry has no base amount', () => {
    const at = reportHeaders(true).indexOf('Base Currency')
    expect(reportCells({ ...row, base: null }, true).slice(at, at + 2)).toEqual(['', null])
  })

  it('omits base columns and values entirely for non-Admin exports', () => {
    const headers = reportHeaders(false)
    const cells = reportCells(row, false)
    expect(headers).not.toContain('Base Currency')
    expect(headers).not.toContain('Base Amount')
    expect(cells).not.toContain(523.9)
    expect(cells).not.toContain('SGD')
    expect(cells).toHaveLength(headers.length)
  })
})
