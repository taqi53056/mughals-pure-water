create or replace function public.record_product_sale_with_initial_store_payment(
  p_sale_date date,
  p_product_type text,
  p_quantity integer,
  p_worker_id bigint,
  p_unit_price numeric,
  p_credit_store_id bigint,
  p_initial_paid numeric,
  p_initial_payment_method text,
  p_sale_request_id uuid,
  p_payment_request_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_sale jsonb;
  v_sale_id bigint;
  v_total numeric(14,2);
  v_payment jsonb;
  v_existing public.product_sales%rowtype;
  v_credit_limit numeric(14,2);
  v_credit_due_days integer;
  v_current_due numeric(14,2);
  v_new_due numeric(14,2);
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن دکان کی ادھار سیل درج کر سکتا ہے۔' using errcode='42501';
  end if;
  if p_sale_request_id is null or p_initial_paid is null or p_initial_paid < 0
     or p_initial_paid <> round(p_initial_paid,2)
     or p_initial_payment_method not in ('cash','bank','jazzcash','easypaisa','other') then
    raise exception 'ادھار فروخت یا ابتدائی وصولی کی معلومات درست نہیں۔' using errcode='22023';
  end if;
  if p_initial_paid > 0 and p_payment_request_id is null then
    raise exception 'ابتدائی وصولی کے لیے منفرد شناخت درکار ہے۔' using errcode='22023';
  end if;
  if p_quantity is null or p_quantity<=0 or p_unit_price is null or p_unit_price<=0 then
    raise exception 'پروڈکٹ کی مقدار اور فی یونٹ قیمت درست درج کریں۔' using errcode='22023';
  end if;

  select * into v_existing
  from public.product_sales
  where request_id=p_sale_request_id;

  if not found then
    perform pg_advisory_xact_lock(
      hashtextextended('mpw-store-credit-limit-'||p_credit_store_id::text,0)
    );
    select s.credit_limit,s.credit_due_days
      into v_credit_limit,v_credit_due_days
    from public.business_stores s
    where s.id=p_credit_store_id
      and s.is_active=true
      and s.credit_approved=true
    for update;
    if not found then
      raise exception 'یہ دکان فعال نہیں یا ادھار کے لیے منظور شدہ نہیں۔' using errcode='23514';
    end if;
    select coalesce(sum(b.balance_due),0)::numeric(14,2)
      into v_current_due
    from public.store_credit_sale_balances b
    where b.store_id=p_credit_store_id;
    v_new_due:=round(p_quantity*p_unit_price,2)-p_initial_paid;
    if v_new_due>0 and (coalesce(v_credit_limit,0)<=0
       or coalesce(v_current_due,0)+v_new_due>v_credit_limit) then
      raise exception 'اس دکان کی ادھار حد پوری ہو چکی ہے۔ موجودہ بقایا: %، ادھار حد: %، نئی باقی رقم: %',
        coalesce(v_current_due,0),coalesce(v_credit_limit,0),v_new_due
        using errcode='23514';
    end if;
  else
    select s.credit_limit,s.credit_due_days
      into v_credit_limit,v_credit_due_days
    from public.business_stores s
    where s.id=p_credit_store_id;
    if not found then
      raise exception 'دکان کا ریکارڈ موجود نہیں۔' using errcode='23514';
    end if;
  end if;

  v_sale := private.record_product_sale_with_store_credit(
    p_sale_date,p_product_type,p_quantity,p_worker_id,p_unit_price,
    'credit',p_sale_request_id,p_credit_store_id
  );
  v_sale_id := (v_sale->>'sale_id')::bigint;
  v_total := (v_sale->>'total_amount')::numeric;

  if p_initial_paid > v_total then
    raise exception 'ابتدائی وصولی کل فروخت سے زیادہ نہیں ہو سکتی۔' using errcode='23514';
  end if;

  update public.product_sales
  set credit_due_date=coalesce(credit_due_date,p_sale_date+coalesce(v_credit_due_days,1))
  where id=v_sale_id and payment_method='credit';

  if p_initial_paid > 0 then
    v_payment := private.record_store_credit_payment(
      v_sale_id,(now() at time zone 'Asia/Karachi')::date,p_initial_paid,p_initial_payment_method,
      p_payment_request_id,'فروخت کے وقت جزوی وصولی'
    );
  end if;

  return v_sale || jsonb_build_object(
    'initial_paid',p_initial_paid,
    'remaining_due',greatest(v_total-p_initial_paid,0),
    'credit_due_date',p_sale_date+coalesce(v_credit_due_days,1),
    'initial_payment_id',case when p_initial_paid>0 then (v_payment->>'payment_id')::bigint else null end
  );
end;
$function$;

