-- Pricing v2: base price + per-user pricing, and features allocated by plan.
--
-- Plans (USD; other currencies in plan_currency_pricing):
--   Free          $0               up to 5 users
--   Starter       $19/mo, 10 users included, +$3 per extra user   (id 'basic')
--   Business      $49/mo, 10 users included, +$5 per extra user
--   Professional  $99/mo, 10 users included, +$8 per extra user
-- Annual = 20% off. Up to 200 users self-serve; larger = Enterprise quote.
--
-- Features are keys on plan_configs.feature_keys, enforced server-side via
-- plan_has_feature() (triggers / RLS / functions) and mirrored in the UI:
--   activity            activity %, idle check-ins          Starter+
--   roster              create/publish shifts, requests     Starter+
--   attendance_alerts   late & no-show alerts               Business+
--   reports             Reports, monthly attendance         Business+
--   payroll             payroll runs & payslips             Business+
--   branding            logo & accent colour                Business+
--   crm                 DIGI5Y CRM integration              Business+
--   ai_insights         AI app & website insights           Professional
-- Screenshot history: 7 / 30 / 90 / 365 days (older ones are hidden, not deleted).
--
-- Existing customers are protected: paying workspaces keep every feature
-- for 12 months; existing Free workspaces keep Business features for 30 days.

-- 1. Plan configuration ---------------------------------------------------
alter table public.plan_configs
  add column if not exists included_users      int     not null default 0,
  add column if not exists extra_user_monthly  numeric not null default 0,
  add column if not exists extra_user_annual   numeric not null default 0,
  add column if not exists retention_days      int     not null default 7,
  add column if not exists feature_keys        text[]  not null default '{}';

alter table public.plan_currency_pricing
  add column if not exists extra_user_monthly numeric not null default 0,
  add column if not exists extra_user_annual  numeric not null default 0;

update public.plan_configs set
  name = 'Free', price_monthly = 0, price_annual = 0,
  included_users = 5, max_seats = 5, extra_user_monthly = 0, extra_user_annual = 0,
  retention_days = 7, feature_keys = '{}',
  features = array[
    'Time tracking with clock in/out & lunch',
    'Screen capture proof-of-work',
    'Live team status',
    'Leave, calendar & public holidays',
    'Tasks, KPIs & daily EOD reports',
    'HR documents & bank details vault',
    'View published roster',
    '-Screenshots kept for 7 days',
    '-No activity %, payroll or reports'],
  updated_at = now()
 where id = 'free';

update public.plan_configs set
  name = 'Starter', price_monthly = 19, price_annual = 182.4,
  included_users = 10, max_seats = 200, extra_user_monthly = 3, extra_user_annual = 28.8,
  retention_days = 30, feature_keys = array['activity', 'roster'],
  features = array[
    'Everything in Free',
    'Activity % & idle check-ins',
    'Shift roster, open shifts & swaps',
    'Shift reminders',
    'Screenshots kept for 30 days'],
  updated_at = now()
 where id = 'basic';

update public.plan_configs set
  name = 'Business', price_monthly = 49, price_annual = 470.4,
  included_users = 10, max_seats = 200, extra_user_monthly = 5, extra_user_annual = 48,
  retention_days = 90,
  feature_keys = array['activity', 'roster', 'attendance_alerts', 'reports', 'payroll', 'branding', 'crm'],
  features = array[
    'Everything in Starter',
    'Late & no-show alerts',
    'Payroll & emailed payslips',
    'Reports & monthly attendance',
    'Custom logo & branding',
    'DIGI5Y CRM integration',
    'Screenshots kept for 90 days'],
  updated_at = now()
 where id = 'business';

update public.plan_configs set
  name = 'Professional', price_monthly = 99, price_annual = 950.4,
  included_users = 10, max_seats = 200, extra_user_monthly = 8, extra_user_annual = 76.8,
  retention_days = 365,
  feature_keys = array['activity', 'roster', 'attendance_alerts', 'reports', 'payroll', 'branding', 'crm', 'ai_insights'],
  features = array[
    'Everything in Business',
    'AI app & website insights',
    'Priority support & onboarding',
    'Screenshots kept for 1 year'],
  updated_at = now()
 where id = 'professional';

insert into public.plan_currency_pricing
  (plan_id, currency_code, price_monthly, price_annual, extra_user_monthly, extra_user_annual)
values
    ('basic','AED',71,681.6,11,105.6),
    ('business','AED',182,1747.2,19,182.4),
    ('professional','AED',369,3542.4,30,288.0),
    ('basic','AUD',29,278.4,5,48.0),
    ('business','AUD',76,729.6,8,76.8),
    ('professional','AUD',154,1478.4,12,115.2),
    ('basic','GBP',15,144.0,2,19.2),
    ('business','GBP',39,374.4,4,38.4),
    ('professional','GBP',79,758.4,6,57.6),
    ('basic','IDR',301000,2892000,47000,456000),
    ('business','IDR',776000,7452000,79000,756000),
    ('professional','IDR',1567000,15048000,127000,1224000),
    ('basic','INR',1570,15120,250,2400),
    ('business','INR',4060,39000,410,3960),
    ('professional','INR',8190,78600,660,6360),
    ('basic','JPY',2860,27480,450,4320),
    ('business','JPY',7370,70800,750,7200),
    ('professional','JPY',14880,142800,1200,11520),
    ('basic','MYR',90,864.0,14,134.4),
    ('business','MYR',231,2217.6,24,230.4),
    ('professional','MYR',468,4492.8,38,364.8),
    ('basic','PHP',1060,10200,170,1680),
    ('business','PHP',2740,26280,280,2640),
    ('professional','PHP',5530,53040,450,4320),
    ('basic','SGD',26,249.6,4,38.4),
    ('business','SGD',66,633.6,7,67.2),
    ('professional','SGD',133,1276.8,11,105.6),
    ('basic','THB',690,6600,110,1080),
    ('business','THB',1770,17040,180,1680),
    ('professional','THB',3580,34320,290,2760),
    ('basic','USD',19,182.4,3,28.8),
    ('business','USD',49,470.4,5,48.0),
    ('professional','USD',99,950.4,8,76.8)
on conflict (plan_id, currency_code) do update set
  price_monthly      = excluded.price_monthly,
  price_annual       = excluded.price_annual,
  extra_user_monthly = excluded.extra_user_monthly,
  extra_user_annual  = excluded.extra_user_annual,
  updated_at         = now();

-- 2. Effective plan and feature checks ------------------------------------
alter table public.sub_accounts
  add column if not exists feature_plan_override  text references public.plan_configs(id),
  add column if not exists feature_override_until timestamptz;

comment on column public.sub_accounts.feature_plan_override is
  'Temporarily grants another plan''s features (grandfathering, trials, goodwill) until feature_override_until.';

-- Protect existing customers (runs once, at deploy).
update public.sub_accounts
   set feature_plan_override = 'professional', feature_override_until = now() + interval '12 months'
 where plan <> 'free' and status in ('active', 'trialing') and feature_plan_override is null;
update public.sub_accounts
   set feature_plan_override = 'business', feature_override_until = now() + interval '30 days'
 where plan = 'free' and status = 'active' and feature_plan_override is null;

-- The plan whose features a workspace gets right now.
create or replace function public.workspace_plan(p_sub_account text)
  returns text
  language sql stable security definer
  set search_path = public
as $$
  select case
           when sa.status in ('cancelled', 'suspended', 'pending_payment') then 'free'
           when sa.feature_plan_override is not null
                and (sa.feature_override_until is null or sa.feature_override_until > now())
                and coalesce((select o.sort_order from public.plan_configs o where o.id = sa.feature_plan_override), 0)
                    >= coalesce((select p.sort_order from public.plan_configs p where p.id = sa.plan), 0)
             then sa.feature_plan_override
           else sa.plan
         end
    from public.sub_accounts sa
   where sa.code = p_sub_account
$$;

create or replace function public.plan_has_feature(p_sub_account text, p_feature text)
  returns boolean
  language sql stable security definer
  set search_path = public
as $$
  select coalesce(
    (select p_feature = any(pc.feature_keys)
       from public.plan_configs pc
      where pc.id = public.workspace_plan(p_sub_account)),
    false)
$$;

-- What the signed-in user's workspace has (drives the UI).
create or replace function public.my_plan()
  returns jsonb
  language sql stable security definer
  set search_path = public
as $$
  select jsonb_build_object(
    'plan',            sa.plan,
    'effective_plan',  public.workspace_plan(sa.code),
    'features',        to_jsonb(coalesce(pc.feature_keys, '{}')),
    'retention_days',  coalesce(pc.retention_days, 7),
    'seats',           public.sub_account_max_seats(sa.code),
    'override_until',  case when public.workspace_plan(sa.code) = sa.feature_plan_override then sa.feature_override_until end
  )
    from public.sub_accounts sa
    left join public.plan_configs pc on pc.id = public.workspace_plan(sa.code)
   where sa.code = public.auth_user_sub_account()
$$;
revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;
grant execute on function public.plan_has_feature(text, text) to authenticated;
grant execute on function public.workspace_plan(text) to authenticated;

-- 3. Seats: what the workspace bought (paid) or the Free limit -------------
create or replace function public.sub_account_max_seats(p_sub_account text)
  returns int
  language sql security definer stable
as $$
  select coalesce(
    (select case
              when sa.status = 'cancelled' or sa.plan = 'free'
                then (select f.max_seats from public.plan_configs f where f.id = 'free')
              else greatest(coalesce(sa.seats, 0), coalesce(pc.included_users, 0))
            end
       from public.sub_accounts sa
       left join public.plan_configs pc on pc.id = sa.plan
      where sa.code = p_sub_account),
    5
  )
$$;

-- 4. Server-side enforcement ------------------------------------------------
-- Blocks writes by signed-in users when their workspace's plan lacks the
-- feature. Background jobs (no auth user) and Super-Admins are not blocked.
create or replace function public.enforce_plan_feature()
  returns trigger
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_feature text := tg_argv[0];
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_sub text;
begin
  if auth.uid() is null or public.auth_user_role() = 'Super-Admin' then
    return coalesce(new, old);
  end if;
  v_sub := v_row->>'sub_account';
  if v_sub is null and v_row ? 'user_id' then
    select sub_account into v_sub from public.users where id = (v_row->>'user_id')::uuid;
  end if;
  if v_sub is not null and not public.plan_has_feature(v_sub, v_feature) then
    raise exception 'This feature is not included in your plan. Upgrade in Settings → Subscription.'
      using errcode = 'P0001', hint = v_feature;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists shifts_plan_feature on public.shifts;
create trigger shifts_plan_feature before insert or update or delete on public.shifts
  for each row execute function public.enforce_plan_feature('roster');
drop trigger if exists shift_requests_plan_feature on public.shift_requests;
create trigger shift_requests_plan_feature before insert on public.shift_requests
  for each row execute function public.enforce_plan_feature('roster');
drop trigger if exists activity_intervals_plan_feature on public.activity_intervals;
create trigger activity_intervals_plan_feature before insert or update on public.activity_intervals
  for each row execute function public.enforce_plan_feature('activity');
drop trigger if exists idle_periods_plan_feature on public.idle_periods;
create trigger idle_periods_plan_feature before insert on public.idle_periods
  for each row execute function public.enforce_plan_feature('activity');
drop trigger if exists payroll_runs_plan_feature on public.payroll_runs;
create trigger payroll_runs_plan_feature before insert or update on public.payroll_runs
  for each row execute function public.enforce_plan_feature('payroll');

-- Late / no-show alerts only on plans with attendance_alerts.
create or replace function public.notify_shift_supervisors(p_user_id uuid, p_type text, p_message text)
  returns void
  language sql security definer
  set search_path = public
as $$
  insert into public.notifications (user_id, type, message, read)
  select distinct r.id, p_type, p_message, false
    from public.users u
    join public.users r on r.status = 'active' and r.id <> u.id
                       and (r.id = u.manager_id or (r.role = 'Admin' and r.sub_account = u.sub_account))
   where u.id = p_user_id
     and (p_type not in ('shift_late', 'shift_no_show')
          or public.plan_has_feature(u.sub_account, 'attendance_alerts'));
$$;
revoke all on function public.notify_shift_supervisors(uuid, text, text) from public, anon, authenticated;

create or replace function public.check_shift_attendance()
  returns integer
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_shift record;
  v_count integer := 0;
begin
  -- Reminder ~1 hour before start (roster plans).
  for v_shift in
    select s.id, s.user_id, s.start_at, s.title
      from public.shifts s join public.users u on u.id = s.user_id and u.status = 'active'
     where s.status = 'published' and s.reminder_sent_at is null
       and s.start_at between now() and now() + interval '60 minutes'
       and public.plan_has_feature(s.sub_account, 'roster')
  loop
    insert into public.notifications (user_id, type, message, read)
    values (v_shift.user_id, 'shift_reminder',
            format('Reminder: your %sshift starts in %s min.',
                   coalesce(v_shift.title || ' ', ''),
                   greatest(1, ceil(extract(epoch from (v_shift.start_at - now())) / 60))::int), false);
    update public.shifts set reminder_sent_at = now() where id = v_shift.id;
    v_count := v_count + 1;
  end loop;

  -- No-show: not clocked in by start + grace + 10 minutes (attendance-alert plans).
  for v_shift in
    select s.id, s.user_id, s.start_at, s.sub_account, u.name
      from public.shifts s
      join public.users u on u.id = s.user_id and u.status = 'active'
      left join public.sub_accounts sa on sa.code = s.sub_account
     where s.status = 'published' and s.no_show_alerted_at is null
       and s.start_at > now() - interval '6 hours'
       and now() > s.start_at + make_interval(mins => coalesce(sa.shift_late_grace_minutes, 5) + 10)
       and public.plan_has_feature(s.sub_account, 'attendance_alerts')
       and not exists (
         select 1 from public.time_logs tl
          where tl.user_id = s.user_id
            and tl.clock_in between s.start_at - interval '2 hours' and s.end_at)
       and not exists (
         select 1 from public.leave_requests lr
          where lr.user_id = s.user_id and lr.status = 'approved'
            and (s.start_at at time zone public.workspace_tz(s.sub_account))::date between lr.start_date and lr.end_date)
  loop
    insert into public.notifications (user_id, type, message, read)
    values (v_shift.user_id, 'shift_no_show',
            'You have not clocked in for your shift that has started. Clock in now or tell your manager.', false);
    perform public.notify_shift_supervisors(v_shift.user_id, 'shift_no_show',
      format('%s has not clocked in for their shift that started at %s.', v_shift.name,
             to_char(v_shift.start_at at time zone public.workspace_tz(v_shift.sub_account), 'HH24:MI')));
    update public.shifts set no_show_alerted_at = now() where id = v_shift.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public.check_shift_attendance() from public, anon, authenticated;

-- AI insights only on plans that include them (and the workspace opted in).
create or replace function public.dispatch_screenshot_insight()
  returns trigger
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_sub text;
  v_enabled boolean;
  v_secret text;
begin
  select u.sub_account, coalesce(sa.ai_screenshot_insights, false) into v_sub, v_enabled
    from public.users u join public.sub_accounts sa on sa.code = u.sub_account
   where u.id = new.user_id;
  if not coalesce(v_enabled, false) or not public.plan_has_feature(v_sub, 'ai_insights') then
    return new;
  end if;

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
revoke all on function public.dispatch_screenshot_insight() from public, anon, authenticated;

-- 5. Screenshot history by plan (older captures are hidden, not deleted) ---
create or replace function public.screenshot_within_retention(p_user_id uuid, p_taken_at timestamptz)
  returns boolean
  language sql stable security definer
  set search_path = public
as $$
  select p_taken_at >= now() - make_interval(days => coalesce(
    (select pc.retention_days
       from public.users u
       join public.plan_configs pc on pc.id = public.workspace_plan(u.sub_account)
      where u.id = p_user_id), 7))
$$;
grant execute on function public.screenshot_within_retention(uuid, timestamptz) to authenticated;

drop policy if exists "screenshots_select" on public.screenshots;
create policy "screenshots_select" on public.screenshots
  for select using (
    public.auth_user_role() = 'Super-Admin'
    or (
      public.screenshot_within_retention(user_id, "timestamp")
      and (
        user_id = public.auth_user_app_id()
        or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
        or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
      )
    )
  );

notify pgrst, 'reload schema';
