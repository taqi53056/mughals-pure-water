-- Keep the customer notification stream limited by the table's existing RLS policies.
-- The authenticated customer subscription filters to their own customer_id.
ALTER PUBLICATION supabase_realtime ADD TABLE public.customer_notifications;
