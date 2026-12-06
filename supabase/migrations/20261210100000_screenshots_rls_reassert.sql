-- Re-assert screenshots INSERT RLS to use auth_user_app_id()
--
-- The live database still enforced two INSERT policies from the initial
-- schema that compare against auth.uid() -- the raw Supabase Auth UUID --
-- instead of auth_user_app_id() (the app's own public.users.id, matched by
-- email):
--
--   storage.objects  screenshots_upload      (auth.uid())::text = folder[1]
--   public.screenshots screenshots_insert_own user_id = auth.uid()
--
-- The client uploads to `${users.id}/<ts>.jpg` and inserts user_id = users.id.
-- For any user whose public.users.id differs from their Auth id (every user
-- created through the admin "Add User" flow), both checks fail, so every
-- capture is rejected: such users clock in normally but no screenshot is
-- ever saved. Same class of drift fixed for time_logs in migration 059.
--
-- Idempotent: safe to run again.

DROP POLICY IF EXISTS "screenshots_upload" ON storage.objects;
CREATE POLICY "screenshots_upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'screenshots'
    AND public.auth_user_app_id()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "screenshots_insert_own" ON public.screenshots;
CREATE POLICY "screenshots_insert_own" ON public.screenshots
  FOR INSERT WITH CHECK (user_id = public.auth_user_app_id());

notify pgrst, 'reload schema';
