// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  join(__dirname, '../../supabase/migrations/20261211100000_payroll_entry_base_amounts.sql'),
  'utf8',
)
const code = sql.replace(/^--.*$/gm, '')

describe('payroll entry base amounts migration', () => {
  it('stores one base amount per payroll entry, removed with the entry', () => {
    expect(code).toContain('create table if not exists public.payroll_entry_base_amounts')
    expect(code).toContain('entry_id      uuid primary key references public.payroll_entries(id) on delete cascade')
    expect(code).toContain('base_amount   numeric not null check (base_amount > 0)')
    expect(code).toContain('alter table public.payroll_entry_base_amounts enable row level security')
  })

  it('limits every operation to Admins of the employee workspace and Super-Admins', () => {
    for (const cmd of ['select', 'insert', 'update', 'delete']) {
      expect(code).toContain(`create policy "payroll_entry_base_amounts_${cmd}"`)
    }
    expect(code).toContain("public.auth_user_role() = 'Super-Admin'")
    expect(code).toContain("public.auth_user_role() = 'Admin'")
    expect(code).toContain('public.same_sub_account_as_caller(e.user_id::text)')
  })

  it('never grants access to the employee or to Managers', () => {
    expect(code).not.toContain('auth_user_app_id()')
    expect(code).not.toContain("'Manager'")
    expect(code).not.toContain('is_in_caller_downline')
  })
})
