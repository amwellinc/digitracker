-- Optional Admin-only base (accounting) currency amount when a generated
-- payroll is marked paid.
--
-- mark_payroll_run_paid already records the payment and creates the linked
-- payroll_entries row in one transaction. It now also accepts an optional
-- base currency + amount and stores it in payroll_entry_base_amounts (see
-- 20261211100000) in that same transaction. Only Admins and Super-Admins may
-- pass one; the function is SECURITY DEFINER, so it enforces that itself.
--
-- The signature changes, so the old 3-argument version is dropped first;
-- otherwise PostgREST would see two overloads.

drop function if exists public.mark_payroll_run_paid(uuid, text, text);

create or replace function public.mark_payroll_run_paid(
  p_run_id uuid,
  p_payment_mode text,
  p_payment_reference text default null,
  p_base_currency text default null,
  p_base_amount numeric default null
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
  v_entry_id uuid;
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
  -- Base (accounting) currency amount: optional, Admin-only, never shown to staff.
  if p_base_amount is not null then
    if v_role not in ('Admin', 'Super-Admin') then
      raise exception 'Only an Admin can record a base currency amount';
    end if;
    if p_base_amount <= 0 then
      raise exception 'Base amount must be greater than zero';
    end if;
    if p_base_currency is null or p_base_currency !~ '^[A-Z]{3}$' then
      raise exception 'Choose a valid base currency';
    end if;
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
  )
  returning id into v_entry_id;

  if p_base_amount is not null then
    insert into public.payroll_entry_base_amounts (entry_id, base_currency, base_amount, created_by)
    values (v_entry_id, p_base_currency, round(p_base_amount, 2), v_actor);
  end if;

  return to_jsonb(v_run);
end;
$$;

revoke all on function public.mark_payroll_run_paid(uuid, text, text, text, numeric) from public;
grant execute on function public.mark_payroll_run_paid(uuid, text, text, text, numeric) to authenticated;

notify pgrst, 'reload schema';
