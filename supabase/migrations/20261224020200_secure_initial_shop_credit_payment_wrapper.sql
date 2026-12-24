-- Existing-shop credit sales may include a partial payment at sale time.
-- This wrapper calls the private payment routine, so run it with its owner
-- privileges. Its body already rejects non-admin callers and validates
-- sale inputs; the private routine repeats the admin and balance checks.
ALTER FUNCTION public.record_product_sale_with_initial_store_payment(date, text, integer, bigint, numeric, bigint, numeric, text, uuid, uuid) SECURITY DEFINER;
ALTER FUNCTION public.record_product_sale_with_initial_store_payment(date, text, integer, bigint, numeric, bigint, numeric, text, uuid, uuid) SET search_path = '';
REVOKE ALL ON FUNCTION public.record_product_sale_with_initial_store_payment(date, text, integer, bigint, numeric, bigint, numeric, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_product_sale_with_initial_store_payment(date, text, integer, bigint, numeric, bigint, numeric, text, uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.record_product_sale_with_initial_store_payment(date, text, integer, bigint, numeric, bigint, numeric, text, uuid, uuid) TO authenticated;
