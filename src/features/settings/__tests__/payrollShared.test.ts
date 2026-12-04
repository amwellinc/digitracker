import { describe, expect, it } from 'vitest'
import { toPayrollCsv } from '../payrollShared'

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
