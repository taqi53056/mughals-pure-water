create or replace view public.store_credit_sale_balances
with (security_invoker = true)
as
select
  ps.id as sale_id,
  ps.credit_store_id as store_id,
  s.store_name,
  ps.sale_date,
  ps.product_type,
  ps.quantity,
  ps.unit,
  ps.total_amount,
  coalesce(sum(cp.amount),0)::numeric(14,2) as amount_paid,
  greatest(ps.total_amount-coalesce(sum(cp.amount),0),0)::numeric(14,2) as balance_due,
  coalesce(ps.credit_due_date,ps.sale_date+s.credit_due_days) as credit_due_date,
  greatest(((now() at time zone 'Asia/Karachi')::date)-coalesce(ps.credit_due_date,ps.sale_date+s.credit_due_days),0) as days_overdue
from public.product_sales ps
join public.business_stores s on s.id=ps.credit_store_id
left join public.store_credit_payments cp on cp.sale_id=ps.id
where ps.payment_method='credit'
group by ps.id,s.id;

create or replace view public.business_store_credit_balances
with (security_invoker = true)
as
select
  s.id as store_id,
  s.store_name,
  s.mobile,
  s.address,
  s.is_active,
  s.credit_approved,
  coalesce(sum(b.balance_due),0)::numeric(14,2) as balance_due,
  s.credit_limit,
  s.credit_due_days,
  greatest(s.credit_limit-coalesce(sum(b.balance_due),0),0)::numeric(14,2) as available_credit,
  coalesce(sum(b.balance_due) filter(where b.credit_due_date<((now() at time zone 'Asia/Karachi')::date)),0)::numeric(14,2) as overdue_balance,
  min(b.credit_due_date) filter(where b.balance_due>0) as oldest_due_date
from public.business_stores s
left join public.store_credit_sale_balances b on b.store_id=s.id
group by s.id;
