-- Generate the last completed month only after Pakistan local midnight.
-- Keep report capture after billing and prevent a partial current-month bill on the last day.
CREATE OR REPLACE FUNCTION public.generate_month_end_customer_bills_legacy()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_local_date date := timezone('Asia/Karachi', now())::date;
  v_month date;
  v_next date;
  c record;
  v_bottles integer;
  v_caps integer;
  v_prev_due numeric(12,2);
  v_prev_advance numeric(12,2);
  v_paid numeric(12,2);
  v_bottle_amount numeric(12,2);
  v_cap_amount numeric(12,2);
  v_charges numeric(12,2);
  v_advance_used numeric(12,2);
  v_due numeric(12,2);
  v_closing_advance numeric(12,2);
  v_message text;
  v_count integer := 0;
BEGIN
  -- Always regenerate the previous completed month after Pakistan local midnight.
  v_month := (date_trunc('month', v_local_date::timestamp)
    - interval '1 month')::date;
  v_next := (v_month + interval '1 month')::date;

  -- Use the same lock as delivery/payment writes and month closing. This keeps
  -- source values stable for the complete billing and notification pass.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('mpw-month-close-' || v_month::text, 0)
  );

  IF EXISTS (
    SELECT 1
    FROM public.business_month_closings
    WHERE month_start = v_month
      AND status = 'closed'
  ) THEN
    RETURN 0;
  END IF;

  FOR c IN
    SELECT customer.id, customer.name, customer.is_active
    FROM public.customers AS customer
    WHERE (
      (
        customer.is_active = true
        AND coalesce(customer.approved_at, customer.created_at)
          < (v_next::timestamp AT TIME ZONE 'Asia/Karachi')
      )
      OR
      (
        customer.approved_at IS NOT NULL
        AND customer.approved_at < (v_next::timestamp AT TIME ZONE 'Asia/Karachi')
        AND (
          EXISTS (
            SELECT 1 FROM public.customer_monthly_bills AS prior_bill
            WHERE prior_bill.customer_id = customer.id
              AND prior_bill.bill_month < v_month
          )
          OR EXISTS (
            SELECT 1 FROM public.customer_monthly_bills AS current_bill
            WHERE current_bill.customer_id = customer.id
              AND current_bill.bill_month = v_month
          )
          OR EXISTS (
            SELECT 1 FROM public.customer_19l_deliveries AS delivery
            WHERE delivery.customer_id = customer.id
              AND delivery.delivery_date >= v_month
              AND delivery.delivery_date < v_next
          )
          OR EXISTS (
            SELECT 1 FROM public.customer_payments AS payment
            WHERE payment.customer_id = customer.id
              AND payment.payment_date >= v_month
              AND payment.payment_date < v_next
          )
        )
      )
    )
  LOOP
    v_prev_due := 0;
    v_prev_advance := 0;
    v_paid := 0;

    SELECT
      COALESCE(SUM(successful_bottles), 0),
      COALESCE(SUM(damaged_caps), 0)
    INTO v_bottles, v_caps
    FROM public.customer_19l_deliveries
    WHERE customer_id = c.id
      AND delivery_date >= v_month
      AND delivery_date < v_next;

    SELECT
      COALESCE(current_due, 0),
      COALESCE(closing_advance, 0)
    INTO v_prev_due, v_prev_advance
    FROM public.customer_monthly_bills
    WHERE customer_id = c.id
      AND bill_month < v_month
    ORDER BY bill_month DESC
    LIMIT 1;

    v_prev_due := COALESCE(v_prev_due, 0);
    v_prev_advance := COALESCE(v_prev_advance, 0);

    SELECT COALESCE(
      SUM(
        CASE
          WHEN payment_type IN ('advance', 'bill_payment') THEN amount
          WHEN payment_type = 'refund' THEN -amount
          ELSE 0
        END
      ), 0
    )
    INTO v_paid
    FROM public.customer_payments
    WHERE customer_id = c.id
      AND payment_date >= v_month
      AND payment_date < v_next;

    v_bottle_amount := v_bottles * 100;
    v_cap_amount := v_caps * 10;
    v_charges := v_bottle_amount + v_cap_amount;
    v_advance_used := LEAST(v_prev_advance, v_prev_due + v_charges);
    v_due := GREATEST(
      v_prev_due + v_charges - v_prev_advance - v_paid,
      0
    );
    v_closing_advance := GREATEST(
      v_prev_advance + v_paid - v_prev_due - v_charges,
      0
    );

    INSERT INTO public.customer_monthly_bills (
      customer_id, bill_month, bottles_19l, bottle_amount, damaged_caps,
      cap_amount, previous_balance, payments, advance_used, current_due,
      closing_advance
    )
    VALUES (
      c.id, v_month, v_bottles, v_bottle_amount, v_caps, v_cap_amount,
      v_prev_due, v_paid, v_advance_used, v_due, v_closing_advance
    )
    ON CONFLICT (customer_id, bill_month)
    DO UPDATE SET
      bottles_19l = EXCLUDED.bottles_19l,
      bottle_amount = EXCLUDED.bottle_amount,
      damaged_caps = EXCLUDED.damaged_caps,
      cap_amount = EXCLUDED.cap_amount,
      previous_balance = EXCLUDED.previous_balance,
      payments = EXCLUDED.payments,
      advance_used = EXCLUDED.advance_used,
      current_due = EXCLUDED.current_due,
      closing_advance = EXCLUDED.closing_advance
    WHERE ROW(
      customer_monthly_bills.bottles_19l,
      customer_monthly_bills.bottle_amount,
      customer_monthly_bills.damaged_caps,
      customer_monthly_bills.cap_amount,
      customer_monthly_bills.previous_balance,
      customer_monthly_bills.payments,
      customer_monthly_bills.advance_used,
      customer_monthly_bills.current_due,
      customer_monthly_bills.closing_advance
    ) IS DISTINCT FROM ROW(
      EXCLUDED.bottles_19l,
      EXCLUDED.bottle_amount,
      EXCLUDED.damaged_caps,
      EXCLUDED.cap_amount,
      EXCLUDED.previous_balance,
      EXCLUDED.payments,
      EXCLUDED.advance_used,
      EXCLUDED.current_due,
      EXCLUDED.closing_advance
    );

    v_message := format(
      E'السلام علیکم %s صاحب!\n\nMUGHAL''S PURE WATER کا %s کا ماہانہ بل تیار ہے۔\n\n19 لیٹر کی کامیاب بوتلیں: %s\nبوتلوں کی رقم: روپے %s\n\nخراب ڈھکن: %s\nڈھکنوں کی رقم: روپے %s\n\nکل ماہانہ چارجز: روپے %s\nسابقہ بقایا: روپے %s\nسابقہ ایڈوانس: روپے %s\nاستعمال شدہ ایڈوانس: روپے %s\n\nاس ماہ موصولہ ادائیگیاں: روپے %s\n\nاب قابلِ ادائیگی بقایا: روپے %s\nاختتامی ایڈوانس: روپے %s\n\nآپ کے اعتماد کا شکریہ۔\nMUGHAL''S PURE WATER',
      COALESCE(c.name, 'محترم کسٹمر'),
      to_char(v_month, 'YYYY-MM'),
      v_bottles,
      to_char(v_bottle_amount, 'FM999999990.00'),
      v_caps,
      to_char(v_cap_amount, 'FM999999990.00'),
      to_char(v_charges, 'FM999999990.00'),
      to_char(v_prev_due, 'FM999999990.00'),
      to_char(v_prev_advance, 'FM999999990.00'),
      to_char(v_advance_used, 'FM999999990.00'),
      to_char(v_paid, 'FM999999990.00'),
      to_char(v_due, 'FM999999990.00'),
      to_char(v_closing_advance, 'FM999999990.00')
    );

    IF c.is_active = true THEN
      INSERT INTO public.customer_notifications (
        customer_id, title, message, notification_type, reference_key
      )
      VALUES (
        c.id, 'ماہانہ بل تیار ہے', v_message, 'bill',
        'bill:' || to_char(v_month, 'YYYY-MM')
      )
      ON CONFLICT (customer_id, reference_key)
        WHERE reference_key IS NOT NULL
      DO UPDATE SET
        message = EXCLUDED.message,
        title = EXCLUDED.title
      WHERE customer_notifications.created_at >= '2026-12-12 16:00:00+00'::timestamptz
         AND (
           customer_notifications.message IS DISTINCT FROM EXCLUDED.message
           OR customer_notifications.title IS DISTINCT FROM EXCLUDED.title
         );
    END IF;

    v_count := v_count + 1;
  END LOOP;

  v_count := v_count + private.generate_unregistered_monthly_bills(v_month);
  RETURN v_count;
END;
$function$
;
DO $migration$
DECLARE
  v_billing_job_id bigint;
  v_report_job_id bigint;
BEGIN
  SELECT jobid INTO v_billing_job_id
  FROM cron.job
  WHERE jobname = 'mughal-month-end-billing'
    AND active = true;

  IF v_billing_job_id IS NULL THEN
    RAISE EXCEPTION 'Active mughal-month-end-billing cron job was not found.';
  END IF;

  SELECT jobid INTO v_report_job_id
  FROM cron.job
  WHERE jobname = 'mughal-monthly-business-report'
    AND active = true;

  IF v_report_job_id IS NULL THEN
    RAISE EXCEPTION 'Active mughal-monthly-business-report cron job was not found.';
  END IF;

  PERFORM cron.alter_job(v_billing_job_id, schedule := '5 19 * * *');
  PERFORM cron.alter_job(v_report_job_id, schedule := '15 19 * * *');
END;
$migration$;
