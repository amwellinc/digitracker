// @ts-nocheck -- reads migration files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  join(__dirname, '../../supabase/migrations/20261210100000_screenshots_rls_reassert.sql'),
  'utf8',
)
const code = sql.replace(/^--.*$/gm, '')

describe('screenshots RLS reassert migration', () => {
  it('lets a user upload into the storage folder named after their app user id', () => {
    expect(code).toContain('DROP POLICY IF EXISTS "screenshots_upload" ON storage.objects')
    expect(code).toContain('CREATE POLICY "screenshots_upload" ON storage.objects')
    expect(code).toContain("bucket_id = 'screenshots'")
    expect(code).toContain('public.auth_user_app_id()::text = (storage.foldername(name))[1]')
  })

  it('lets a user insert screenshot rows for their app user id', () => {
    expect(code).toContain('DROP POLICY IF EXISTS "screenshots_insert_own" ON public.screenshots')
    expect(code).toContain('CREATE POLICY "screenshots_insert_own" ON public.screenshots')
    expect(code).toContain('WITH CHECK (user_id = public.auth_user_app_id())')
  })

  it('no longer compares against the raw Supabase Auth uid', () => {
    expect(code).not.toContain('auth.uid()')
  })
})
