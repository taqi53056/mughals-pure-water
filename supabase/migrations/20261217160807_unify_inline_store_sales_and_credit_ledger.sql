-- One inline shop identity per active name/contact/address; all shop sales use one atomic RPC.
CREATE OR REPLACE FUNCTION public.record_product_sale_with_new_store(
 p_sale_date date,
 p_product_type text,
 p_quantity integer,
 p_worker_id bigint,
 p_unit_price numeric,
 p_payment_method text,
 p_initial_paid numeric,
 p_initial_payment_method text,
 p_sale_request_id uuid,
 p_payment_request_id uuid,
 p_store_name text,
 p_store_mobile text,
 p_store_address text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
 v_store_id bigint;
 v_existing_store_id bigint;
 v_sale jsonb;
 v_sale_id bigint;
 v_total numeric(14,2);
 v_payment jsonb;
 v_existing public.product_sales%rowtype;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'صرف ایڈمن دکان کے ساتھ فروخت محفوظ کر سکتا ہے۔' using errcode='42501';
 end if;
 if p_sale_request_id is null or p_sale_date is null
  or p_product_type not in ('500ml','1.5L','6L')
  or p_quantity is null or p_quantity<=0
  or p_unit_price is null or p_unit_price<=0
  or p_payment_method not in ('cash','bank','jazzcash','easypaisa','other','credit')
  or p_initial_paid is null or p_initial_paid<0
  or p_initial_paid<>round(p_initial_paid,2)
  or p_initial_payment_method not in ('cash','bank','jazzcash','easypaisa','other')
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
  if v_existing.sale_date is distinct from p_sale_date
   or v_existing.product_type is distinct from p_product_type
   or v_existing.quantity is distinct from p_quantity
   or v_existing.worker_id is distinct from p_worker_id
   or v_existing.unit_price is distinct from p_unit_price
   or v_existing.payment_method is distinct from p_payment_method then
   raise exception 'درخواست کی شناخت پہلے مختلف فروخت کے لیے استعمال ہو چکی ہے۔' using errcode='23505';
  end if;
  v_existing_store_id:=case when v_existing.payment_method='credit' then v_existing.credit_store_id else v_existing.store_id end;
  if v_existing_store_id is null then
   raise exception 'یہ فروخت پہلے دکان کے بغیر محفوظ ہو چکی ہے؛ اسے دکان سے منسلک نہیں کیا جا سکتا۔' using errcode='23505';
  end if;
  v_store_id:=v_existing_store_id;
 else
  -- Serialize same shop identity so two simultaneous sales cannot create duplicate active accounts.
  perform pg_advisory_xact_lock(hashtextextended(
   'mpw-shop-identity-'||lower(btrim(p_store_name))||'|'||
   lower(btrim(coalesce(p_store_mobile,'')))||'|'||
   lower(btrim(coalesce(p_store_address,''))),0
  ));
  select s.id into v_store_id
  from public.business_stores s
  where s.is_active=true
    and lower(btrim(s.store_name))=lower(btrim(p_store_name))
    and lower(btrim(coalesce(s.mobile,'')))=lower(btrim(coalesce(p_store_mobile,'')))
    and lower(btrim(coalesce(s.address,'')))=lower(btrim(coalesce(p_store_address,'')))
  order by s.id desc
  limit 1
  for update;
  if v_store_id is null then
   insert into public.business_stores(store_name,mobile,address,created_by,credit_approved)
   values(btrim(p_store_name),nullif(btrim(coalesce(p_store_mobile,'')),''),nullif(btrim(coalesce(p_store_address,'')),''),auth.uid(),true)
   returning id into v_store_id;
  end if;
 end if;

 if p_payment_method='credit' then
  v_sale:=private.record_product_sale_with_store_credit(
   p_sale_date,p_product_type,p_quantity,p_worker_id,p_unit_price,'credit',p_sale_request_id,v_store_id
  );
  v_sale_id:=(v_sale->>'sale_id')::bigint;
  v_total:=(v_sale->>'total_amount')::numeric;
  update public.product_sales set credit_due_date=null where id=v_sale_id and payment_method='credit';
  if p_initial_paid>v_total then
   raise exception 'وصول شدہ رقم کل فروخت سے زیادہ نہیں ہو سکتی۔' using errcode='23514';
  end if;
  if p_initial_paid>0 then
   v_payment:=private.record_store_credit_payment(
    v_sale_id,(now() at time zone 'Asia/Karachi')::date,p_initial_paid,
    p_initial_payment_method,p_payment_request_id,'فروخت کے وقت وصولی'
   );
  end if;
  return v_sale||jsonb_build_object('store_id',v_store_id,'initial_paid',p_initial_paid,
   'remaining_due',greatest(v_total-p_initial_paid,0),
   'initial_payment_id',case when p_initial_paid>0 then (v_payment->>'payment_id')::bigint else null end);
 else
  v_sale:=private.record_product_sale_for_store(
   p_sale_date,p_product_type,p_quantity,p_worker_id,p_unit_price,p_payment_method,
   p_sale_request_id,v_store_id,null
  );
  return v_sale||jsonb_build_object('store_id',v_store_id,'initial_paid',0,'remaining_due',0);
 end if;
end;
$function$;

-- Derive return ownership from the linked sale, whether it was paid immediately or on credit.
CREATE OR REPLACE FUNCTION private.record_product_return_for_store(
 p_return_date date,p_product_type text,p_quantity integer,p_reason text,
 p_request_id uuid,p_store_id bigint,p_original_sale_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
 v_result jsonb;
 v_return_id bigint;
 v_sale public.product_sales%rowtype;
 v_existing_store_id bigint;
 v_existing_sale_id bigint;
 v_existing_return_id bigint;
 v_store_id bigint:=p_store_id;
 v_prior_returned integer:=0;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'صرف ایڈمن دکان کی واپسی درج کر سکتا ہے۔' using errcode='42501';
 end if;
 if p_store_id is not null and not exists(select 1 from public.business_stores s where s.id=p_store_id) then
  raise exception 'منتخب دکان کا ریکارڈ موجود نہیں۔' using errcode='22023';
 end if;
 select r.id into v_existing_return_id from public.product_returns r where r.request_id=p_request_id;
 if p_original_sale_id is not null then
  select * into v_sale from public.product_sales ps where ps.id=p_original_sale_id;
  if not found then raise exception 'اصل فروخت کا ریکارڈ موجود نہیں۔' using errcode='22023'; end if;
  if v_sale.product_type is distinct from p_product_type or v_sale.sale_date>p_return_date then
   raise exception 'اصل فروخت کی پروڈکٹ یا تاریخ واپسی کے ریکارڈ سے مطابقت نہیں رکھتی۔' using errcode='22023';
  end if;
  if coalesce(v_sale.store_id,v_sale.credit_store_id) is not null and v_store_id is not null
     and coalesce(v_sale.store_id,v_sale.credit_store_id) is distinct from v_store_id then
   raise exception 'منتخب دکان اصل فروخت کی دکان سے مختلف ہے۔' using errcode='23514';
  end if;
  v_store_id:=coalesce(v_store_id,v_sale.store_id,v_sale.credit_store_id);
  select coalesce(sum(r.quantity),0)::integer into v_prior_returned
  from public.product_returns r
  where r.original_sale_id=p_original_sale_id and (v_existing_return_id is null or r.id<>v_existing_return_id);
  if p_quantity>greatest(v_sale.quantity::integer*
    case p_product_type when '500ml' then 24 when '1.5L' then 12 else 1 end-v_prior_returned,0) then
   raise exception 'واپسی کی مقدار اصل فروخت میں باقی بوتلوں سے زیادہ ہے۔' using errcode='23514';
  end if;
  if v_store_id is not null and coalesce(v_sale.store_id,v_sale.credit_store_id) is null then
   update public.product_sales set store_id=v_store_id where id=p_original_sale_id and store_id is null and credit_store_id is null;
  end if;
 end if;
 v_result:=private.record_product_return(p_return_date,p_product_type,p_quantity,p_reason,p_request_id);
 v_return_id:=(v_result->>'return_id')::bigint;
 select r.store_id,r.original_sale_id into v_existing_store_id,v_existing_sale_id
 from public.product_returns r where r.id=v_return_id;
 if v_existing_store_id is not null and v_existing_store_id is distinct from v_store_id then
  raise exception 'یہ واپسی پہلے کسی دوسری دکان سے منسلک ہے۔' using errcode='23505';
 end if;
 if v_existing_sale_id is not null and v_existing_sale_id is distinct from p_original_sale_id then
  raise exception 'یہ واپسی پہلے کسی دوسری اصل فروخت سے منسلک ہے۔' using errcode='23505';
 end if;
 update public.product_returns set store_id=coalesce(store_id,v_store_id),
  original_sale_id=coalesce(original_sale_id,p_original_sale_id) where id=v_return_id;
 return v_result||jsonb_build_object('store_id',v_store_id,'original_sale_id',p_original_sale_id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.link_product_return_store(
 p_return_id bigint,p_store_id bigint,p_original_sale_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
 v_return public.product_returns%rowtype;
 v_sale public.product_sales%rowtype;
 v_store_id bigint:=p_store_id;
 v_sale_store_id bigint;
 v_prior_returned integer:=0;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'صرف ایڈمن پرانی واپسی کو اصل فروخت سے منسلک کر سکتا ہے۔' using errcode='42501';
 end if;
 select * into v_return from public.product_returns r where r.id=p_return_id;
 if not found then raise exception 'واپسی کا ریکارڈ موجود نہیں۔' using errcode='22023'; end if;
 if p_store_id is not null and not exists(select 1 from public.business_stores s where s.id=p_store_id) then
  raise exception 'منتخب دکان کا ریکارڈ موجود نہیں۔' using errcode='22023';
 end if;
 if p_original_sale_id is not null then
  select * into v_sale from public.product_sales ps where ps.id=p_original_sale_id;
  if not found then raise exception 'اصل فروخت کا ریکارڈ موجود نہیں۔' using errcode='22023'; end if;
  if v_sale.product_type is distinct from v_return.product_type or v_sale.sale_date>v_return.return_date then
   raise exception 'اصل فروخت کی پروڈکٹ یا تاریخ واپسی سے مطابقت نہیں رکھتی۔' using errcode='22023';
  end if;
  v_sale_store_id:=coalesce(v_sale.store_id,v_sale.credit_store_id);
  v_store_id:=coalesce(v_store_id,v_sale_store_id,v_return.store_id);
  if v_sale_store_id is not null and v_store_id is not null and v_sale_store_id is distinct from v_store_id then
   raise exception 'اصل فروخت کسی دوسری دکان سے منسلک ہے۔' using errcode='23514';
  end if;
  select coalesce(sum(r.quantity),0)::integer into v_prior_returned
  from public.product_returns r where r.original_sale_id=p_original_sale_id and r.id<>p_return_id;
  if v_return.quantity>greatest(v_sale.quantity::integer*
   case v_return.product_type when '500ml' then 24 when '1.5L' then 12 else 1 end-v_prior_returned,0) then
   raise exception 'اس اصل فروخت کے مقابلے میں واپسی کی مقدار زیادہ ہے۔' using errcode='23514';
  end if;
  if v_sale_store_id is null and v_store_id is not null then
   update public.product_sales set store_id=v_store_id where id=p_original_sale_id and store_id is null and credit_store_id is null;
  end if;
 end if;
 v_store_id:=coalesce(v_store_id,v_return.store_id);
 if v_store_id is null then
  raise exception 'اصل فروخت منتخب کریں تاکہ دکان خود بخود معلوم ہو سکے۔' using errcode='22023';
 end if;
 if v_return.store_id is not null and v_return.store_id<>v_store_id then
  raise exception 'یہ واپسی پہلے کسی دوسری دکان سے منسلک ہے۔' using errcode='23505';
 end if;
 if v_return.original_sale_id is not null and v_return.original_sale_id is distinct from p_original_sale_id then
  raise exception 'یہ واپسی پہلے کسی دوسری اصل فروخت سے منسلک ہے۔' using errcode='23505';
 end if;
 update public.product_returns set store_id=v_store_id,original_sale_id=coalesce(original_sale_id,p_original_sale_id)
 where id=p_return_id;
 return jsonb_build_object('return_id',p_return_id,'store_id',v_store_id,'original_sale_id',p_original_sale_id,'linked',true);
end;
$function$;