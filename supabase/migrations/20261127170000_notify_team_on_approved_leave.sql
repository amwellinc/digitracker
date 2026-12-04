create or replace function public.notify_team_on_approved_leave()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_applicant record;
  v_leave_label text;
  v_message text;
  v_action text := 'approved';
begin
  if new.status <> 'approved' then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'approved'
       and old.user_id is not distinct from new.user_id
       and old.type is not distinct from new.type
       and old.start_date is not distinct from new.start_date
       and old.end_date is not distinct from new.end_date
       and old.hours is not distinct from new.hours then
      return new;
    end if;
    if old.status = 'approved' then
      v_action := 'updated';
    end if;
  end if;

  select id, name, sub_account, department_id, manager_id
    into v_applicant
    from public.users
   where id = new.user_id
     and status = 'active';
  if not found then
    return new;
  end if;

  if new.type = 'Time-off' and new.hours is not null then
    v_leave_label := format('%s hours of Time-off', new.hours);
  else
    v_leave_label := format('%s leave', new.type);
  end if;

  if v_action = 'updated' then
    v_message := format(
      '%s''s approved request for %s was updated (%s to %s).',
      v_applicant.name,
      v_leave_label,
      new.start_date,
      new.end_date
    );
  else
    v_message := format(
      '%s''s request for %s (%s to %s) was approved.',
      v_applicant.name,
      v_leave_label,
      new.start_date,
      new.end_date
    );
  end if;

  with recursive manager_team(user_id, depth) as (
    select u.id, 1
      from public.users u
     where v_applicant.manager_id is not null
       and u.manager_id = v_applicant.manager_id
    union all
    select child.id, manager_team.depth + 1
      from public.users child
      join manager_team on child.manager_id = manager_team.user_id
     where manager_team.depth < 20
  )
  insert into public.notifications (user_id, type, message, read)
  select distinct
    coworker.id,
    'leave_approved',
    v_message,
    false
  from public.users coworker
  left join manager_team on manager_team.user_id = coworker.id
  where coworker.status = 'active'
    and coworker.sub_account = v_applicant.sub_account
    and coworker.id <> v_applicant.id
    and (
      manager_team.user_id is not null
      or coworker.id = v_applicant.manager_id
      or (
        v_applicant.department_id is not null
        and (
          coworker.department_id = v_applicant.department_id
          or exists (
            select 1
              from public.department_managers dm
             where dm.department_id = v_applicant.department_id
               and dm.manager_id = coworker.id
          )
        )
      )
    );

  return new;
end;
$$;

drop trigger if exists notify_team_on_approved_leave on public.leave_requests;
create trigger notify_team_on_approved_leave
  after insert or update on public.leave_requests
  for each row
  execute function public.notify_team_on_approved_leave();

revoke all on function public.notify_team_on_approved_leave() from public, anon, authenticated;

notify pgrst, 'reload schema';
