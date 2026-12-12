-- 6L prices are entered by the administrator per bottle; no fixed minimum applies.
-- 500ml and 1.5L retain their Rs.280 per-carton minimum.
-- Historical sales and notes are deliberately untouched.
begin;

create or replace function private.enforce_product_sale_minimum_price()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.product_type='6L' then
    if new.unit is distinct from 'bottle' or new.unit_price is null or new.unit_price<=0 then
      raise exception '6L کی فی بوتل اصل قیمت صفر سے زیادہ درج کریں۔'
        using errcode='23514';
    end if;
  elsif new.product_type in ('500ml','1.5L') then
    if new.unit is distinct from 'carton' or new.unit_price is null or new.unit_price<280 then
      raise exception '500ml اور 1.5L کی فی کارٹن قیمت کم از کم 280 روپے ہونی چاہیے۔'
        using errcode='23514';
    end if;
  else
    raise exception 'پروڈکٹ کی قسم درست نہیں۔' using errcode='22023';
  end if;
  return new;
end;
$function$;

create or replace function public.enforce_product_sale_price_floor()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.product_type in ('500ml','1.5L') then
    if new.unit is distinct from 'carton'
       or new.unit_price is null
       or new.unit_price<280 then
      raise exception '500ml/1.5L carton price cannot be below Rs.280.'
        using errcode='23514';
    end if;

    perform 1
    from public.product_settings ps
    where ps.product_type=new.product_type
      and ps.is_active=true;
    if not found then
      raise exception 'اس پروڈکٹ کی فعال قیمتوں کی سیٹنگ موجود نہیں۔'
        using errcode='23514';
    end if;
  elsif new.product_type='6L' then
    if new.unit is distinct from 'bottle'
       or new.unit_price is null
       or new.unit_price<=0 then
      raise exception '6L کی فی بوتل قیمت صفر سے زیادہ ہونی چاہیے۔'
        using errcode='23514';
    end if;
  else
    raise exception 'Invalid product type.'
      using errcode='22023';
  end if;

  new.total_amount := new.quantity * new.unit_price;
  return new;
end;
$function$;

create or replace function private.record_product_sale_for_store(
  p_sale_date date,
  p_product_type text,
  p_quantity integer,
  p_worker_id bigint,
  p_unit_price numeric,
  p_payment_method text,
  p_request_id uuid,
  p_store_id bigint,
  p_price_reason text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
  v_sale_id bigint;
  v_existing_store_id bigint;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن دکان کے ساتھ سیل محفوظ کر سکتا ہے۔'
      using errcode='42501';
  end if;

  if p_request_id is null then
    raise exception 'ہر سیل کے لیے منفرد درخواست شناخت لازمی ہے۔'
      using errcode='22023';
  end if;

  if p_store_id is not null and not exists (
    select 1 from public.business_stores s
    where s.id=p_store_id and s.is_active=true
  ) then
    raise exception 'منتخب دکان موجود نہیں یا غیر فعال ہے۔'
      using errcode='22023';
  end if;

  v_result:=private.record_product_sale(
    p_sale_date,p_product_type,p_quantity,p_worker_id,
    p_unit_price,p_payment_method,p_request_id
  );
  v_sale_id:=(v_result->>'sale_id')::bigint;

  select ps.store_id into v_existing_store_id
  from public.product_sales ps where ps.id=v_sale_id;

  if v_existing_store_id is not null
     and v_existing_store_id is distinct from p_store_id then
    raise exception 'یہ فروخت پہلے کسی دوسری دکان سے منسلک ہے۔'
      using errcode='23505';
  end if;

  if p_store_id is not null then
    update public.product_sales
    set store_id=p_store_id
    where id=v_sale_id and (store_id is null or store_id=p_store_id);

    if not found then
      raise exception 'فروخت کو دکان سے منسلک نہیں کیا جا سکا۔'
        using errcode='40001';
    end if;
  end if;

  return v_result || jsonb_build_object('store_id',p_store_id);
end;
$function$;

comment on function private.enforce_product_sale_minimum_price() is
  '6L per-bottle prices are admin-entered and must be positive only; 500ml/1.5L cartons remain >= Rs.280.';
comment on function public.enforce_product_sale_price_floor() is
  '6L per-bottle prices are admin-entered and must be positive only; 500ml/1.5L cartons remain >= Rs.280.';
comment on function private.record_product_sale_for_store(date,text,integer,bigint,numeric,text,uuid,bigint,text) is
  'p_price_reason is retained for RPC compatibility only and is ignored; 6L prices are entered by the admin per bottle.';

commit;
