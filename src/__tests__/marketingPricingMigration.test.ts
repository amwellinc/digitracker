// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const migration = readFileSync(
  join(__dirname, '../../supabase/migrations/20261204100000_match_marketing_site_pricing.sql'),
  'utf8',
)

describe('marketing-site pricing migration', () => {
  it('renames tier 2 to Standard to match digitracker.digi5y.co', () => {
    expect(migration).toMatch(/name\s*=\s*'Standard'[\s\S]*where id = 'basic'/)
  })

  it('sets USD to $29 / $59 / $299 monthly with 20%-off annual totals', () => {
    expect(migration).toContain("('basic','USD',29,276)")
    expect(migration).toContain("('business','USD',59,564)")
    expect(migration).toContain("('professional','USD',299,2868)")
  })

  it('upserts every currency row so the stale per-currency prices cannot win', () => {
    expect(migration).toContain('on conflict (plan_id, currency_code) do update')
    for (const code of ['AED','AUD','GBP','IDR','INR','JPY','MYR','PHP','SGD','THB','USD']) {
      expect(migration.match(new RegExp(`'${code}'`, 'g'))?.length).toBe(3)
    }
  })
})
