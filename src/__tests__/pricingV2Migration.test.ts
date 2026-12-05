// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(join(__dirname, '../../supabase/migrations/20261209100000_pricing_v2_feature_plans.sql'), 'utf8')

describe('pricing v2 migration', () => {
  it('sets base + per-user USD prices with 10 users included and 20% off annual', () => {
    expect(sql).toContain("name = 'Starter', price_monthly = 19, price_annual = 182.4")
    expect(sql).toContain('included_users = 10, max_seats = 200, extra_user_monthly = 3, extra_user_annual = 28.8')
    expect(sql).toContain("name = 'Business', price_monthly = 49, price_annual = 470.4")
    expect(sql).toContain("name = 'Professional', price_monthly = 99, price_annual = 950.4")
    expect(sql).toContain("('basic','SGD',26,249.6,4,38.4)")
  })

  it('allocates features by plan', () => {
    expect(sql).toContain("retention_days = 7, feature_keys = '{}'")
    expect(sql).toContain("retention_days = 30, feature_keys = array['activity', 'roster']")
    expect(sql).toContain("feature_keys = array['activity', 'roster', 'attendance_alerts', 'reports', 'payroll', 'branding', 'crm', 'ai_insights']")
  })

  it('protects existing customers before switching anyone to the new allocation', () => {
    expect(sql).toContain("set feature_plan_override = 'professional', feature_override_until = now() + interval '12 months'")
    expect(sql).toContain("set feature_plan_override = 'business', feature_override_until = now() + interval '30 days'")
  })

  it('enforces features on the server, not just in the UI', () => {
    for (const [table, feature] of [['shifts', 'roster'], ['activity_intervals', 'activity'], ['payroll_runs', 'payroll']]) {
      expect(sql).toMatch(new RegExp(`on public\\.${table}\\s+for each row execute function public\\.enforce_plan_feature\\('${feature}'\\)`))
    }
    expect(sql).toContain("or public.plan_has_feature(u.sub_account, 'attendance_alerts')")
    expect(sql).toContain("not public.plan_has_feature(v_sub, 'ai_insights')")
  })

  it('hides screenshots beyond the plan history instead of deleting them', () => {
    expect(sql).toContain('public.screenshot_within_retention(user_id, "timestamp")')
    expect(sql).not.toMatch(/delete from public\.screenshots/i)
  })
})
