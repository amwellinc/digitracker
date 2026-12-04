-- Track manual payment confirmation separately from payroll calculation.
-- Existing payroll runs stay unpaid; no payslip emails are sent retroactively.
alter table public.payroll_runs
  add column payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'paid')),
  add column paid_at timestamptz,
  add column paid_by uuid references public.users(id) on delete set null,
  add column payment_mode text,
  add column payment_reference text,
  add column payslip_sent_at timestamptz,
  add constraint payroll_runs_paid_details_check check (
    (
      payment_status = 'unpaid'
      and paid_at is null
      and paid_by is null
      and payment_mode is null
      and payment_reference is null
      and payslip_sent_at is null
    )
    or (
      payment_status = 'paid'
      and paid_at is not null
      and payment_mode is not null
    )
  ),
  add constraint payroll_runs_payslip_sent_check check (
    payslip_sent_at is null or payment_status = 'paid'
  );

alter table public.payroll_entries
  add column payroll_run_id uuid references public.payroll_runs(id) on delete set null;

create unique index payroll_entries_payroll_run_idx
  on public.payroll_entries (payroll_run_id)
  where payroll_run_id is not null;

-- A linked payment row is only created by mark_payroll_run_paid; client writes
-- remain limited to the existing manual-ledger workflow.
drop policy if exists "payroll_entries_insert" on public.payroll_entries;
create policy "payroll_entries_insert" on public.payroll_entries
  for insert with check (
    payroll_run_id is null
    and (
      public.auth_user_role() = 'Super-Admin'
      or (
        public.auth_user_role() = 'Admin'
        and public.same_sub_account_as_caller(user_id::text)
        and public.target_user_is_active(user_id)
      )
      or (
        public.auth_user_role() = 'Manager'
        and public.is_in_caller_downline(user_id)
        and public.target_user_is_active(user_id)
      )
    )
  );

drop policy if exists "payroll_entries_delete" on public.payroll_entries;
create policy "payroll_entries_delete" on public.payroll_entries
  for delete using (
    payroll_run_id is null
    and (
      public.auth_user_role() = 'Super-Admin'
      or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
      or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
    )
  );

-- A finalized payroll run is an accounting record: app users may not edit or
-- delete it after payment. The service role can still stamp email delivery.
drop policy if exists "payroll_runs_insert" on public.payroll_runs;
create policy "payroll_runs_insert" on public.payroll_runs
  for insert with check (
    payment_status = 'unpaid'
    and paid_at is null
    and paid_by is null
    and payment_mode is null
    and payment_reference is null
    and payslip_sent_at is null
    and created_by = public.auth_user_app_id()
    and (
      public.auth_user_role() = 'Super-Admin'
      or (
        public.auth_user_role() = 'Admin'
        and public.same_sub_account_as_caller(user_id::text)
        and public.target_user_is_active(user_id)
      )
      or (
        public.auth_user_role() = 'Manager'
        and public.is_in_caller_downline(user_id)
        and public.target_user_is_active(user_id)
      )
    )
  );

drop policy if exists "payroll_runs_update" on public.payroll_runs;
create policy "payroll_runs_update" on public.payroll_runs
  for update using (
    payment_status = 'unpaid'
    and (
      public.auth_user_role() = 'Super-Admin'
      or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
      or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
    )
  )
  with check (
    (
      public.auth_user_role() = 'Super-Admin'
      or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
      or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
    )
    and payment_status = 'unpaid'
    and paid_at is null
    and paid_by is null
    and payment_mode is null
    and payment_reference is null
    and payslip_sent_at is null
  );

drop policy if exists "payroll_runs_delete" on public.payroll_runs;
create policy "payroll_runs_delete" on public.payroll_runs
  for delete using (
    payment_status = 'unpaid'
    and (
      public.auth_user_role() = 'Super-Admin'
      or (public.auth_user_role() = 'Admin' and public.same_sub_account_as_caller(user_id::text))
      or (public.auth_user_role() = 'Manager' and public.is_in_caller_downline(user_id))
    )
  );

-- Record the confirmation and corresponding ledger entry atomically. The
-- routine performs its own role/scope checks because SECURITY DEFINER bypasses
-- table RLS for the two writes.
create or replace function public.mark_payroll_run_paid(
  p_run_id uuid,
  p_payment_mode text,
  p_payment_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run public.payroll_runs%rowtype;
  v_role text := public.auth_user_role();
  v_actor uuid := public.auth_user_app_id();
begin
  if v_role not in ('Admin', 'Manager', 'Super-Admin') or v_actor is null then
    raise exception 'Only an active Admin or Manager can record payroll payment';
  end if;
  if p_payment_mode is null or p_payment_mode not in (
    'Bank Transfer', 'Cash', 'Cheque', 'PayNow', 'FAST', 'NEFT',
    'RTGS', 'Wise Transfer', 'Crypto', 'Other'
  ) then
    raise exception 'Select a valid payment method';
  end if;
  if p_payment_reference is not null and length(p_payment_reference) > 120 then
    raise exception 'Payment reference must be 120 characters or fewer';
  end if;

  select * into v_run
    from public.payroll_runs
   where id = p_run_id
   for update;
  if not found then
    raise exception 'Payroll record not found';
  end if;
  if v_run.payment_status <> 'unpaid' then
    raise exception 'Payroll record has already been paid';
  end if;
  if v_run.net_pay <= 0 then
    raise exception 'Net pay must be greater than zero to record payment';
  end if;
  if v_role = 'Admin' and not public.same_sub_account_as_caller(v_run.user_id::text) then
    raise exception 'Access denied: workspace mismatch';
  end if;
  if v_role = 'Manager' and not public.is_in_caller_downline(v_run.user_id) then
    raise exception 'Access denied: employee is outside your team';
  end if;
  if not exists (
    select 1 from public.users
     where id = v_actor and status = 'active'
  ) then
    raise exception 'Active caller not found';
  end if;

  update public.payroll_runs
     set payment_status = 'paid',
         paid_at = now(),
         paid_by = v_actor,
         payment_mode = p_payment_mode,
         payment_reference = nullif(btrim(p_payment_reference), ''),
         updated_at = now()
   where id = p_run_id
   returning * into v_run;

  insert into public.payroll_entries (
    user_id, payment_date, description, amount, currency, payment_mode,
    created_by, payroll_run_id
  ) values (
    v_run.user_id, v_run.payment_date,
    'Payroll net pay (PAY-' || upper(left(v_run.id::text, 8)) || ')',
    v_run.net_pay, v_run.currency, p_payment_mode, v_actor, v_run.id
  );

  return to_jsonb(v_run);
end;
$$;

revoke all on function public.mark_payroll_run_paid(uuid, text, text) from public;
grant execute on function public.mark_payroll_run_paid(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
