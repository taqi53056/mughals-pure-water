-- Include unassigned 19L collections in cashflow exactly once.
-- These collections also create linked business_income rows, so exclude those linked rows from generic income.
-- Monthly-account allocations remain counted through private.unregistered_monthly_customer_receipts.
CREATE OR REPLACE FUNCTION private.get_management_dashboard(p_month_start date, p_month_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_report jsonb;
  v_previous jsonb;
  v_due numeric(14,2):=0;
  v_registered_customer_due numeric(14,2):=0;
  v_due_customers integer:=0;
  v_active_customers integer:=0;
  v_unbilled_customers integer:=0;
  v_collections numeric(14,2):=0;
  v_cash_out numeric(14,2):=0;
  v_unassigned_due numeric(14,2):=0;
  v_monthly_account_due numeric(14,2):=0;
  v_pending_review_due numeric(14,2):=0;
  v_store_credit_due numeric(14,2):=0;
  v_store_credit_collections numeric(14,2):=0;
  v_bottle_deposit_held numeric(14,2):=0;
  v_bottle_deposit_received numeric(14,2):=0;
  v_bottle_deposit_refunded numeric(14,2):=0;
  v_worker_payables numeric(14,2):=0;
  v_loan_payables numeric(14,2):=0;
  v_payables numeric(14,2):=0;
  v_owner_withdrawals numeric(14,2):=0;
  v_closed boolean:=false;
  v_prev_start date;
  v_prev_end date;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف مالکین/ایڈمن ڈیش بورڈ دیکھ سکتے ہیں۔' using errcode='42501';
  end if;
  if p_month_start is null or p_month_end is null or p_month_start>p_month_end then
    raise exception 'رپورٹ کی تاریخیں درست منتخب کریں۔' using errcode='22023';
  end if;

  v_report:=public.build_business_monthly_report(p_month_start,p_month_end);
  v_prev_start:=(date_trunc('month',p_month_start)::date-interval '1 month')::date;
  v_prev_end:=(v_prev_start+interval '1 month - 1 day')::date;
  v_previous:=public.build_business_monthly_report(v_prev_start,v_prev_end);

  select count(*) into v_active_customers from public.customers where is_active=true;
  select count(*) into v_unbilled_customers
  from public.customers c
  where (
    (
      c.is_active=true
      and coalesce(c.approved_at,c.created_at) < ((p_month_end + 1)::timestamp at time zone 'Asia/Karachi')
    )
    or (
      c.approved_at is not null
      and c.approved_at < ((p_month_end + 1)::timestamp at time zone 'Asia/Karachi')
      and (
        exists(select 1 from public.customer_monthly_bills prior_bill
          where prior_bill.customer_id=c.id
            and prior_bill.bill_month<date_trunc('month',p_month_start)::date)
        or exists(select 1 from public.customer_19l_deliveries d
          where d.customer_id=c.id and d.delivery_date between p_month_start and p_month_end)
        or exists(select 1 from public.customer_payments p
          where p.customer_id=c.id and p.payment_date between p_month_start and p_month_end)
      )
    )
  )
  and not exists(select 1 from public.customer_monthly_bills b
    where b.customer_id=c.id and b.bill_month=date_trunc('month',p_month_start)::date);

  select coalesce(sum(current_due),0),count(*) filter(where current_due>0)
    into v_registered_customer_due,v_due_customers
  from (
    select distinct on(customer_id) customer_id,current_due
    from public.customer_monthly_bills
    where bill_month<=date_trunc('month',p_month_end)::date
    order by customer_id,bill_month desc
  ) latest;
  v_due:=v_registered_customer_due;

  SELECT greatest(
    coalesce((SELECT sum(d.bottles_delivered::numeric*100+d.damaged_caps::numeric*10)
      FROM public.unassigned_19l_deliveries d
      WHERE d.customer_classification='one_time' AND d.delivery_date<=p_month_end),0)
    - coalesce((SELECT sum(c.amount) FROM public.unassigned_19l_delivery_collections c
      JOIN public.unassigned_19l_deliveries d ON d.id=c.delivery_id
      WHERE d.customer_classification='one_time' AND c.received_date<=p_month_end),0),0)
  INTO v_unassigned_due;

  SELECT coalesce(sum(greatest(
    coalesce((SELECT sum(d.bottles_delivered::numeric*100+d.damaged_caps::numeric*10)
      FROM public.unassigned_19l_deliveries d
      WHERE d.monthly_customer_id=mc.id
        AND d.customer_classification='monthly' AND d.delivery_date<=p_month_end),0)
    - private.unregistered_monthly_customer_paid_before(mc.id,p_month_end+1),0
  )),0)
  INTO v_monthly_account_due
  FROM public.unregistered_monthly_customers mc
  WHERE mc.created_at < ((p_month_end+1)::timestamp at time zone 'Asia/Karachi');

  SELECT greatest(
    coalesce((SELECT sum(d.bottles_delivered::numeric*100+d.damaged_caps::numeric*10)
      FROM public.unassigned_19l_deliveries d
      WHERE d.customer_classification='monthly_pending_review' AND d.delivery_date<=p_month_end),0)
    - coalesce((SELECT sum(c.amount) FROM public.unassigned_19l_delivery_collections c
      JOIN public.unassigned_19l_deliveries d ON d.id=c.delivery_id
      WHERE d.customer_classification='monthly_pending_review' AND c.received_date<=p_month_end),0),0)
  INTO v_pending_review_due;

  SELECT coalesce(sum(greatest(ps.total_amount-coalesce(paid.total_paid,0),0)),0)
    INTO v_store_credit_due
  FROM public.product_sales ps
  LEFT JOIN LATERAL (
    SELECT sum(p.amount) AS total_paid
    FROM public.store_credit_payments p
    WHERE p.sale_id=ps.id AND p.payment_date<=p_month_end
  ) paid ON true
  WHERE ps.payment_method='credit' AND ps.sale_date<=p_month_end;

  v_due:=v_due+v_unassigned_due+v_monthly_account_due+v_pending_review_due+v_store_credit_due
    +greatest(coalesce((v_report->'capital_and_loans'->>'receivable_balance')::numeric,0),0);

  SELECT
    coalesce(sum(total_amount) FILTER(WHERE transaction_type='deposit_received'),0),
    coalesce(sum(total_amount) FILTER(WHERE transaction_type='deposit_refunded'),0)
    INTO v_bottle_deposit_received,v_bottle_deposit_refunded
  FROM public.customer_bottle_deposit_ledger
  WHERE transaction_date<=p_month_end;
  v_bottle_deposit_held:=v_bottle_deposit_received-v_bottle_deposit_refunded;

  select
    coalesce((select sum(case when payment_type='refund' then -amount else amount end)
      from public.customer_payments where payment_date between p_month_start and p_month_end),0)
    +coalesce((select sum(total_amount) from public.customer_bottle_deposit_ledger
      where transaction_type='deposit_received' and transaction_date between p_month_start and p_month_end),0)
    +coalesce((select sum(total_amount) from public.product_sales where sale_date between p_month_start and p_month_end and payment_method<>'credit'),0)
    +coalesce((select sum(amount) from public.store_credit_payments where payment_date between p_month_start and p_month_end),0)
    +coalesce((select sum(total_amount) from public.counter_water_sales where sale_date between p_month_start and p_month_end),0)
    +coalesce((select sum(bi.amount)
      from public.business_income bi
      where bi.income_date between p_month_start and p_month_end
        and not exists (
          select 1 from public.unassigned_19l_delivery_collections c
          where c.business_income_id=bi.id
        )),0)
    +coalesce((select sum(amount) from public.business_finance_ledger
      where entry_date between p_month_start and p_month_end
        and entry_type in ('capital_in','loan_received','loan_collected','fixed_asset_sale','interest_income')),0)
    +coalesce((select sum(c.amount)
      from public.unassigned_19l_delivery_collections c
      join public.unassigned_19l_deliveries d on d.id=c.delivery_id
      where d.customer_classification in ('one_time','monthly_pending_review')
        and c.received_date between p_month_start and p_month_end),0)
    +coalesce((select sum(greatest(r.amount-coalesce((
        select sum(c.amount)
        from jsonb_array_elements(coalesce(r.allocations,'[]'::jsonb)) a
        join public.unassigned_19l_delivery_collections c
          on c.id=(a->>'collection_id')::bigint
      ),0),0))
      from private.unregistered_monthly_customer_receipts r
      where r.received_date between p_month_start and p_month_end),0)
    into v_collections;

  select
    coalesce((select sum(amount) from public.business_expenses where expense_date between p_month_start and p_month_end),0)
    +coalesce((select sum(total_amount) from public.raw_material_purchases where purchase_date between p_month_start and p_month_end and record_type='purchase'),0)
    +coalesce((select sum(total_amount) from public.water_tanker_purchases where purchase_date between p_month_start and p_month_end),0)
    +coalesce((select sum(amount) from public.labor_payments where payment_date between p_month_start and p_month_end),0)
    +coalesce((select sum(amount) from public.worker_ledger
      where entry_date between p_month_start and p_month_end
        and entry_type in ('payment','advance')
        and coalesce(source_table,'')<>'labor_payments'),0)
    +coalesce((select sum(amount) from public.business_finance_ledger
      where entry_date between p_month_start and p_month_end
        and entry_type in ('owner_withdrawal','loan_repaid','loan_given','inventory_purchase','fixed_asset_purchase','interest_expense')),0)
    +coalesce((select sum(total_amount) from public.customer_bottle_deposit_ledger
      where transaction_type='deposit_refunded' and transaction_date between p_month_start and p_month_end),0)
    into v_cash_out;

  SELECT greatest(coalesce(sum(CASE
      WHEN entry_type='earning' THEN amount
      WHEN entry_type IN ('payment','advance','deduction') THEN -amount
      ELSE 0 END),0),0)
    INTO v_worker_payables
  FROM public.worker_ledger WHERE entry_date<=p_month_end;
  v_loan_payables:=greatest(coalesce((v_report->'capital_and_loans'->>'loan_balance')::numeric,0),0);
  v_payables:=v_worker_payables+v_loan_payables;

  select coalesce(sum(amount),0) into v_owner_withdrawals
  from public.business_finance_ledger
  where entry_date between p_month_start and p_month_end and entry_type='owner_withdrawal';

  select exists(select 1 from public.business_month_closings where month_start=date_trunc('month',p_month_start)::date)
    into v_closed;

  return jsonb_build_object(
    'period',jsonb_build_object('start',p_month_start,'end',p_month_end),
    'profit_and_loss',v_report,'previous_period',v_previous,
    'active_customers',v_active_customers,'unbilled_customers',v_unbilled_customers,
    'customers_with_due',v_due_customers,'receivables',v_due,
    'registered_customer_receivables',v_registered_customer_due,
    'unassigned_receivables',v_unassigned_due,
    'monthly_unregistered_receivables',v_monthly_account_due,
    'historical_pending_19l_receivables',v_pending_review_due,
    'store_credit_receivables',v_store_credit_due,
    'store_credit_collections',coalesce((select sum(amount) from public.store_credit_payments where payment_date between p_month_start and p_month_end),0),
    'customer_bottle_deposit_held',v_bottle_deposit_held,
    'customer_bottle_deposit_received',coalesce((select sum(total_amount) from public.customer_bottle_deposit_ledger
      where transaction_type='deposit_received' and transaction_date between p_month_start and p_month_end),0),
    'customer_bottle_deposit_refunded',coalesce((select sum(total_amount) from public.customer_bottle_deposit_ledger
      where transaction_type='deposit_refunded' and transaction_date between p_month_start and p_month_end),0),
    'payables',v_payables,'worker_payables',v_worker_payables,'loan_payables',v_loan_payables,
    'recorded_collections',v_collections,'recorded_cash_outflows',v_cash_out,
    'recorded_net_cash_movement',v_collections-v_cash_out,
    'owner_withdrawals',v_owner_withdrawals,'month_closed',v_closed,
    'cash_balance_available',false,
    'cash_balance_note','ابتدائی نقد/بینک بیلنس اور مکمل بینک ریکنسیلی ایشن موجود نہیں؛ اس لیے نقد بیلنس نہیں دکھایا جاتا۔',
    'quality_flags',jsonb_build_array('یہ انتظامی رپورٹ ہے، مکمل IFRS یا دوہری اندراج جنرل لیجر نہیں۔')
  );
end;
$function$
;
