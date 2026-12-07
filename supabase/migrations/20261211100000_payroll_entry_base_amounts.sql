-- Base (accounting) currency amount for manual payroll entries -- Admin only
--
-- A payroll entry records what the employee was paid, in their currency
-- (e.g. INR 38,000). The business keeps its books in a base currency, so the
-- Admin can also record what that payment actually cost in it (e.g. SGD
-- 523.90).
--
-- This lives in its own table, not as columns on payroll_entries, because
-- employees can read their own payroll_entries rows. Every policy below
-- grants access only to Admins of the employee's workspace and to
-- Super-Admins: never to the employee and never to Managers.

create table if not exists public.payroll_entry_base_amounts (
  entry_id      uuid primary key references public.payroll_entries(id) on delete cascade,
  base_currency text not null,
  base_amount   numeric not null check (base_amount > 0),
  created_by    uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now()
);

alter table public.payroll_entry_base_amounts enable row level security;

drop policy if exists "payroll_entry_base_amounts_select" on public.payroll_entry_base_amounts;
drop policy if exists "payroll_entry_base_amounts_insert" on public.payroll_entry_base_amounts;
drop policy if exists "payroll_entry_base_amounts_update" on public.payroll_entry_base_amounts;
drop policy if exists "payroll_entry_base_amounts_delete" on public.payroll_entry_base_amounts;
drop policy if exists payroll_entry_base_amounts_deny_associates on public.payroll_entry_base_amounts;

create policy payroll_entry_base_amounts_deny_associates on public.payroll_entry_base_amounts
  as restrictive for all to authenticated
  using (not (select public.is_associate()))
  with check (not (select public.is_associate()));

create policy "payroll_entry_base_amounts_select" on public.payroll_entry_base_amounts
  for select using (
    public.auth_user_role() = 'Super-Admin'
    or (
      public.auth_user_role() = 'Admin'
      and exists (
        select 1 from public.payroll_entries e
         where e.id = entry_id and public.same_sub_account_as_caller(e.user_id::text)
      )
    )
  );

create policy "payroll_entry_base_amounts_insert" on public.payroll_entry_base_amounts
  for insert with check (
    public.auth_user_role() = 'Super-Admin'
    or (
      public.auth_user_role() = 'Admin'
      and exists (
        select 1 from public.payroll_entries e
         where e.id = entry_id and public.same_sub_account_as_caller(e.user_id::text)
      )
    )
  );

create policy "payroll_entry_base_amounts_update" on public.payroll_entry_base_amounts
  for update using (
    public.auth_user_role() = 'Super-Admin'
    or (
      public.auth_user_role() = 'Admin'
      and exists (
        select 1 from public.payroll_entries e
         where e.id = entry_id and public.same_sub_account_as_caller(e.user_id::text)
      )
    )
  );

create policy "payroll_entry_base_amounts_delete" on public.payroll_entry_base_amounts
  for delete using (
    public.auth_user_role() = 'Super-Admin'
    or (
      public.auth_user_role() = 'Admin'
      and exists (
        select 1 from public.payroll_entries e
         where e.id = entry_id and public.same_sub_account_as_caller(e.user_id::text)
      )
    )
  );

notify pgrst, 'reload schema';
