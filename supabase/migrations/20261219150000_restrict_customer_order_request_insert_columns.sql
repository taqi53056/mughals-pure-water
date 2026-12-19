begin;

-- Customers may submit only request fields. Administrative metadata and timestamps
-- remain database-controlled; RLS still scopes inserts to the authenticated customer.
revoke insert on table public.customer_order_requests from authenticated;

grant insert (
  id,
  customer_id,
  product_code,
  bottles_requested,
  empty_bottles_expected,
  requested_delivery_date,
  delivery_address,
  customer_note,
  status
) on table public.customer_order_requests to authenticated;

commit;
