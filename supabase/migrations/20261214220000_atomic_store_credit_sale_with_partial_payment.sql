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
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن دکان کی ادھار سیل درج کر سکتا ہے۔' using errcode='42501';
  end if;
  if p_initial_paid is null or p_initial_paid < 0
     or p_initial_paid <> round(p_initial_paid,2)
     or p_initial_payment_method not in ('cash','bank','jazzcash','easypaisa','other') then
    raise exception 'ابتدائی وصولی کی رقم یا طریقہ درست نہیں۔' using errcode='22023';
  end if;
  if p_initial_paid > 0 and p_payment_request_id is null then
    raise exception 'ابتدائی وصولی کے لیے منفرد شناخت درکار ہے۔' using errcode='22023';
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

  if p_initial_paid > 0 then
    v_payment := private.record_store_credit_payment(
      v_sale_id,p_sale_date,p_initial_paid,p_initial_payment_method,
      p_payment_request_id,'فروخت کے وقت جزوی وصولی'
    );
  end if;

  return v_sale || jsonb_build_object(
    'initial_paid',p_initial_paid,
    'remaining_due',greatest(v_total-p_initial_paid,0),
    'initial_payment_id',case when p_initial_paid>0 then (v_payment->>'payment_id')::bigint else null end
  );
end;
$function$;

revoke all on function public.record_product_sale_with_initial_store_payment(date,text,integer,bigint,numeric,bigint,numeric,text,uuid,uuid) from public, anon;
grant execute on function public.record_product_sale_with_initial_store_payment(date,text,integer,bigint,numeric,bigint,numeric,text,uuid,uuid) to authenticated;
