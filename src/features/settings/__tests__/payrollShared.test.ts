import { describe, expect, it } from 'vitest'
import { parseBaseAmount, toPayrollCsv } from '../payrollShared'

describe('toPayrollCsv', () => {
  it('escapes CSV content and neutralizes spreadsheet formulas in text fields', () => {
    const csv = toPayrollCsv(['Employee', 'Amount'], [
      ['=1+1', 'A, "quoted" value'],
    ])

    expect(csv).toBe('\uFEFF"Employee","Amount"\n"\'=1+1","A, ""quoted"" value"')
  })

  it('preserves empty cells and numeric amounts', () => {
    expect(toPayrollCsv(['Reference', 'Amount'], [[null, 125.5]]))
      .toBe('\uFEFF"Reference","Amount"\n"","125.5"')
  })
})

describe('parseBaseAmount', () => {
  it('returns null when no base amount is entered (the field is optional)', () => {
    expect(parseBaseAmount('SGD', '')).toEqual({ ok: true, value: null })
    expect(parseBaseAmount('SGD', '   ')).toEqual({ ok: true, value: null })
  })

  it('returns the base currency and rounded amount when entered', () => {
    expect(parseBaseAmount('SGD', '523.90')).toEqual({ ok: true, value: { base_currency: 'SGD', base_amount: 523.9 } })
    expect(parseBaseAmount('SGD', '523.905')).toEqual({ ok: true, value: { base_currency: 'SGD', base_amount: 523.91 } })
  })

  it('rejects zero, negative or non-numeric amounts', () => {
    for (const bad of ['0', '-5', 'abc']) {
      expect(parseBaseAmount('SGD', bad)).toEqual({ ok: false, error: 'Enter a valid base amount, or leave it blank.' })
    }
  })

  it('rejects an unknown base currency', () => {
    expect(parseBaseAmount('XYZ', '10')).toEqual({ ok: false, error: 'Choose a valid base currency.' })
  })
})
