CREATE OR REPLACE FUNCTION public.build_business_monthly_report(
  p_month_start date,
  p_month_end date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_report jsonb;
  v_shop_balance numeric;
  v_fill_balance numeric;
  v_total_water numeric;
  v_measured_at timestamptz;
  v_measured_litres numeric;
  v_ledger_litres numeric;
  v_variance_litres numeric;
  v_water_rate numeric;
  v_variance_value numeric;
  v_notes text;
BEGIN
  IF p_month_start IS NULL OR p_month_end IS NULL OR p_month_start > p_month_end THEN
    RAISE EXCEPTION 'درست ماہانہ تاریخ درکار ہے۔' USING ERRCODE='22023';
  END IF;

  v_report := public.build_business_monthly_report_legacy(p_month_start,p_month_end);
  v_shop_balance := private.mpw_shop_water_balance_as_of(p_month_end);
  v_fill_balance := coalesce((v_report #>> '{stock_estimate,water_product_filling_litres}')::numeric,0);
  v_total_water := v_shop_balance + v_fill_balance;

  v_report := jsonb_set(v_report,'{stock_estimate,water_shop_pool_litres}',to_jsonb(v_shop_balance),true);
  v_report := jsonb_set(v_report,'{stock_estimate,water_shop_pool_remaining_litres}',to_jsonb(v_shop_balance),true);
  v_report := jsonb_set(v_report,'{stock_estimate,water_litres}',to_jsonb(v_total_water),true);
  v_report := jsonb_set(v_report,'{stock_estimate,water_shop_pool_remaining_litres_is_estimate}',to_jsonb(true),true);
  v_report := jsonb_set(v_report,'{water_litres}',to_jsonb(v_total_water),true);

  v_notes := coalesce(v_report->>'notes','');
  v_notes := regexp_replace(
    v_notes,
    'نئے روزانہ اندراج میں.*?کاؤنٹر 19L پانی کا تخمینہ بنایا جاتا ہے۔',
    'نئے روزانہ اندراج میں صرف 19L کاؤنٹر کی مجموعی وصولی درج کریں؛ اس مجموعی رقم میں اسی دن وصول شدہ ایک وقتی سپلائی کی رقم لازماً شامل کریں، نظام اسے خود منہا کرتا ہے۔ 500ml، 1.5L اور 6L کی الگ مصنوعات کی فروخت اس رقم میں شامل نہ کریں؛ اسے الگ درج کریں۔ باقی رقم کو 50 روپے فی 19L بوتل کے حساب سے کاؤنٹر 19L پانی کا تخمینہ بنایا جاتا ہے۔',
    's'
  );
  v_notes := replace(
    v_notes,
    'پرانے روزانہ ریکارڈ اپنے سابقہ لیٹر اندراج کے ساتھ محفوظ ہیں۔',
    'پرانے روزانہ ریکارڈ اپنے سابقہ لیٹر اندراج کے ساتھ محفوظ ہیں؛ ان کی رقم اور لیٹر 50 روپے فی 19L کے تناسب سے مختلف ہوسکتے ہیں، اس لیے ان کا پانی خرچ تخمینی ہے۔'
  );
  v_report := jsonb_set(v_report,'{notes}',to_jsonb(v_notes),true);

  SELECT m.measured_at,m.measured_litres,m.ledger_litres,m.variance_litres
    INTO v_measured_at,v_measured_litres,v_ledger_litres,v_variance_litres
  FROM public.water_tank_measurements m
  WHERE m.tank_code='shop_counter'
    AND (m.measured_at AT TIME ZONE 'Asia/Karachi')::date <= p_month_end
  ORDER BY m.measured_at DESC,m.id DESC
  LIMIT 1;

  IF v_measured_at IS NULL THEN
    v_report := jsonb_set(
      v_report,
      '{water_reconciliation}',
      jsonb_build_object('measurement_available',false),
      true
    );
  ELSE
    v_variance_litres := coalesce(v_variance_litres,v_measured_litres-v_ledger_litres);
    v_water_rate := nullif((v_report #>> '{segments,19L,water_rate_per_litre}')::numeric,0);
    v_variance_value := CASE
      WHEN v_water_rate IS NULL THEN NULL
      ELSE round(abs(coalesce(v_variance_litres,0))*v_water_rate,2)
    END;

    v_report := jsonb_set(
      v_report,
      '{water_reconciliation}',
      jsonb_build_object(
        'measurement_available',true,
        'measurement_date',(v_measured_at AT TIME ZONE 'Asia/Karachi')::date,
        'measured_at',v_measured_at,
        'ledger_litres_at_measurement',v_ledger_litres,
        'measured_litres',v_measured_litres,
        'variance_litres',v_variance_litres,
        'variance_value_estimate',v_variance_value,
        'variance_is_confirmed_loss',false
      ),
      true
    );

    IF abs(coalesce(v_variance_litres,0)) > 0.01 THEN
      v_notes := coalesce(v_report->>'notes','');
      v_notes := concat_ws(
        ' ',
        nullif(v_notes,''),
        'دکان کے پانی کی تازہ فزیکل پیمائش میں لیجر سے '
          || round(abs(v_variance_litres),1)::text
          || ' لیٹر فرق ہے'
          || CASE WHEN v_variance_value IS NULL THEN ''
             ELSE '؛ اس کی تخمینی مالیت Rs ' || v_variance_value::text || ' ہے'
             END
          || '۔ وجہ کی تصدیق نہیں، اس لیے اسے منافع میں نقصان شمار نہیں کیا گیا۔'
      );
      v_report := jsonb_set(v_report,'{notes}',to_jsonb(v_notes),true);
    END IF;
  END IF;

  RETURN v_report;
END;
$function$;

REVOKE ALL ON FUNCTION public.build_business_monthly_report(date,date)
  FROM PUBLIC,anon,authenticated,service_role;

COMMENT ON FUNCTION public.build_business_monthly_report(date,date) IS
'Builds the monthly business report, reconciles shop-water stock to the latest physical measurement, and exposes any measured-versus-ledger variance as an unconfirmed warning without automatically charging it to profit.';
