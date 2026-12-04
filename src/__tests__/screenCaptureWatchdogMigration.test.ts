// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  join(__dirname, '../../supabase/migrations/20261205100000_screen_capture_watchdog.sql'),
  'utf8',
)

describe('screen-capture watchdog migration', () => {
  it('only trusts screenshots backed by a fresh storage upload from that user', () => {
    expect(sql).toContain("o.bucket_id = 'screenshots'")
    expect(sql).toContain("o.name like new.user_id::text || '/%'")
    expect(sql).toContain("o.created_at >= now() - interval '10 minutes'")
    expect(sql).toContain('set last_capture_at = now()')
  })

  it('alerts on live working sessions with no capture for 30 minutes', () => {
    expect(sql).toContain("v_gap      constant interval := interval '30 minutes'")
    expect(sql).toContain("where tl.status = 'working'")
    expect(sql).toContain("coalesce(tl.last_seen_at, tl.clock_in) >= now() - interval '20 minutes'")
  })

  it('notifies the employee, their manager and workspace Admins, and re-alerts every 2 hours', () => {
    expect(sql).toContain("v_log.user_id,\n      'screen_capture_missing'")
    expect(sql).toContain('r.id = v_log.manager_id')
    expect(sql).toContain("r.role = 'Admin' and r.sub_account = v_log.sub_account")
    expect(sql).toContain("v_realert  constant interval := interval '2 hours'")
  })

  it('runs every 5 minutes and emails the alert', () => {
    expect(sql).toContain("'check-screen-capture-gaps',\n  '*/5 * * * *'")
    expect(sql).toContain("if new.type <> 'screen_capture_missing' then")
  })

  it('indexes open sessions for the watchdog and rollover scans', () => {
    expect(sql).toContain("create index if not exists time_logs_open_sessions")
    expect(sql).toContain("where status in ('working', 'lunch')")
  })
})
