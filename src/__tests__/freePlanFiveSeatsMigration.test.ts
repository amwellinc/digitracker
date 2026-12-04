// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  join(__dirname, '../../supabase/migrations/20261207100000_free_plan_five_seats.sql'),
  'utf8',
)

describe('free plan five seats migration', () => {
  it('raises existing Free workspaces to 5 seats without lowering anyone', () => {
    expect(sql).toContain("update public.plan_configs set max_seats = 5 where id = 'free' and max_seats < 5")
    expect(sql).toContain("update public.sub_accounts  set seats = 5 where plan = 'free' and seats < 5")
    expect(sql).toContain("update public.subscriptions set seats = 5 where plan = 'free' and seats < 5")
  })

  it('defaults new workspaces and the enforcement fallback to 5', () => {
    expect(sql).toContain('alter column seats     set default 5')
    expect(sql).toContain('alter column max_seats set default 5')
    expect(sql).toMatch(/where sa\.code = p_sub_account\),\s+5\s+\)/)
  })
})
