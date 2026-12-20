-- Cover the reviewed_by foreign key on customer_order_requests.
-- This avoids table scans when referenced auth users are updated or deleted.
create index if not exists customer_order_requests_reviewed_by_idx
  on public.customer_order_requests (reviewed_by);
