begin;
create or replace function public.record_product_sale_with_new_store(
 p_sale_date date,p_product_type text,p_quantity integer,p_worker_id bigint,p_unit_price numeric,
 p_payment_method text,p_initial_paid numeric,p_initial_payment_method text,p_sale_request_id uuid,
 p_payment_request_id uuid,p_store_name text,p_store_mobile text,p_store_address text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_store_id bigint; v_existing_store_id bigint; v_sale jsonb; v_sale_id bigint;
 v_total numeric(14,2); v_payment jsonb; v_existing public.product_sales%rowtype;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'صرف ایڈمن نئی دکان کے ساتھ فروخت محفوظ کر سکتا ہے۔' using errcode='42501';
 end if;
 if p_sale_request_id is null or p_sale_date is null or p_product_type is null
  or p_product_type not in ('500ml','1.5L','6L') or p_quantity is null or p_quantity<=0
  or p_unit_price is null or p_unit_price<=0 or p_payment_method is null
  or p_payment_method not in ('cash','bank','jazzcash','easypaisa','other','credit')
  or p_initial_paid is null or p_initial_paid<0 or p_initial_paid<>round(p_initial_paid,2)
  or p_initial_payment_method is null or p_initial_payment_method not in ('cash','bank','jazzcash','easypaisa','other')
  or nullif(btrim(p_store_name),'') is null or length(btrim(p_store_name))<2 or length(p_store_name)>120
  or length(coalesce(p_store_mobile,''))>30 or length(coalesce(p_store_address,''))>300 then
  raise exception 'دکان، فروخت یا ادائیگی کی معلومات درست درج کریں۔' using errcode='22023';
 end if;
 if p_payment_method<>'credit' and p_initial_paid<>0 then
  raise exception 'ابتدائی ادھار وصولی صرف ادھار فروخت کے ساتھ درج ہو سکتی ہے۔' using errcode='22023';
 end if;
 if p_initial_paid>0 and p_payment_request_id is null then
  raise exception 'ابتدائی وصولی کے لیے منفرد شناخت درکار ہے۔' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('mpw-product-sale-request-'||p_sale_request_id::text,0));
 select * into v_existing from public.product_sales where request_id=p_sale_request_id;
 if found then
  if v_existing.sale_date is distinct from p_sale_date or v_existing.product_type is distinct from p_product_type
   or v_existing.quantity is distinct from p_quantity or v_existing.worker_id is distinct from p_worker_id
   or v_existing.unit_price is distinct from p_unit_price then
   raise exception 'درخواست کی شناخت پہلے مختلف فروخت کے لیے استعمال ہو چکی ہے۔' using errcode='23505';
  end if;
  v_existing_store_id:=case when v_existing.payment_method='credit' then v_existing.credit_store_id else v_existing.store_id end;
  if v_existing_store_id is null then
   raise exception 'یہ فروخت پہلے دکان کے بغیر محفوظ ہو چکی ہے؛ اسے دوبارہ نئی دکان سے منسلک نہیں کیا جا سکتا۔' using errcode='23505';
  end if;
  v_store_id:=v_existing_store_id;
 else
  insert into public.business_stores(store_name,mobile,address,created_by,credit_approved)
  values(btrim(p_store_name),nullif(btrim(coalesce(p_store_mobile,'')),''),nullif(btrim(coalesce(p_store_address,'')),''),auth.uid(),true)
  returning id into v_store_id;
 end if;
 if p_payment_method='credit' then
  v_sale:=private.record_product_sale_with_store_credit(p_sale_date,p_product_type,p_quantity,p_worker_id,p_unit_price,'credit',p_sale_request_id,v_store_id);
  v_sale_id:=(v_sale->>'sale_id')::bigint; v_total:=(v_sale->>'total_amount')::numeric;
  update public.product_sales set credit_due_date=null where id=v_sale_id and payment_method='credit';
  if p_initial_paid>v_total then
   raise exception 'وصول شدہ رقم کل فروخت سے زیادہ نہیں ہو سکتی۔' using errcode='23514';
  end if;
  if p_initial_paid>0 then
   v_payment:=private.record_store_credit_payment(v_sale_id,(now() at time zone 'Asia/Karachi')::date,
    p_initial_paid,p_initial_payment_method,p_payment_request_id,'فروخت کے وقت وصولی');
  end if;
  return v_sale||jsonb_build_object('store_id',v_store_id,'initial_paid',p_initial_paid,
   'remaining_due',greatest(v_total-p_initial_paid,0),
   'initial_payment_id',case when p_initial_paid>0 then (v_payment->>'payment_id')::bigint else null end);
 else
  v_sale:=private.record_product_sale_for_store(p_sale_date,p_product_type,p_quantity,p_worker_id,
   p_unit_price,p_payment_method,p_sale_request_id,v_store_id,null);
  return v_sale||jsonb_build_object('store_id',v_store_id,'initial_paid',0,'remaining_due',0);
 end if;
end;
$function$;
revoke all on function public.record_product_sale_with_new_store(date,text,integer,bigint,numeric,text,numeric,text,uuid,uuid,text,text,text) from public,anon;
grant execute on function public.record_product_sale_with_new_store(date,text,integer,bigint,numeric,text,numeric,text,uuid,uuid,text,text,text) to authenticated;
commit;