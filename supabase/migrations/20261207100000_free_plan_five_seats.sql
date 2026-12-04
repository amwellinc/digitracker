-- Free plan now allows 5 users (was 3).
--
-- plan_configs.free.max_seats was already changed to 5 in Plans & Pricing,
-- and seat enforcement (sub_account_max_seats) reads that live. But the
-- seat count copied onto each existing Free workspace (sub_accounts.seats,
-- subscriptions.seats) still said 3, so Super-Admin lists and the
-- workspace's Subscription tab showed the old limit. Defaults and the
-- enforcement fallback also still assumed 3.

update public.plan_configs set max_seats = 5 where id = 'free' and max_seats < 5;

update public.sub_accounts  set seats = 5 where plan = 'free' and seats < 5;
update public.subscriptions set seats = 5 where plan = 'free' and seats < 5;

alter table public.sub_accounts alter column seats     set default 5;
alter table public.plan_configs alter column max_seats set default 5;

-- Fallback when a workspace has no matching plan row: the Free limit.
create or replace function public.sub_account_max_seats(p_sub_account text)
  returns int
  language sql security definer stable
as $$
  select coalesce(
    (select pc.max_seats
       from public.sub_accounts sa
       join public.plan_configs pc on pc.id = sa.plan
      where sa.code = p_sub_account),
    5
  )
$$;

notify pgrst, 'reload schema';
