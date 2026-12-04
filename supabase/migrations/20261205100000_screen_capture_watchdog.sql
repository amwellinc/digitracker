-- Screen-capture watchdog.
--
-- Problem: a time session can stay "working" with no screen capture running.
-- After a page reload (or a second "Clock In" click) the client restored the
-- open session without re-requesting screen share, the heartbeat kept the
-- session alive, and the midnight rollover carried it into the next day — so
-- an employee could log days of time with zero screenshots and nobody knew.
--
-- Fix (server side, so it cannot be bypassed from the browser):
--   1. time_logs.last_capture_at is stamped by the database whenever a real
--      screenshot lands (row insert backed by a fresh storage upload).
--   2. Every 5 minutes, any live "working" session with no verified capture for
--      CAPTURE_GAP (30 min; captures normally arrive every 11-18 min) raises a
--      screen_capture_missing notification to the employee, their direct
--      manager and every active Admin of their workspace. It repeats every
--      2 hours while the gap continues and resets once captures resume.

alter table public.time_logs
  add column if not exists last_capture_at    timestamptz,
  add column if not exists capture_alerted_at timestamptz;

-- Both the watchdog (every 5 min) and the midnight rollover scan only open
-- sessions; keep that scan off the full time_logs history.
create index if not exists time_logs_open_sessions
  on public.time_logs (user_id)
  where status in ('working', 'lunch');

comment on column public.time_logs.last_capture_at is
  'Server-stamped time of the latest verified screenshot for this session.';
comment on column public.time_logs.capture_alerted_at is
  'When the last screen_capture_missing alert was sent for this session.';

-- 1. Stamp last_capture_at from verified screenshots ---------------------------
create or replace function public.stamp_time_log_capture()
  returns trigger
  language plpgsql security definer
  set search_path = public, storage, pg_temp
as $$
begin
  -- Only trust a screenshot row backed by a real upload from this user in the
  -- last 10 minutes; a hand-made row pointing at nothing does not count.
  if not exists (
    select 1
      from storage.objects o
     where o.bucket_id = 'screenshots'
       and o.name like new.user_id::text || '/%'
       and o.created_at >= now() - interval '10 minutes'
  ) then
    return new;
  end if;

  update public.time_logs
     set last_capture_at = now()
   where user_id = new.user_id
     and status in ('working', 'lunch');
  return new;
end;
$$;

drop trigger if exists screenshots_stamp_time_log on public.screenshots;
create trigger screenshots_stamp_time_log
  after insert on public.screenshots
  for each row execute function public.stamp_time_log_capture();

-- 2. Detect live sessions with no captures and alert --------------------------
create or replace function public.check_screen_capture_gaps()
  returns integer
  language plpgsql security definer
  set search_path = public, pg_temp
as $$
declare
  v_gap      constant interval := interval '30 minutes';
  v_realert  constant interval := interval '2 hours';
  v_log      record;
  v_since    timestamptz;
  v_since_tx text;
  v_alerts   integer := 0;
begin
  for v_log in
    select tl.id, tl.user_id, tl.clock_in, tl.last_capture_at, tl.capture_alerted_at,
           u.name, u.sub_account, u.manager_id,
           coalesce(
             (select z.name from pg_timezone_names z where z.name = sa.timezone),
             'Asia/Singapore'
           ) as tz
      from public.time_logs tl
      join public.users u on u.id = tl.user_id
      left join public.sub_accounts sa on sa.code = u.sub_account
     where tl.status = 'working'
       and u.status = 'active'
       -- session is still alive (heartbeat within the stale window)
       and coalesce(tl.last_seen_at, tl.clock_in) >= now() - interval '20 minutes'
       and greatest(tl.clock_in, coalesce(tl.last_capture_at, tl.clock_in)) < now() - v_gap
       and (
         tl.capture_alerted_at is null
         or tl.capture_alerted_at < coalesce(tl.last_capture_at, tl.clock_in)
         or tl.capture_alerted_at < now() - v_realert
       )
  loop
    v_since    := greatest(v_log.clock_in, coalesce(v_log.last_capture_at, v_log.clock_in));
    v_since_tx := to_char(v_since at time zone v_log.tz, 'DD Mon HH24:MI');

    -- The employee
    insert into public.notifications (user_id, type, message, read)
    values (
      v_log.user_id,
      'screen_capture_missing',
      format('Screen capture is not running: no screenshots received since %s while you are clocked in. '
             'Open DIGITRACKER and resume screen sharing, or you will be clocked out.', v_since_tx),
      false
    );

    -- Their direct manager and every active Admin in the workspace
    insert into public.notifications (user_id, type, message, read)
    select distinct r.id,
           'screen_capture_missing',
           format('%s is clocked in but no screenshots have been captured since %s.', v_log.name, v_since_tx),
           false
      from public.users r
     where r.status = 'active'
       and r.id <> v_log.user_id
       and (
         r.id = v_log.manager_id
         or (r.role = 'Admin' and r.sub_account = v_log.sub_account)
       );

    update public.time_logs set capture_alerted_at = now() where id = v_log.id;
    v_alerts := v_alerts + 1;
  end loop;

  return v_alerts;
end;
$$;

revoke all on function public.check_screen_capture_gaps() from public, anon, authenticated;
revoke all on function public.stamp_time_log_capture()   from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('check-screen-capture-gaps');
exception when others then
  null; -- not scheduled yet
end;
$$;

select cron.schedule(
  'check-screen-capture-gaps',
  '*/5 * * * *',
  $$ select public.check_screen_capture_gaps(); $$
);

-- 3. Email screen_capture_missing alerts too --------------------------------
-- Same dispatcher as project emails; the edge function handles this type
-- without a project.
create or replace function public.dispatch_notification_email()
  returns trigger
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_secret text;
begin
  if new.type <> 'screen_capture_missing' then
    if new.type not like 'project\_%' or new.project_id is null then
      return new;
    end if;
    if new.type <> 'project_added'
       and not exists (select 1 from public.users where id = new.user_id and role = 'Associate') then
      return new;
    end if;
  end if;

  begin
    select decrypted_secret into v_secret
      from vault.decrypted_secrets where name = 'notification_email_secret';
    if v_secret is null then
      raise warning 'notification_email_secret not set in Vault; email for notification % skipped', new.id;
      return new;
    end if;

    perform net.http_post(
      url                  := 'https://mllrjejqyddgaxxtjsqf.supabase.co/functions/v1/send-notification-email',
      body                 := jsonb_build_object('notificationId', new.id),
      headers              := jsonb_build_object('Content-Type', 'application/json', 'x-notification-secret', v_secret),
      timeout_milliseconds := 30000
    );
  exception when others then
    raise warning 'notification email dispatch failed for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

notify pgrst, 'reload schema';
