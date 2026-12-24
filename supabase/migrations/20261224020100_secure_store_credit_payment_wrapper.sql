-- Execute the public entry point with its owner privileges so authenticated
-- admins do not need direct EXECUTE access to the private schema function.
-- The private implementation still checks auth.uid() and public.is_admin().
ALTER FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) SECURITY DEFINER;
ALTER FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) SET search_path = '';
REVOKE ALL ON FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) TO authenticated;
