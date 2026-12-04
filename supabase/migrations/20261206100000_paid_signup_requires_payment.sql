-- Paid sign-ups must not get access before Stripe confirms payment.
--
-- Problem: provision-subscription created the workspace as active/trialing
-- and emailed the account invite BEFORE redirecting to Stripe Checkout, so
-- closing or skipping the Stripe page still produced a working account.
--
-- Fix: a paid sign-up is now created as 'pending_payment' on users,
-- sub_accounts and subscriptions. Because auth_user_app_id/role/sub_account
-- (migration 027) only resolve for status = 'active', a pending user is
-- locked out of every RLS-protected table. The stripe-webhook activates the
-- account and sends the invite only after checkout.session.completed.

do $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
      from pg_constraint c
     where c.contype = 'c'
       and c.conrelid in ('public.users'::regclass, 'public.sub_accounts'::regclass, 'public.subscriptions'::regclass)
       and pg_get_constraintdef(c.oid) ilike '%status%'
       and pg_get_constraintdef(c.oid) not ilike '%payment_status%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end;
$$;

alter table public.users
  add constraint users_status_check
  check (status in ('active', 'suspended', 'pending_payment'));

alter table public.sub_accounts
  add constraint sub_accounts_status_check
  check (status in ('active', 'trialing', 'cancelled', 'suspended', 'pending_payment'));

alter table public.subscriptions
  add constraint subscriptions_status_check
  check (status in ('active', 'cancelled', 'trialing', 'pending_payment'));

notify pgrst, 'reload schema';
