// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  join(__dirname, '../../supabase/migrations/20261211200000_payroll_run_paid_base_amount.sql'),
  'utf8',
)
const code = sql.replace(/^--.*$/gm, '')

describe('mark_payroll_run_paid base amount migration', () => {
  it('replaces the 3-argument function with one taking an optional base amount', () => {
    expect(code).toContain('drop function if exists public.mark_payroll_run_paid(uuid, text, text)')
    expect(code).toContain('p_base_currency text default null')
    expect(code).toContain('p_base_amount numeric default null')
    expect(code).toContain('grant execute on function public.mark_payroll_run_paid(uuid, text, text, text, numeric) to authenticated')
  })

  it('keeps the existing payment checks and ledger entry', () => {
    expect(code).toContain("raise exception 'Payroll record has already been paid'")
    expect(code).toContain("raise exception 'Access denied: workspace mismatch'")
    expect(code).toContain("'Payroll net pay (PAY-' || upper(left(v_run.id::text, 8)) || ')'")
  })

  it('only lets Admins and Super-Admins record a base amount, validated, in the same transaction', () => {
    expect(code).toContain("if v_role not in ('Admin', 'Super-Admin') then")
    expect(code).toContain("raise exception 'Only an Admin can record a base currency amount'")
    expect(code).toContain("raise exception 'Base amount must be greater than zero'")
    expect(code).toContain('returning id into v_entry_id')
    expect(code).toContain('insert into public.payroll_entry_base_amounts (entry_id, base_currency, base_amount, created_by)')
  })
})
