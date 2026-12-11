-- The private trigger enforces the Rs.55 standard and requires a stored reason
-- for any approved 6L special price below Rs.55. Keep this table trigger aligned:
-- a second unconditional Rs.55 floor here would reject every reasoned discount.
CREATE OR REPLACE FUNCTION public.enforce_product_sale_price_floor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_reason text;
BEGIN
  IF NEW.product_type IN ('500ml','1.5L') THEN
    IF NEW.unit IS DISTINCT FROM 'carton'
       OR NEW.unit_price IS NULL
       OR NEW.unit_price < 280 THEN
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
       OR NEW.unit_price <= 0 THEN
      RAISE EXCEPTION '6L کی فی بوتل قیمت صفر سے زیادہ ہونی چاہیے۔'
        USING ERRCODE='23514';
    END IF;
    IF NEW.unit_price < 55 THEN
      v_reason := NULLIF(BTRIM(current_setting('mpw.special_6l_price_reason',true)),'');
      IF v_reason IS NULL OR LENGTH(v_reason)>200 THEN
        RAISE EXCEPTION '6L کی 55 روپے سے کم خصوصی قیمت کے لیے وجہ لازمی ہے۔'
          USING ERRCODE='23514';
      END IF;
      NEW.notes := v_reason;
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid product type.'
      USING ERRCODE='22023';
  END IF;

  NEW.total_amount := NEW.quantity * NEW.unit_price;
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.enforce_product_sale_price_floor() IS
  '500ml/1.5L cartons remain >= Rs.280. 6L special prices below Rs.55 are validated with a required reason by private.enforce_product_sale_minimum_price().';
