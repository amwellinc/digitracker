-- Currency-price annual values were seeded as discounted monthly rates, but
-- the UI labels them per year and Stripe charges them once per year. Convert
-- only untouched seed rows so Super-Admin-customized prices are preserved.
with seeded(plan_id, currency_code, price_monthly, price_annual) as (
  values
    ('basic','USD',19.90,15.90),        ('business','USD',39.90,31.90),        ('professional','USD',99.90,79.90),
    ('basic','SGD',26.90,21.90),        ('business','SGD',53.90,42.90),        ('professional','SGD',134.90,107.90),
    ('basic','INR',1650,1320),           ('business','INR',3310,2650),           ('professional','INR',8290,6630),
    ('basic','MYR',93.90,74.90),         ('business','MYR',187.90,150.90),       ('professional','MYR',469.90,375.90),
    ('basic','PHP',1115,890),            ('business','PHP',2235,1790),           ('professional','PHP',5595,4475),
    ('basic','AUD',30.90,24.90),          ('business','AUD',61.90,49.90),         ('professional','AUD',154.90,123.90),
    ('basic','GBP',15.90,12.90),         ('business','GBP',31.90,25.90),         ('professional','GBP',79.90,63.90),
    ('basic','AED',73.90,59.90),         ('business','AED',147.90,118.90),       ('professional','AED',369.90,295.90),
    ('basic','IDR',315000,252000),       ('business','IDR',630000,504000),       ('professional','IDR',1575000,1260000),
    ('basic','THB',720,576),             ('business','THB',1440,1150),            ('professional','THB',3600,2880),
    ('basic','JPY',2990,2390),           ('business','JPY',5990,4790),            ('professional','JPY',14990,11990)
)
update public.plan_currency_pricing pricing
   set price_annual = seeded.price_annual * 12,
       updated_at = now()
  from seeded
 where pricing.plan_id = seeded.plan_id
   and pricing.currency_code = seeded.currency_code
   and pricing.price_monthly = seeded.price_monthly
   and pricing.price_annual = seeded.price_annual;

notify pgrst, 'reload schema';
