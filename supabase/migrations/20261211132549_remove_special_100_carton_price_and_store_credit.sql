-- Remove the obsolete 100-carton special price and disable retailer credit entry.
-- Historical rows are preserved; only new special prices and credit transactions are blocked.

UPDATE public.product_settings
SET special_100_rate = NULL
WHERE product_type IN ('500ml','1.5L');

CREATE OR REPLACE FUNCTION private.enforce_product_settings_price_floor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.product_type='6L' THEN
    IF NEW.default_rate IS NULL OR NEW.default_rate<0 THEN
      RAISE EXCEPTION '6L کی قیمت کی داخلی قدر منفی نہیں ہوسکتی؛ اصل قیمت ہر سیل میں ایڈمن درج کرے گا۔'
        USING ERRCODE='23514';
    END IF;
  ELSIF NEW.product_type IN ('500ml','1.5L') THEN
    IF COALESCE(NEW.default_rate,0)<280 THEN
      RAISE EXCEPTION '500ml اور 1.5L کی مقررہ کم از کم فی کارٹن قیمت 280 روپے ہے۔'
        USING ERRCODE='23514';
    END IF;
    -- Retain the old column for compatibility, but never permit a special rate.
    NEW.special_100_rate := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.enforce_product_sale_minimum_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.product_type='6L' THEN
    IF NEW.unit IS DISTINCT FROM 'bottle' OR NEW.unit_price IS NULL OR NEW.unit_price<55 THEN
      RAISE EXCEPTION '6L کی فی بوتل قیمت کم از کم 55 روپے ہونی چاہیے۔'
        USING ERRCODE='23514';
    END IF;
  ELSIF NEW.product_type IN ('500ml','1.5L') THEN
    IF NEW.unit IS DISTINCT FROM 'carton' OR NEW.unit_price IS NULL OR NEW.unit_price<280 THEN
      RAISE EXCEPTION '500ml اور 1.5L کی فی کارٹن قیمت کم از کم 280 روپے ہونی چاہیے۔'
        USING ERRCODE='23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'پروڈکٹ کی قسم درست نہیں۔' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_product_sale_price_floor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.product_type IN ('500ml','1.5L') THEN
    IF NEW.unit IS DISTINCT FROM 'carton'
       OR NEW.unit_price IS NULL
       OR NEW.unit_price<280 THEN
      RAISE EXCEPTION '500ml/1.5L carton price cannot be below Rs.280.'
        USING ERRCODE='23514';
    END IF;

    PERFORM 1
    FROM public.product_settings ps
    WHERE ps.product_type=NEW.product_type
      AND ps.is_active=true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'اس پروڈکٹ کی فعال قیمتوں کی سیٹنگ موجود نہیں۔'
        USING ERRCODE='23514';
    END IF;
  ELSIF NEW.product_type='6L' THEN
    IF NEW.unit IS DISTINCT FROM 'bottle'
       OR NEW.unit_price IS NULL
       OR NEW.unit_price<55 THEN
      RAISE EXCEPTION '6L کی فی بوتل قیمت کم از کم 55 روپے ہونی چاہیے۔'
        USING ERRCODE='23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid product type.'
      USING ERRCODE='22023';
  END IF;

  NEW.total_amount := NEW.quantity * NEW.unit_price;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.mpw_guard_credit_sale_store()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.payment_method='credit' THEN
    RAISE EXCEPTION 'اس کاروبار میں دکانوں کو ادھار سیل کی اجازت نہیں ہے۔'
      USING ERRCODE='23514';
  END IF;

  IF NEW.credit_store_id IS NOT NULL THEN
    RAISE EXCEPTION 'نقد/بینک سیل کے ساتھ دکان کا ادھار ریکارڈ منسلک نہیں ہوسکتا۔'
      USING ERRCODE='23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.record_store_credit_payment(bigint,date,numeric,text,uuid,text)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.record_store_credit_payment(bigint,date,numeric,text,uuid,text)
  FROM PUBLIC, anon, authenticated;

COMMENT ON COLUMN public.product_settings.special_100_rate IS
  'Deprecated compatibility column. Always NULL; 100-carton special pricing is disabled.';
