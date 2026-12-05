-- Activity tracking: activity %, idle periods and AI app/website insights.
--
-- 1. activity_intervals — one row per user per 5-minute bucket while a
--    session is "working": seconds the person was active vs idle at the
--    SYSTEM level (browser Idle Detection API: keyboard/mouse anywhere on the
--    computer, screen lock). Written only through record_activity(), which
--    checks the caller really has an open working session.
-- 2. idle_periods — each continuous idle stretch over the workspace's idle
--    timeout. On return, the employee says whether it was work or a break;
--    managers see the answer. Nothing is deducted from pay automatically.
-- 3. screenshot_insights — optional (workspace opt-in, default OFF): an AI
--    label for each screenshot: app, website, category. Gives app & URL
--    tracking without installing a desktop agent.
-- 4. Workspace settings on sub_accounts.

-- 4. Settings ------------------------------------------------------------
alter table public.sub_accounts
  add column if not exists idle_timeout_minutes     int     not null default 5
    check (idle_timeout_minutes between 1 and 60),
  add column if not exists ai_screenshot_insights   boolean not null default false,
  add column if not exists productive_keywords      text[]  not null default '{}',
  add column if not exists unproductive_keywords    text[]  not null default '{}';

comment on column public.sub_accounts.idle_timeout_minutes is
  'Idle stretches at least this long are recorded and the employee is asked whether it was work.';
comment on column public.sub_accounts.ai_screenshot_insights is
  'Opt-in: screenshots are sent to the AI provider to label the app/website in use.';

-- 1. Activity buckets ------------------------------------------------------
create table if not exists public.activity_intervals (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  time_log_id     uuid not null references public.time_logs(id) on delete cascade,
  sub_account     text not null,
  bucket_start    timestamptz not null,
  active_seconds  int  not null default 0 check (active_seconds between 0 and 300),
  idle_seconds    int  not null default 0 check (idle_seconds between 0 and 300),
  locked_seconds  int  not null default 0 check (locked_seconds between 0 and 300),
  updated_at      timestamptz not null default now(),
  unique (user_id, bucket_start)
);
create index if not exists activity_intervals_log_idx on public.activity_intervals (time_log_id);
create index if not exists activity_intervals_sub_time_idx on public.activity_intervals (sub_account, bucket_start);

alter table public.activity_intervals enable row level security;
create policy activity_intervals_deny_associates on public.activity_intervals
  as restrictive for all to authenticated
  using (not (select public.is_associate()))
  with check (not (select public.is_associate()));
create policy "activity_intervals_select" on public.activity_intervals
  for select using (
    user_id = public.auth_user_app_id()
    or public.auth_user_role() = 'Super-Admin'
    or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
    or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
  );
-- No direct insert/update/delete: writes go through record_activity().

-- 2. Idle periods ----------------------------------------------------------
create table if not exists public.idle_periods (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  time_log_id  uuid not null references public.time_logs(id) on delete cascade,
  sub_account  text not null,
  started_at   timestamptz not null,
  ended_at     timestamptz not null,
  minutes      int  not null check (minutes >= 0),
  decision     text not null default 'pending' check (decision in ('pending', 'worked', 'break')),
  note         text check (note is null or length(note) <= 300),
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  check (ended_at > started_at),
  unique (user_id, started_at)
);
create index if not exists idle_periods_log_idx on public.idle_periods (time_log_id);
create index if not exists idle_periods_sub_time_idx on public.idle_periods (sub_account, started_at);

alter table public.idle_periods enable row level security;
create policy idle_periods_deny_associates on public.idle_periods
  as restrictive for all to authenticated
  using (not (select public.is_associate()))
  with check (not (select public.is_associate()));
create policy "idle_periods_select" on public.idle_periods
  for select using (
    user_id = public.auth_user_app_id()
    or public.auth_user_role() = 'Super-Admin'
    or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
    or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
  );

-- 3. Screenshot insights ---------------------------------------------------
create table if not exists public.screenshot_insights (
  screenshot_id  uuid primary key references public.screenshots(id) on delete cascade,
  user_id        uuid not null references public.users(id) on delete cascade,
  sub_account    text not null,
  captured_at    timestamptz not null,
  app_name       text,
  site           text,
  category       text not null default 'neutral' check (category in ('productive', 'neutral', 'unproductive')),
  summary        text,
  model          text,
  created_at     timestamptz not null default now()
);
create index if not exists screenshot_insights_sub_time_idx on public.screenshot_insights (sub_account, captured_at);
create index if not exists screenshot_insights_user_time_idx on public.screenshot_insights (user_id, captured_at);

alter table public.screenshot_insights enable row level security;
create policy screenshot_insights_deny_associates on public.screenshot_insights
  as restrictive for all to authenticated
  using (not (select public.is_associate()))
  with check (not (select public.is_associate()));
create policy "screenshot_insights_select" on public.screenshot_insights
  for select using (
    user_id = public.auth_user_app_id()
    or public.auth_user_role() = 'Super-Admin'
    or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
    or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
  );
-- Written only by the classify-screenshot edge function (service role).

-- record_activity: the client reports one 5-minute bucket -------------------
create or replace function public.record_activity(
  p_bucket_start   timestamptz,
  p_active_seconds int,
  p_idle_seconds   int,
  p_locked_seconds int default 0
) returns void
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_user uuid := public.auth_user_app_id();
  v_log  public.time_logs%rowtype;
  v_sub  text;
  v_bucket timestamptz := date_bin('5 minutes', p_bucket_start, timestamptz '2000-01-01');
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  if v_bucket > now() or v_bucket < now() - interval '2 hours' then
    raise exception 'Activity bucket is outside the allowed window';
  end if;

  select * into v_log from public.time_logs
   where user_id = v_user and status in ('working', 'lunch')
   order by clock_in desc limit 1;
  if not found then return; end if; -- clocked out meanwhile: ignore quietly

  select sub_account into v_sub from public.users where id = v_user;

  insert into public.activity_intervals
    (user_id, time_log_id, sub_account, bucket_start, active_seconds, idle_seconds, locked_seconds)
  values (
    v_user, v_log.id, v_sub, v_bucket,
    least(greatest(coalesce(p_active_seconds, 0), 0), 300),
    least(greatest(coalesce(p_idle_seconds, 0), 0), 300),
    least(greatest(coalesce(p_locked_seconds, 0), 0), 300)
  )
  on conflict (user_id, bucket_start) do update set
    active_seconds = least(greatest(public.activity_intervals.active_seconds, excluded.active_seconds), 300),
    idle_seconds   = least(greatest(public.activity_intervals.idle_seconds,   excluded.idle_seconds), 300),
    locked_seconds = least(greatest(public.activity_intervals.locked_seconds, excluded.locked_seconds), 300),
    updated_at     = now();
end;
$$;
revoke all on function public.record_activity(timestamptz, int, int, int) from public, anon;
grant execute on function public.record_activity(timestamptz, int, int, int) to authenticated;

-- record_idle_period: the client reports an idle stretch on return ---------
create or replace function public.record_idle_period(
  p_started_at timestamptz,
  p_ended_at   timestamptz
) returns uuid
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_user uuid := public.auth_user_app_id();
  v_log  public.time_logs%rowtype;
  v_sub  text;
  v_timeout int;
  v_minutes int;
  v_id uuid;
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  if p_ended_at <= p_started_at or p_ended_at > now() + interval '1 minute' then
    raise exception 'Invalid idle period';
  end if;

  select * into v_log from public.time_logs
   where user_id = v_user and status in ('working', 'lunch')
   order by clock_in desc limit 1;
  if not found then return null; end if;

  select u.sub_account, sa.idle_timeout_minutes into v_sub, v_timeout
    from public.users u left join public.sub_accounts sa on sa.code = u.sub_account
   where u.id = v_user;

  -- Never earlier than the session itself.
  p_started_at := greatest(p_started_at, v_log.clock_in);
  v_minutes := floor(extract(epoch from (p_ended_at - p_started_at)) / 60);
  if v_minutes < coalesce(v_timeout, 5) then return null; end if;

  insert into public.idle_periods (user_id, time_log_id, sub_account, started_at, ended_at, minutes)
  values (v_user, v_log.id, v_sub, p_started_at, p_ended_at, v_minutes)
  on conflict (user_id, started_at) do update set
    ended_at = greatest(public.idle_periods.ended_at, excluded.ended_at),
    minutes  = greatest(public.idle_periods.minutes, excluded.minutes)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.record_idle_period(timestamptz, timestamptz) from public, anon;
grant execute on function public.record_idle_period(timestamptz, timestamptz) to authenticated;

-- resolve_idle_period: the employee answers "was this work?" ---------------
create or replace function public.resolve_idle_period(
  p_id       uuid,
  p_decision text,
  p_note     text default null
) returns void
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_user uuid := public.auth_user_app_id();
begin
  if p_decision not in ('worked', 'break') then raise exception 'Choose worked or break'; end if;
  update public.idle_periods
     set decision = p_decision,
         note = nullif(btrim(left(coalesce(p_note, ''), 300)), ''),
         decided_at = now()
   where id = p_id and user_id = v_user and decision = 'pending';
  if not found then raise exception 'Idle period not found or already answered'; end if;
end;
$$;
revoke all on function public.resolve_idle_period(uuid, text, text) from public, anon;
grant execute on function public.resolve_idle_period(uuid, text, text) to authenticated;

-- update_activity_settings: workspace Admin -------------------------------
create or replace function public.update_activity_settings(
  p_idle_timeout_minutes   int,
  p_ai_screenshot_insights boolean,
  p_productive_keywords    text[],
  p_unproductive_keywords  text[]
) returns void
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_role text := public.auth_user_role();
  v_sub  text := public.auth_user_sub_account();
begin
  if v_role <> 'Admin' or v_sub is null then
    raise exception 'Only a workspace Admin can change activity settings';
  end if;
  if p_idle_timeout_minutes is null or p_idle_timeout_minutes not between 1 and 60 then
    raise exception 'Idle timeout must be between 1 and 60 minutes';
  end if;
  update public.sub_accounts set
    idle_timeout_minutes   = p_idle_timeout_minutes,
    ai_screenshot_insights = coalesce(p_ai_screenshot_insights, false),
    productive_keywords    = coalesce((select array_agg(distinct lower(btrim(k))) from unnest(p_productive_keywords) k where btrim(k) <> ''), '{}'),
    unproductive_keywords  = coalesce((select array_agg(distinct lower(btrim(k))) from unnest(p_unproductive_keywords) k where btrim(k) <> ''), '{}')
   where code = v_sub;
end;
$$;
revoke all on function public.update_activity_settings(int, boolean, text[], text[]) from public, anon;
grant execute on function public.update_activity_settings(int, boolean, text[], text[]) to authenticated;

-- Daily summary used by the Activity page --------------------------------
create or replace view public.daily_activity
  with (security_invoker = true)
as
select ai.user_id,
       tl.date,
       ai.sub_account,
       sum(ai.active_seconds)::int as active_seconds,
       sum(ai.idle_seconds + ai.locked_seconds)::int as idle_seconds,
       case when sum(ai.active_seconds + ai.idle_seconds + ai.locked_seconds) = 0 then null
            else round(100.0 * sum(ai.active_seconds) / sum(ai.active_seconds + ai.idle_seconds + ai.locked_seconds))::int
       end as activity_pct
  from public.activity_intervals ai
  join public.time_logs tl on tl.id = ai.time_log_id
 group by ai.user_id, tl.date, ai.sub_account;

grant select on public.daily_activity to authenticated;

-- AI insights trigger: new screenshot -> classify (only if workspace opted in)
create or replace function public.dispatch_screenshot_insight()
  returns trigger
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_enabled boolean;
  v_secret text;
begin
  select coalesce(sa.ai_screenshot_insights, false) into v_enabled
    from public.users u join public.sub_accounts sa on sa.code = u.sub_account
   where u.id = new.user_id;
  if not coalesce(v_enabled, false) then return new; end if;

  begin
    select decrypted_secret into v_secret
      from vault.decrypted_secrets where name = 'notification_email_secret';
    if v_secret is null then return new; end if;
    perform net.http_post(
      url                  := 'https://mllrjejqyddgaxxtjsqf.supabase.co/functions/v1/classify-screenshot',
      body                 := jsonb_build_object('screenshotId', new.id),
      headers              := jsonb_build_object('Content-Type', 'application/json', 'x-notification-secret', v_secret),
      timeout_milliseconds := 30000
    );
  exception when others then
    raise warning 'screenshot insight dispatch failed for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists screenshots_dispatch_insight on public.screenshots;
create trigger screenshots_dispatch_insight
  after insert on public.screenshots
  for each row execute function public.dispatch_screenshot_insight();

revoke all on function public.dispatch_screenshot_insight() from public, anon, authenticated;

notify pgrst, 'reload schema';
