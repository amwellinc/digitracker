// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const migration = readFileSync(
  join(__dirname, '../../supabase/migrations/20261129010000_fix_annual_currency_pricing_totals.sql'),
  'utf8',
)

describe('annual subscription pricing migration', () => {
  it('converts only unchanged seeded annual prices to full-year amounts', () => {
    expect(migration).toContain('set price_annual = seeded.price_annual * 12')
    expect(migration).toContain('and pricing.price_monthly = seeded.price_monthly')
    expect(migration).toContain('and pricing.price_annual = seeded.price_annual')
  })
})
