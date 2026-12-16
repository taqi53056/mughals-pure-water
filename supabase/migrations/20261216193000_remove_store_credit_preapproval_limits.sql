-- Remove per-store credit pre-approval, credit caps, and due-day requirements.
-- Historical credit_limit / credit_due_days columns remain for compatibility,
-- but new store-linked credit sales no longer enforce or calculate from them.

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
set search_path to ''
as $function$
declare
  v_sale jsonb;
  v_sale_id bigint;
  v_total numeric(14,2);
  v_payment jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن دکان کی ادھار سیل درج کر سکتا ہے۔' using errcode='42501';
  end if;

  if p_credit_store_id is null or p_sale_request_id is null
     or p_initial_paid is null or p_initial_paid < 0
     or p_initial_paid <> round(p_initial_paid,2)
     or p_initial_payment_method not in ('cash','bank','jazzcash','easypaisa','other') then
    raise exception 'سیل یا وصولی کی معلومات درست نہیں۔' using errcode='22023';
  end if;

  if p_quantity is null or p_quantity <= 0 or p_unit_price is null or p_unit_price <= 0 then
    raise exception 'پروڈکٹ کی مقدار اور فی یونٹ قیمت درست درج کریں۔' using errcode='22023';
  end if;

  v_total := round(p_quantity * p_unit_price, 2);
  if p_initial_paid > v_total then
    raise exception 'وصول شدہ رقم کل فروخت سے زیادہ نہیں ہو سکتی۔' using errcode='23514';
  end if;
  if p_initial_paid > 0 and p_payment_request_id is null then
    raise exception 'وصولی کے لیے منفرد شناخت درکار ہے۔' using errcode='22023';
  end if;

  if not exists (
    select 1 from public.business_stores s
    where s.id = p_credit_store_id and s.is_active = true
  ) then
    raise exception 'منتخب دکان موجود نہیں یا غیر فعال ہے۔' using errcode='23514';
  end if;

  v_sale := private.record_product_sale_with_store_credit(
    p_sale_date,p_product_type,p_quantity,p_worker_id,p_unit_price,
    'credit',p_sale_request_id,p_credit_store_id
  );
  v_sale_id := (v_sale->>'sale_id')::bigint;
  v_total := (v_sale->>'total_amount')::numeric;

  update public.product_sales
  set credit_due_date = null
  where id = v_sale_id and payment_method = 'credit';

  if p_initial_paid > 0 then
    v_payment := private.record_store_credit_payment(
      v_sale_id,(now() at time zone 'Asia/Karachi')::date,p_initial_paid,
      p_initial_payment_method,p_payment_request_id,'فروخت کے وقت وصولی'
    );
  end if;

  return v_sale || jsonb_build_object(
    'initial_paid',p_initial_paid,
    'remaining_due',greatest(v_total-p_initial_paid,0),
    'credit_due_date',null,
    'initial_payment_id',case when p_initial_paid>0 then (v_payment->>'payment_id')::bigint else null end
  );
end;
$function$;

-- Active stores no longer need a separate approval step for credit sales.
update public.business_stores
set credit_approved = true
where is_active = true;
