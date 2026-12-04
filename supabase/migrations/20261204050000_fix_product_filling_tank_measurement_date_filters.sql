-- Match shop-tank reconciliation: a post-measurement flow counts only
-- when its business date is after the measurement date, or it was recorded
-- later on the same local Pakistan date. This prevents backdated entries
-- entered after a measurement from being incorrectly added to current stock.
create or replace view public.product_filling_water_tank_current_balance
with (security_invoker = true) as
with latest as (
  select m.*
  from public.water_tank_measurements m
  where m.tank_code = 'product_filling'
  order by m.measured_at desc, m.id desc
  limit 1
),
baseline as (
  select
    (select l.id from latest l) as measurement_id,
    (select l.measured_at from latest l) as measured_at,
    (select l.measured_litres from latest l) as measured_litres,
    (select l.ledger_litres from latest l) as ledger_litres,
    (select l.variance_litres from latest l) as variance_litres,
    (select l.measurement_method from latest l) as measurement_method,
    (select l.note from latest l) as note,
    coalesce(
      (select l.measured_litres from latest l),
      coalesce((select sum(t.tanker_count * 1000) from public.water_tanker_purchases t where t.water_use='product_filling'),0)
      + coalesce((select sum(o.litres) from public.water_opening_stock o where o.water_use='product_filling'),0)
      - coalesce((select sum(case when p.product_type='500ml' then p.quantity*12 when p.product_type='1.5L' then p.quantity*18 else 0 end)
                  from public.production p where p.product_type in ('500ml','1.5L')),0)
    ) as baseline_litres
),
flows as (
  select
    coalesce((select sum(t.tanker_count * 1000)
      from public.water_tanker_purchases t cross join baseline b
      where b.measured_at is not null and t.water_use='product_filling'
        and (t.purchase_date > (b.measured_at at time zone 'Asia/Karachi')::date
          or (t.purchase_date = (b.measured_at at time zone 'Asia/Karachi')::date and t.created_at>b.measured_at))),0)
    + coalesce((select sum(o.litres)
      from public.water_opening_stock o cross join baseline b
      where b.measured_at is not null and o.water_use='product_filling'
        and (o.as_of_date > (b.measured_at at time zone 'Asia/Karachi')::date
          or (o.as_of_date = (b.measured_at at time zone 'Asia/Karachi')::date and o.created_at>b.measured_at))),0) as inflow_litres,
    coalesce((select sum(case when p.product_type='500ml' then p.quantity*12 when p.product_type='1.5L' then p.quantity*18 else 0 end)
      from public.production p cross join baseline b
      where b.measured_at is not null and p.product_type in ('500ml','1.5L')
        and (p.production_date > (b.measured_at at time zone 'Asia/Karachi')::date
          or (p.production_date = (b.measured_at at time zone 'Asia/Karachi')::date and p.created_at>b.measured_at))),0) as outflow_litres
)
select
  b.measurement_id,b.measured_at,b.measured_litres,b.ledger_litres,b.variance_litres,
  f.inflow_litres,f.outflow_litres,
  b.baseline_litres + f.inflow_litres - f.outflow_litres as current_balance_litres,
  b.measurement_method,b.note
from baseline b cross join flows f;

grant select on public.product_filling_water_tank_current_balance to authenticated;