// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

const migration = readFileSync(
  join(__dirname, '../../supabase/migrations/20261127170000_notify_team_on_approved_leave.sql'),
  'utf8',
)

describe('approved leave team notifications', () => {
  it('identifies whose leave was approved instead of implying they approved it', () => {
    expect(migration).toContain("'%s''s request for %s (%s to %s) was approved.'")
    expect(migration).toContain("'%s''s approved request for %s was updated (%s to %s).'")
    expect(migration).not.toContain('%s has approved')
  })
})
