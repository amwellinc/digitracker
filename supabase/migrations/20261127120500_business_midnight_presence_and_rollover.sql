alter table public.time_logs
  add column if not exists lunch_minutes integer not null default 0,
  add column if not exists lunch_started_at timestamptz;

update public.time_logs
   set lunch_started_at = coalesce(last_seen_at, clock_in)
 where status = 'lunch'
   and lunch_started_at is null;

create or replace function public.rollover_business_midnight_time_logs()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_log record;
  v_today date;
  v_midnight timestamptz;
  v_clock_out timestamptz;
  v_lunch_start timestamptz;
  v_total_minutes integer;
  v_should_rollover boolean;
begin
  for v_log in
    select
      tl.id,
      tl.user_id,
      tl.date,
      tl.clock_in,
      tl.status,
      tl.last_seen_at,
      tl.last_activity_at,
      tl.lunch_minutes,
      tl.lunch_started_at,
      coalesce(
        (select pgtz.name from pg_timezone_names pgtz where pgtz.name = sa.timezone),
        'Asia/Singapore'
      ) as timezone
    from public.time_logs tl
    join public.users u on u.id = tl.user_id
    left join public.sub_accounts sa on sa.code = u.sub_account
    where tl.status in ('working', 'lunch')
    order by tl.user_id, tl.date desc, tl.clock_in desc
  loop
    v_today := (clock_timestamp() at time zone v_log.timezone)::date;
    if v_log.date >= v_today then
      continue;
    end if;

    v_midnight := (v_log.date + 1)::timestamp at time zone v_log.timezone;
    v_should_rollover :=
      v_log.date = v_today - 1
      and coalesce(v_log.last_seen_at, v_log.clock_in) >= v_midnight - interval '20 minutes'
      and coalesce(v_log.last_seen_at, v_log.clock_in) <= clock_timestamp();
    v_clock_out := greatest(case
      when v_should_rollover then v_midnight
      else least(coalesce(v_log.last_seen_at, v_log.clock_in), clock_timestamp())
    end, v_log.clock_in);
    v_lunch_start := v_log.lunch_started_at;
    if v_log.status = 'lunch' and v_lunch_start is null then
      v_lunch_start := v_log.last_seen_at;
    end if;
    v_total_minutes := greatest(
      0,
      round(extract(epoch from (v_clock_out - v_log.clock_in)) / 60)::integer
      - coalesce(v_log.lunch_minutes, 0)
      - case
          when v_log.status = 'lunch' and v_lunch_start is not null
            then round(extract(epoch from (
              v_clock_out - greatest(v_log.clock_in, least(v_lunch_start, v_clock_out))
            )) / 60)::integer
          else 0
        end
    );

    update public.time_logs
       set clock_out = v_clock_out,
           status = 'clocked_out',
           total_minutes = v_total_minutes
     where id = v_log.id
       and status in ('working', 'lunch');
    if not found or not v_should_rollover then
      continue;
    end if;

    insert into public.time_logs (
      user_id, date, clock_in, status, total_minutes, lunch_minutes,
      last_seen_at, last_activity_at, lunch_started_at
    )
    values (
      v_log.user_id,
      v_today,
      v_midnight,
      v_log.status,
      0,
      0,
      v_log.last_seen_at,
      v_log.last_activity_at,
      case when v_log.status = 'lunch' then v_midnight else null end
    )
    on conflict (user_id, date) where status in ('working', 'lunch') do nothing;
  end loop;
end;
$$;

revoke all on function public.rollover_business_midnight_time_logs() from public, anon, authenticated;
grant execute on function public.rollover_business_midnight_time_logs() to postgres;

select cron.unschedule('rollover-business-midnight-time-logs')
  from cron.job
 where jobname = 'rollover-business-midnight-time-logs';

select cron.schedule(
  'rollover-business-midnight-time-logs',
  '* * * * *',
  'select public.rollover_business_midnight_time_logs();'
);

drop function if exists public.get_project_member_status(uuid);

create function public.get_project_member_status(p_project_id uuid)
  returns table (
    user_id          uuid,
    name             text,
    profile_image    text,
    role             text,
    status           text,
    last_activity_at timestamptz,
    last_seen_at     timestamptz
  )
  language sql
  security definer
  stable
  set search_path = public, pg_temp
as $$
  select distinct on (u.id)
    u.id, u.name, u.profile_image, u.role, tl.status, tl.last_activity_at, tl.last_seen_at
  from public.project_members pm
  join public.users u on u.id = pm.user_id
  left join public.time_logs tl
    on tl.user_id = u.id
    and tl.status in ('working', 'lunch')
    and tl.clock_in > now() - interval '24 hours'
  where pm.project_id = p_project_id
    and public.is_project_member(p_project_id)
  order by u.id, tl.clock_in desc nulls last
$$;

grant execute on function public.get_project_member_status(uuid) to authenticated;

notify pgrst, 'reload schema';
