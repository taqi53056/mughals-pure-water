-- Retire the one-time legacy shop directory. Historical sales keep their original store_id links.
-- Only zero-balance stores with no credit-sale history are deactivated.
update public.business_stores s
set is_active = false
where s.is_active = true
  and coalesce((select b.balance_due from public.business_store_credit_balances b where b.store_id=s.id),0)=0
  and not exists (
    select 1 from public.product_sales ps
    where ps.credit_store_id=s.id and ps.payment_method='credit'
  )
  and not exists (
    select 1 from public.store_credit_payments cp
    join public.product_sales ps on ps.id=cp.sale_id
    where coalesce(ps.credit_store_id,ps.store_id)=s.id
  );