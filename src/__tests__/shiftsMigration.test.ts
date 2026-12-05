// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(join(__dirname, '../../supabase/migrations/20261208200000_shifts_and_rostering.sql'), 'utf8')

describe('shifts and rostering migration', () => {
  it('hides drafts from staff but shows the published roster to the workspace', () => {
    expect(sql).toMatch(/and \(status = 'published'\s+or user_id = public\.auth_user_app_id\(\)\s+or public\.auth_user_role\(\) in \('Admin', 'Manager'\)\)/)
  })

  it('limits Managers to their own team or open shifts', () => {
    expect(sql).toContain("(user_id is null or user_id = public.auth_user_app_id() or public.is_in_caller_downline(user_id))")
  })

  it('records lateness on clock-in but never for a second session on the same shift (midnight rollover)', () => {
    expect(sql).toContain('before insert on public.time_logs')
    expect(sql).toContain('t.shift_id = v_shift.id')
    expect(sql).toContain('new.late_minutes := 0;')
  })

  it('checks attendance every 5 minutes, skipping people on approved leave', () => {
    expect(sql).toContain("select cron.schedule('check-shift-attendance', '*/5 * * * *'")
    expect(sql).toContain("from public.leave_requests lr")
  })

  it('stops staff changing other people\'s shifts and managers deciding outside their team', () => {
    expect(sql).toContain("raise exception 'You can only change your own shifts'")
    expect(sql).toContain("raise exception 'This person is outside your team'")
  })

  it('blocks Associate accounts from the new tables', () => {
    expect(sql).toContain('create policy shifts_deny_associates')
    expect(sql).toContain('create policy shift_requests_deny_associates')
  })
})
