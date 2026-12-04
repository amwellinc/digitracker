-- Align the sign-up page and Stripe checkout with the public marketing site
-- (digitracker.digi5y.co): Free $0 / Standard $29 / Business $59 /
-- Professional $299 per month, annual = 20% off, stored as full-year totals
-- (annual per-month price rounded to a whole unit, x12).
--
-- plan_currency_pricing rows win over plan_configs on both the sign-up page
-- and in create-checkout, so every currency row is rewritten here. Non-USD
-- prices are scaled by the same ratio as the USD change and rounded
-- (whole units; INR/JPY/PHP/THB to 10; IDR to 1,000).
-- Plan ids stay the same ('basic' is shown as "Standard") so existing
-- subscriptions, entitlements and links keep working.

update public.plan_configs set name = 'Standard', price_monthly = 29,  price_annual = 276,  updated_at = now() where id = 'basic';
update public.plan_configs set                    price_monthly = 59,  price_annual = 564,  updated_at = now() where id = 'business';
update public.plan_configs set                    price_monthly = 299, price_annual = 2868, updated_at = now() where id = 'professional';

insert into public.plan_currency_pricing (plan_id, currency_code, price_monthly, price_annual)
values
    ('basic','AED',108,1032),
    ('business','AED',219,2100),
    ('professional','AED',1107,10632),
    ('basic','AUD',45,432),
    ('business','AUD',92,888),
    ('professional','AUD',464,4452),
    ('basic','GBP',23,216),
    ('business','GBP',47,456),
    ('professional','GBP',239,2292),
    ('basic','IDR',459000,4404000),
    ('business','IDR',932000,8952000),
    ('professional','IDR',4714000,45252000),
    ('basic','INR',2400,23040),
    ('business','INR',4890,46920),
    ('professional','INR',24810,238200),
    ('basic','JPY',4360,41880),
    ('business','JPY',8860,85080),
    ('professional','JPY',44860,430680),
    ('basic','MYR',137,1320),
    ('business','MYR',278,2664),
    ('professional','MYR',1406,13500),
    ('basic','PHP',1620,15600),
    ('business','PHP',3300,31680),
    ('professional','PHP',16750,160800),
    ('basic','SGD',39,372),
    ('business','SGD',80,768),
    ('professional','SGD',404,3876),
    ('basic','THB',1050,10080),
    ('business','THB',2130,20400),
    ('professional','THB',10770,103440),
    ('basic','USD',29,276),
    ('business','USD',59,564),
    ('professional','USD',299,2868)
on conflict (plan_id, currency_code) do update
   set price_monthly = excluded.price_monthly,
       price_annual  = excluded.price_annual,
       updated_at    = now();

notify pgrst, 'reload schema';
