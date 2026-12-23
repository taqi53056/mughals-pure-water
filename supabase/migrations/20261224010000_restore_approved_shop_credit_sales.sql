-- Restore shop-credit sales after the December 11 credit-disable guard was left in place.
-- Credit sales are allowed only when linked to an active, credit-enabled shop.
-- Per-shop credit caps and pre-approval limits were intentionally removed on Dec 16.

CREATE OR REPLACE FUNCTION private.mpw_guard_credit_sale_store()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.payment_method = 'credit' THEN
    IF NEW.credit_store_id IS NULL THEN
      RAISE EXCEPTION 'ادھار فروخت کے لیے دکان کا کھاتہ لازمی ہے۔'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.business_stores s
      WHERE s.id = NEW.credit_store_id
        AND s.is_active = true
        AND s.credit_approved = true
    ) THEN
      RAISE EXCEPTION 'ادھار کے لیے منتخب دکان فعال یا منظور شدہ نہیں۔'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.credit_store_id IS NOT NULL THEN
    RAISE EXCEPTION 'نقد/بینک فروخت کے ساتھ ادھار دکان کا ریکارڈ منسلک نہیں ہو سکتا۔'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;
