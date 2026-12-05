// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '../..')
const sql = readFileSync(join(root, 'supabase/migrations/20261208100000_activity_tracking.sql'), 'utf8')
const deploy = readFileSync(join(root, '.github/workflows/deploy.yml'), 'utf8')

describe('activity tracking migration', () => {
  it('scopes every activity table to self, workspace Admin, downline Manager and Super-Admin', () => {
    for (const table of ['activity_intervals', 'idle_periods', 'screenshot_insights']) {
      expect(sql).toContain(`create policy "${table}_select" on public.${table}`)
    }
    expect(sql.match(/public\.is_in_caller_downline\(user_id\)/g)).toHaveLength(3)
  })

  it('only accepts activity for the caller\'s own open session, clamped to 5 minutes', () => {
    expect(sql).toContain("where user_id = v_user and status in ('working', 'lunch')")
    expect(sql).toContain("date_bin('5 minutes', p_bucket_start")
    expect(sql).toContain('least(greatest(coalesce(p_active_seconds, 0), 0), 300)')
  })

  it('keeps AI screenshot insights off unless a workspace Admin opts in', () => {
    expect(sql).toContain('ai_screenshot_insights   boolean not null default false')
    expect(sql).toContain("if v_role <> 'Admin' or v_sub is null then")
    expect(sql).toContain('if not coalesce(v_enabled, false) then return new; end if;')
  })

  it('deploys the classifier with the shared-secret check instead of a browser JWT', () => {
    expect(deploy).toMatch(/NO_VERIFY_JWT="[^"]*classify-screenshot/)
  })
})
