-- Shifts & rostering.
--
-- shifts          — a planned block of work for one person, or an OPEN shift
--                   (user_id null) anyone in the workspace can claim. Drafts
--                   are visible to Admins/Managers only until published.
-- shift_requests  — staff ask to claim an open shift, drop a shift, or swap
--                   it to a coworker; a Manager/Admin approves or rejects.
-- Attendance      — clocking in links the session to that person's shift and
--                   records how late they were; a 5-minute job sends shift
--                   reminders and no-show alerts.

alter table public.sub_accounts
  add column if not exists shift_late_grace_minutes int not null default 5
    check (shift_late_grace_minutes between 0 and 120);

create table if not exists public.shifts (
  id                   uuid primary key default gen_random_uuid(),
  sub_account          text not null references public.sub_accounts(code) on delete cascade,
  user_id              uuid references public.users(id) on delete set null,
  start_at             timestamptz not null,
  end_at               timestamptz not null,
  break_minutes        int  not null default 0 check (break_minutes between 0 and 240),
  title                text check (title is null or length(title) <= 80),
  location             text check (location is null or length(location) <= 120),
  notes                text check (notes is null or length(notes) <= 500),
  status               text not null default 'draft' check (status in ('draft', 'published')),
  created_by           uuid references public.users(id) on delete set null,
  reminder_sent_at     timestamptz,
  no_show_alerted_at   timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (end_at > start_at),
  check (end_at - start_at <= interval '24 hours')
);
create index if not exists shifts_sub_time_idx on public.shifts (sub_account, start_at);
create index if not exists shifts_user_time_idx on public.shifts (user_id, start_at);

alter table public.shifts enable row level security;
create policy shifts_deny_associates on public.shifts
  as restrictive for all to authenticated
  using (not (select public.is_associate()))
  with check (not (select public.is_associate()));

-- Everyone in the workspace sees the published roster (standard for rostering
-- apps, so staff know who they work with and can pick up open shifts);
-- drafts only Admins/Managers.
create policy "shifts_select" on public.shifts
  for select using (
    public.auth_user_role() = 'Super-Admin'
    or (sub_account = public.auth_user_sub_account()
        and (status = 'published'
             or user_id = public.auth_user_app_id()
             or public.auth_user_role() in ('Admin', 'Manager')))
  );

create policy "shifts_write" on public.shifts
  for all using (
    public.auth_user_role() = 'Super-Admin'
    or (public.auth_user_role() = 'Admin' and sub_account = public.auth_user_sub_account())
    or (public.auth_user_role() = 'Manager' and sub_account = public.auth_user_sub_account()
        and (user_id is null or user_id = public.auth_user_app_id() or public.is_in_caller_downline(user_id)))
  )
  with check (
    public.auth_user_role() = 'Super-Admin'
    or (public.auth_user_role() = 'Admin' and sub_account = public.auth_user_sub_account()
        and (user_id is null or public.same_sub_account_as_caller(user_id::text)))
    or (public.auth_user_role() = 'Manager' and sub_account = public.auth_user_sub_account()
        and (user_id is null or user_id = public.auth_user_app_id() or public.is_in_caller_downline(user_id)))
  );

create table if not exists public.shift_requests (
  id              uuid primary key default gen_random_uuid(),
  shift_id        uuid not null references public.shifts(id) on delete cascade,
  sub_account     text not null,
  requester_id    uuid not null references public.users(id) on delete cascade,
  type            text not null check (type in ('claim', 'drop', 'swap')),
  target_user_id  uuid references public.users(id) on delete cascade,
  note            text check (note is null or length(note) <= 300),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by      uuid references public.users(id) on delete set null,
  decided_at      timestamptz,
  created_at      timestamptz not null default now(),
  check (type <> 'swap' or target_user_id is not null)
);
create index if not exists shift_requests_sub_status_idx on public.shift_requests (sub_account, status);
create unique index if not exists shift_requests_one_pending
  on public.shift_requests (shift_id, requester_id) where status = 'pending';

alter table public.shift_requests enable row level security;
create policy shift_requests_deny_associates on public.shift_requests
  as restrictive for all to authenticated
  using (not (select public.is_associate()))
  with check (not (select public.is_associate()));
create policy "shift_requests_select" on public.shift_requests
  for select using (
    requester_id = public.auth_user_app_id()
    or target_user_id = public.auth_user_app_id()
    or public.auth_user_role() = 'Super-Admin'
    or (public.auth_user_role() = 'Admin' and sub_account = public.auth_user_sub_account())
    or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(requester_id))
  );
-- Writes only through the functions below.

alter table public.time_logs
  add column if not exists shift_id     uuid references public.shifts(id) on delete set null,
  add column if not exists late_minutes int;

-- A workspace's IANA timezone (validated), for human-readable times.
create or replace function public.workspace_tz(p_sub_account text)
  returns text
  language sql stable security definer
  set search_path = public
as $$
  select coalesce(
    (select z.name from public.sub_accounts sa join pg_timezone_names z on z.name = sa.timezone
      where sa.code = p_sub_account limit 1),
    'Asia/Singapore')
$$;
revoke all on function public.workspace_tz(text) from public, anon;

-- Notify a person's manager and every active Admin of their workspace.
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
   where u.id = p_user_id;
$$;
revoke all on function public.notify_shift_supervisors(uuid, text, text) from public, anon, authenticated;

-- Clock-in -> link to shift and record lateness ---------------------------
create or replace function public.link_time_log_to_shift()
  returns trigger
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
  v_grace int;
  v_late  int;
  v_name  text;
begin
  select s.* into v_shift from public.shifts s
   where s.user_id = new.user_id and s.status = 'published'
     and new.clock_in between s.start_at - interval '2 hours' and s.end_at
   order by abs(extract(epoch from (new.clock_in - s.start_at)))
   limit 1;
  if not found then return new; end if;

  -- A second session on the same shift (midnight rollover, or clocking in
  -- again after a break) is linked but never counted as a late arrival.
  if exists (select 1 from public.time_logs t where t.user_id = new.user_id and t.shift_id = v_shift.id) then
    new.shift_id := v_shift.id;
    new.late_minutes := 0;
    return new;
  end if;

  select coalesce(sa.shift_late_grace_minutes, 5), u.name into v_grace, v_name
    from public.users u left join public.sub_accounts sa on sa.code = u.sub_account
   where u.id = new.user_id;

  v_late := greatest(0, floor(extract(epoch from (new.clock_in - v_shift.start_at)) / 60)::int);
  new.shift_id := v_shift.id;
  new.late_minutes := case when v_late > v_grace then v_late else 0 end;

  if new.late_minutes > 0 then
    perform public.notify_shift_supervisors(new.user_id, 'shift_late',
      format('%s clocked in %s min late for their %s shift.', v_name, new.late_minutes,
             to_char(v_shift.start_at at time zone public.workspace_tz(v_shift.sub_account), 'HH24:MI')));
  end if;
  return new;
end;
$$;

drop trigger if exists time_logs_link_shift on public.time_logs;
create trigger time_logs_link_shift
  before insert on public.time_logs
  for each row execute function public.link_time_log_to_shift();

-- Publish drafts in a date range -------------------------------------------
create or replace function public.publish_shifts(p_from timestamptz, p_to timestamptz)
  returns int
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_role text := public.auth_user_role();
  v_sub  text := public.auth_user_sub_account();
  v_me   uuid := public.auth_user_app_id();
  v_count int;
begin
  if v_role not in ('Admin', 'Manager') then raise exception 'Only an Admin or Manager can publish the roster'; end if;

  with published as (
    update public.shifts s set status = 'published', updated_at = now()
     where s.sub_account = v_sub and s.status = 'draft'
       and s.start_at >= p_from and s.start_at < p_to
       and (v_role = 'Admin' or s.user_id is null or s.user_id = v_me or public.is_in_caller_downline(s.user_id))
    returning s.user_id
  ), per_user as (
    select user_id, count(*) as n from published where user_id is not null group by user_id
  ), notified as (
    insert into public.notifications (user_id, type, message, read)
    select user_id, 'shift_published',
           format('Your roster has been published: %s new shift%s. Open Roster to see them.', n, case when n = 1 then '' else 's' end),
           false
      from per_user
    returning 1
  )
  select count(*) into v_count from published;
  return v_count;
end;
$$;
revoke all on function public.publish_shifts(timestamptz, timestamptz) from public, anon;
grant execute on function public.publish_shifts(timestamptz, timestamptz) to authenticated;

-- Copy one week's shifts into another as drafts -----------------------------
create or replace function public.copy_week_shifts(p_from_week timestamptz, p_to_week timestamptz)
  returns int
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_role text := public.auth_user_role();
  v_sub  text := public.auth_user_sub_account();
  v_me   uuid := public.auth_user_app_id();
  v_shift interval := p_to_week - p_from_week;
  v_count int;
begin
  if v_role not in ('Admin', 'Manager') then raise exception 'Only an Admin or Manager can copy shifts'; end if;
  insert into public.shifts (sub_account, user_id, start_at, end_at, break_minutes, title, location, notes, status, created_by)
  select s.sub_account, s.user_id, s.start_at + v_shift, s.end_at + v_shift, s.break_minutes, s.title, s.location, s.notes, 'draft', v_me
    from public.shifts s
   where s.sub_account = v_sub
     and s.start_at >= p_from_week and s.start_at < p_from_week + interval '7 days'
     and (v_role = 'Admin' or s.user_id is null or s.user_id = v_me or public.is_in_caller_downline(s.user_id))
     and not exists (
       select 1 from public.shifts d
        where d.sub_account = s.sub_account and d.user_id is not distinct from s.user_id
          and d.start_at = s.start_at + v_shift)
  ;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.copy_week_shifts(timestamptz, timestamptz) from public, anon;
grant execute on function public.copy_week_shifts(timestamptz, timestamptz) to authenticated;

-- Staff: claim / drop / swap request ---------------------------------------
create or replace function public.request_shift_change(
  p_shift_id uuid, p_type text, p_target_user_id uuid default null, p_note text default null
) returns uuid
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_me    uuid := public.auth_user_app_id();
  v_sub   text := public.auth_user_sub_account();
  v_name  text;
  v_shift public.shifts%rowtype;
  v_id    uuid;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into v_shift from public.shifts where id = p_shift_id for update;
  if not found or v_shift.sub_account <> v_sub or v_shift.status <> 'published' then
    raise exception 'Shift not found';
  end if;
  if v_shift.start_at <= now() then raise exception 'This shift has already started'; end if;

  if p_type = 'claim' then
    if v_shift.user_id is not null then raise exception 'This shift is no longer open'; end if;
  elsif p_type in ('drop', 'swap') then
    if v_shift.user_id is distinct from v_me then raise exception 'You can only change your own shifts'; end if;
    if p_type = 'swap' and (p_target_user_id is null or p_target_user_id = v_me
        or not exists (select 1 from public.users where id = p_target_user_id and sub_account = v_sub and status = 'active')) then
      raise exception 'Choose an active coworker to swap with';
    end if;
  else
    raise exception 'Unknown request type';
  end if;

  insert into public.shift_requests (shift_id, sub_account, requester_id, type, target_user_id, note)
  values (p_shift_id, v_sub, v_me, p_type, case when p_type = 'swap' then p_target_user_id end,
          nullif(btrim(left(coalesce(p_note, ''), 300)), ''))
  returning id into v_id;

  select name into v_name from public.users where id = v_me;
  perform public.notify_shift_supervisors(v_me, 'shift_request',
    format('%s asked to %s a shift on %s. Review it in Roster.', v_name,
      case p_type when 'claim' then 'pick up' when 'drop' then 'drop' else 'swap' end,
      to_char(v_shift.start_at at time zone public.workspace_tz(v_shift.sub_account), 'DD Mon HH24:MI')));
  return v_id;
end;
$$;
revoke all on function public.request_shift_change(uuid, text, uuid, text) from public, anon;
grant execute on function public.request_shift_change(uuid, text, uuid, text) to authenticated;

-- Manager/Admin: approve or reject -----------------------------------------
create or replace function public.decide_shift_request(p_request_id uuid, p_approve boolean)
  returns void
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_role text := public.auth_user_role();
  v_sub  text := public.auth_user_sub_account();
  v_me   uuid := public.auth_user_app_id();
  v_req  public.shift_requests%rowtype;
  v_shift public.shifts%rowtype;
  v_new_owner uuid;
begin
  if v_role not in ('Admin', 'Manager') then raise exception 'Only an Admin or Manager can decide shift requests'; end if;
  select * into v_req from public.shift_requests where id = p_request_id for update;
  if not found or v_req.sub_account <> v_sub then raise exception 'Request not found'; end if;
  if v_req.status <> 'pending' then raise exception 'This request has already been decided'; end if;
  if v_role = 'Manager' and not public.is_in_caller_downline(v_req.requester_id) then
    raise exception 'This person is outside your team';
  end if;

  select * into v_shift from public.shifts where id = v_req.shift_id for update;

  if p_approve then
    v_new_owner := case v_req.type when 'claim' then v_req.requester_id
                                   when 'drop'  then null
                                   else v_req.target_user_id end;
    if v_req.type = 'claim' and v_shift.user_id is not null then
      raise exception 'Someone has already taken this shift';
    end if;
    if v_req.type in ('drop', 'swap') and v_shift.user_id is distinct from v_req.requester_id then
      raise exception 'The shift has changed since this request was made';
    end if;
    update public.shifts set user_id = v_new_owner, updated_at = now(),
           reminder_sent_at = null, no_show_alerted_at = null
     where id = v_shift.id;
    -- Other pending requests for the same shift are now moot.
    update public.shift_requests set status = 'cancelled', decided_at = now(), decided_by = v_me
     where shift_id = v_shift.id and status = 'pending' and id <> v_req.id;
  end if;

  update public.shift_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = v_me, decided_at = now()
   where id = v_req.id;

  insert into public.notifications (user_id, type, message, read)
  values (v_req.requester_id, 'shift_request_decided',
          format('Your request to %s the %s shift was %s.',
                 case v_req.type when 'claim' then 'pick up' when 'drop' then 'drop' else 'swap' end,
                 to_char(v_shift.start_at at time zone public.workspace_tz(v_shift.sub_account), 'DD Mon HH24:MI'),
                 case when p_approve then 'approved' else 'rejected' end), false);
  if p_approve and v_req.type = 'swap' then
    insert into public.notifications (user_id, type, message, read)
    values (v_req.target_user_id, 'shift_published',
            format('A shift on %s was swapped to you. Open Roster to see it.',
                   to_char(v_shift.start_at at time zone public.workspace_tz(v_shift.sub_account), 'DD Mon HH24:MI')), false);
  end if;
end;
$$;
revoke all on function public.decide_shift_request(uuid, boolean) from public, anon;
grant execute on function public.decide_shift_request(uuid, boolean) to authenticated;

-- Staff can withdraw their own pending request.
create or replace function public.cancel_shift_request(p_request_id uuid)
  returns void
  language sql security definer
  set search_path = public
as $$
  update public.shift_requests set status = 'cancelled', decided_at = now()
   where id = p_request_id and requester_id = public.auth_user_app_id() and status = 'pending';
$$;
revoke all on function public.cancel_shift_request(uuid) from public, anon;
grant execute on function public.cancel_shift_request(uuid) to authenticated;

-- Every 5 minutes: reminders and no-show alerts ------------------------------
create or replace function public.check_shift_attendance()
  returns integer
  language plpgsql security definer
  set search_path = public
as $$
declare
  v_shift record;
  v_count integer := 0;
begin
  -- Reminder ~1 hour before start.
  for v_shift in
    select s.id, s.user_id, s.start_at, s.title
      from public.shifts s join public.users u on u.id = s.user_id and u.status = 'active'
     where s.status = 'published' and s.reminder_sent_at is null
       and s.start_at between now() and now() + interval '60 minutes'
  loop
    insert into public.notifications (user_id, type, message, read)
    values (v_shift.user_id, 'shift_reminder',
            format('Reminder: your %sshift starts in %s min.',
                   coalesce(v_shift.title || ' ', ''),
                   greatest(1, ceil(extract(epoch from (v_shift.start_at - now())) / 60))::int), false);
    update public.shifts set reminder_sent_at = now() where id = v_shift.id;
    v_count := v_count + 1;
  end loop;

  -- No-show: not clocked in by start + grace + 10 minutes.
  for v_shift in
    select s.id, s.user_id, s.start_at, s.sub_account, u.name
      from public.shifts s
      join public.users u on u.id = s.user_id and u.status = 'active'
      left join public.sub_accounts sa on sa.code = s.sub_account
     where s.status = 'published' and s.no_show_alerted_at is null
       and s.start_at > now() - interval '6 hours'
       and now() > s.start_at + make_interval(mins => coalesce(sa.shift_late_grace_minutes, 5) + 10)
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

do $$
begin
  perform cron.unschedule('check-shift-attendance');
exception when others then
  null;
end;
$$;
select cron.schedule('check-shift-attendance', '*/5 * * * *', $$ select public.check_shift_attendance(); $$);

notify pgrst, 'reload schema';
