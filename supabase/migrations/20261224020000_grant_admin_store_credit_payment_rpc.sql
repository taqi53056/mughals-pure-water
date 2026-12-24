-- Allow signed-in admins to record later shop-credit payments through the
-- public RPC. The private SECURITY DEFINER function independently enforces
-- auth.uid() and public.is_admin(), validates the invoice balance, and blocks
-- overpayments; anon/public access remains revoked.
REVOKE ALL ON FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.record_store_credit_payment(bigint, date, numeric, text, uuid, text) TO authenticated;
