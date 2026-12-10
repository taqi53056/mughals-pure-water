-- Link cash product sales and warranty returns to a reusable store register.
-- Existing rows remain unchanged; historical store/sale links are nullable.
begin;

alter table public.product_sales
  add column if not exists store_id bigint
  references public.business_stores(id) on delete restrict;

alter table public.product_returns
  add column if not exists store_id bigint
  references public.business_stores(id) on delete restrict,
  add column if not exists original_sale_id bigint
  references public.product_sales(id) on delete restrict,
  add column if not exists defective_status text not null default 'pending_inspection'
  check (defective_status in ('pending_inspection','returned_to_supplier','disposed')),
  add column if not exists disposition_date date,
  add column if not exists disposition_notes text;

create index if not exists product_sales_store_sale_date_idx
  on public.product_sales(store_id, sale_date desc)
  where store_id is not null;

create index if not exists product_returns_store_return_date_idx
  on public.product_returns(store_id, return_date desc)
  where store_id is not null;

create index if not exists product_returns_original_sale_id_idx
  on public.product_returns(original_sale_id)
  where original_sale_id is not null;

create or replace function private.enforce_product_sale_minimum_price()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_reason text;
begin
  if new.product_type='6L' then
    if new.unit is distinct from 'bottle' or new.unit_price is null or new.unit_price<=0 then
      raise exception '6L کی فی بوتل اصل قیمت صفر سے زیادہ درج کریں۔'
        using errcode='23514';
    end if;
    if new.unit_price<55 then
      v_reason:=nullif(btrim(current_setting('mpw.special_6l_price_reason',true)),'');
      if v_reason is null or length(v_reason)>200 then
        raise exception '6L کی 55 روپے سے کم خصوصی قیمت کے لیے وجہ لازمی ہے۔'
          using errcode='23514';
      end if;
      new.notes:=v_reason;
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
  v_existing_notes text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن دکان کے ساتھ سیل محفوظ کر سکتا ہے۔'
      using errcode='42501';
  end if;

  if p_request_id is null then
    raise exception 'ہر سیل کے لیے منفرد درخواست شناخت لازمی ہے۔'
      using errcode='22023';
  end if;

  if p_price_reason is not null and length(btrim(p_price_reason))>200 then
    raise exception 'خصوصی قیمت کی وجہ 200 حروف سے زیادہ نہیں ہو سکتی۔'
      using errcode='22023';
  end if;
  if p_product_type='6L' and p_unit_price<55
     and nullif(btrim(p_price_reason),'') is null then
    raise exception '6L کی 55 روپے سے کم خصوصی قیمت کے لیے وجہ لازمی ہے۔'
      using errcode='22023';
  end if;

  if p_store_id is not null and not exists (
    select 1 from public.business_stores s
    where s.id=p_store_id and s.is_active=true
  ) then
    raise exception 'منتخب دکان موجود نہیں یا غیر فعال ہے۔'
      using errcode='22023';
  end if;

  perform set_config(
    'mpw.special_6l_price_reason',
    coalesce(nullif(btrim(p_price_reason),''),''),
    true
  );
  v_result:=private.record_product_sale(
    p_sale_date,p_product_type,p_quantity,p_worker_id,
    p_unit_price,p_payment_method,p_request_id
  );
  perform set_config('mpw.special_6l_price_reason','',true);
  v_sale_id:=(v_result->>'sale_id')::bigint;

  select ps.store_id,ps.notes into v_existing_store_id,v_existing_notes
  from public.product_sales ps where ps.id=v_sale_id;

  if p_product_type='6L' and p_unit_price<55
     and v_existing_notes is distinct from btrim(p_price_reason) then
    raise exception 'اس درخواست کی سابقہ سیل کی خصوصی قیمت کی وجہ مختلف ہے۔'
      using errcode='23505';
  end if;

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

create or replace function public.record_product_sale_for_store(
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
security invoker
set search_path to ''
as $function$
begin
  return private.record_product_sale_for_store(
    p_sale_date,p_product_type,p_quantity,p_worker_id,
    p_unit_price,p_payment_method,p_request_id,p_store_id,p_price_reason
  );
end;
$function$;

create or replace function private.record_product_return_for_store(
  p_return_date date,
  p_product_type text,
  p_quantity integer,
  p_reason text,
  p_request_id uuid,
  p_store_id bigint,
  p_original_sale_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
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
    raise exception 'صرف ایڈمن دکان کی واپسی درج کر سکتا ہے۔'
      using errcode='42501';
  end if;

  if p_store_id is not null and not exists (
    select 1 from public.business_stores s
    where s.id=p_store_id
  ) then
    raise exception 'منتخب دکان کا ریکارڈ موجود نہیں۔'
      using errcode='22023';
  end if;

  select r.id into v_existing_return_id
  from public.product_returns r
  where r.request_id=p_request_id;

  if p_original_sale_id is not null then
    select * into v_sale
    from public.product_sales ps
    where ps.id=p_original_sale_id;

    if not found then
      raise exception 'اصل فروخت کا ریکارڈ موجود نہیں۔'
        using errcode='22023';
    end if;

    if v_sale.product_type is distinct from p_product_type
       or v_sale.sale_date>p_return_date then
      raise exception 'اصل فروخت کی پروڈکٹ یا تاریخ واپسی کے ریکارڈ سے مطابقت نہیں رکھتی۔'
        using errcode='22023';
    end if;

    if v_sale.store_id is not null and v_store_id is not null
       and v_sale.store_id is distinct from v_store_id then
      raise exception 'منتخب دکان اصل فروخت کی دکان سے مختلف ہے۔'
        using errcode='23514';
    end if;

    v_store_id:=coalesce(v_store_id,v_sale.store_id);

    select coalesce(sum(r.quantity),0)::integer
      into v_prior_returned
    from public.product_returns r
    where r.original_sale_id=p_original_sale_id
      and (v_existing_return_id is null or r.id<>v_existing_return_id);

    if p_quantity>greatest(
      v_sale.quantity::integer *
        case p_product_type when '500ml' then 24 when '1.5L' then 12 else 1 end
      - v_prior_returned,0
    ) then
      raise exception 'واپسی کی مقدار اصل فروخت میں باقی بوتلوں سے زیادہ ہے۔'
        using errcode='23514';
    end if;

    if v_store_id is not null and v_sale.store_id is null then
      update public.product_sales
      set store_id=v_store_id
      where id=p_original_sale_id and store_id is null;
    end if;
  end if;

  v_result:=private.record_product_return(
    p_return_date,p_product_type,p_quantity,p_reason,p_request_id
  );
  v_return_id:=(v_result->>'return_id')::bigint;

  select r.store_id,r.original_sale_id
    into v_existing_store_id,v_existing_sale_id
  from public.product_returns r
  where r.id=v_return_id;

  if v_existing_store_id is not null
     and v_existing_store_id is distinct from v_store_id then
    raise exception 'یہ واپسی پہلے کسی دوسری دکان سے منسلک ہے۔'
      using errcode='23505';
  end if;

  if v_existing_sale_id is not null
     and v_existing_sale_id is distinct from p_original_sale_id then
    raise exception 'یہ واپسی پہلے کسی دوسری اصل فروخت سے منسلک ہے۔'
      using errcode='23505';
  end if;

  update public.product_returns
  set store_id=coalesce(store_id,v_store_id),
      original_sale_id=coalesce(original_sale_id,p_original_sale_id)
  where id=v_return_id;

  return v_result || jsonb_build_object(
    'store_id',v_store_id,
    'original_sale_id',p_original_sale_id
  );
end;
$function$;

create or replace function public.record_product_return_for_store(
  p_return_date date,
  p_product_type text,
  p_quantity integer,
  p_reason text,
  p_request_id uuid,
  p_store_id bigint,
  p_original_sale_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  return private.record_product_return_for_store(
    p_return_date,p_product_type,p_quantity,p_reason,p_request_id,
    p_store_id,p_original_sale_id
  );
end;
$function$;


create or replace function private.link_product_sale_store(
  p_sale_id bigint,
  p_store_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_existing_store_id bigint;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن پرانی فروخت کو دکان سے منسلک کر سکتا ہے۔'
      using errcode='42501';
  end if;
  if p_sale_id is null or p_store_id is null
     or not exists(select 1 from public.business_stores s where s.id=p_store_id) then
    raise exception 'فروخت اور موجود دکان منتخب کریں۔'
      using errcode='22023';
  end if;
  select ps.store_id into v_existing_store_id
  from public.product_sales ps where ps.id=p_sale_id;
  if not found then
    raise exception 'فروخت کا ریکارڈ موجود نہیں۔' using errcode='22023';
  end if;
  if v_existing_store_id is not null and v_existing_store_id<>p_store_id then
    raise exception 'یہ فروخت پہلے کسی دوسری دکان سے منسلک ہے۔' using errcode='23505';
  end if;
  update public.product_sales set store_id=p_store_id
  where id=p_sale_id and (store_id is null or store_id=p_store_id);
  return jsonb_build_object('sale_id',p_sale_id,'store_id',p_store_id,'linked',true);
end;
$function$;

create or replace function public.link_product_sale_store(
  p_sale_id bigint,
  p_store_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  return private.link_product_sale_store(p_sale_id,p_store_id);
end;
$function$;

create or replace function private.link_product_return_store(
  p_return_id bigint,
  p_store_id bigint,
  p_original_sale_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_return public.product_returns%rowtype;
  v_sale public.product_sales%rowtype;
  v_store_id bigint:=p_store_id;
  v_prior_returned integer:=0;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن پرانی واپسی کو دکان اور اصل فروخت سے منسلک کر سکتا ہے۔'
      using errcode='42501';
  end if;
  select * into v_return from public.product_returns r where r.id=p_return_id;
  if not found then
    raise exception 'واپسی کا ریکارڈ موجود نہیں۔' using errcode='22023';
  end if;
  if p_store_id is not null and not exists(
    select 1 from public.business_stores s where s.id=p_store_id
  ) then
    raise exception 'منتخب دکان کا ریکارڈ موجود نہیں۔' using errcode='22023';
  end if;
  if p_original_sale_id is not null then
    select * into v_sale from public.product_sales ps where ps.id=p_original_sale_id;
    if not found then
      raise exception 'اصل فروخت کا ریکارڈ موجود نہیں۔' using errcode='22023';
    end if;
    if v_sale.product_type is distinct from v_return.product_type
       or v_sale.sale_date>v_return.return_date then
      raise exception 'اصل فروخت کی پروڈکٹ یا تاریخ واپسی سے مطابقت نہیں رکھتی۔'
        using errcode='22023';
    end if;
    v_store_id:=coalesce(v_store_id,v_sale.store_id,v_return.store_id);
    if v_sale.store_id is not null and v_store_id is not null
       and v_sale.store_id is distinct from v_store_id then
      raise exception 'اصل فروخت کسی دوسری دکان سے منسلک ہے۔' using errcode='23514';
    end if;
    select coalesce(sum(r.quantity),0)::integer into v_prior_returned
    from public.product_returns r
    where r.original_sale_id=p_original_sale_id and r.id<>p_return_id;
    if v_return.quantity>greatest(
      v_sale.quantity::integer *
        case v_return.product_type when '500ml' then 24 when '1.5L' then 12 else 1 end
      - v_prior_returned,0
    ) then
      raise exception 'اس اصل فروخت کے مقابلے میں واپسی کی مقدار زیادہ ہے۔'
        using errcode='23514';
    end if;
    if v_store_id is not null and v_sale.store_id is null then
      update public.product_sales set store_id=v_store_id
      where id=p_original_sale_id and store_id is null;
    end if;
  end if;
  v_store_id:=coalesce(v_store_id,v_return.store_id);
  if v_store_id is null then
    raise exception 'دکان یا اصل فروخت میں سے کم از کم ایک منتخب کریں۔'
      using errcode='22023';
  end if;
  if v_return.store_id is not null and v_return.store_id<>v_store_id then
    raise exception 'یہ واپسی پہلے کسی دوسری دکان سے منسلک ہے۔' using errcode='23505';
  end if;
  if v_return.original_sale_id is not null
     and v_return.original_sale_id is distinct from p_original_sale_id then
    raise exception 'یہ واپسی پہلے کسی دوسری اصل فروخت سے منسلک ہے۔' using errcode='23505';
  end if;
  update public.product_returns
  set store_id=v_store_id,
      original_sale_id=coalesce(original_sale_id,p_original_sale_id)
  where id=p_return_id;
  return jsonb_build_object('return_id',p_return_id,'store_id',v_store_id,
    'original_sale_id',p_original_sale_id,'linked',true);
end;
$function$;

create or replace function public.link_product_return_store(
  p_return_id bigint,
  p_store_id bigint,
  p_original_sale_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  return private.link_product_return_store(
    p_return_id,p_store_id,p_original_sale_id
  );
end;
$function$;


create or replace function private.update_product_return_disposition(
  p_return_id bigint,
  p_status text,
  p_disposition_date date,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_return_date date;
  v_effective_date date;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف ایڈمن خراب بوتل کی حیثیت تبدیل کر سکتا ہے۔'
      using errcode='42501';
  end if;
  if p_status not in ('pending_inspection','returned_to_supplier','disposed') then
    raise exception 'خراب بوتل کی حیثیت درست منتخب کریں۔'
      using errcode='22023';
  end if;
  if p_notes is not null and length(btrim(p_notes))>300 then
    raise exception 'تفصیل 300 حروف سے زیادہ نہیں ہو سکتی۔'
      using errcode='22023';
  end if;
  select r.return_date into v_return_date
  from public.product_returns r where r.id=p_return_id;
  if not found then
    raise exception 'واپسی کا ریکارڈ موجود نہیں۔'
      using errcode='22023';
  end if;

  if p_status='pending_inspection' then
    v_effective_date:=null;
  else
    if p_disposition_date is null
       or p_disposition_date<v_return_date
       or p_disposition_date>(now() at time zone 'Asia/Karachi')::date then
      raise exception 'سپلائر کو واپسی یا تلف کرنے کی درست تاریخ درج کریں۔'
        using errcode='22023';
    end if;
    v_effective_date:=p_disposition_date;
  end if;

  update public.product_returns
  set defective_status=p_status,
      disposition_date=v_effective_date,
      disposition_notes=nullif(btrim(p_notes),'')
  where id=p_return_id;

  return jsonb_build_object(
    'return_id',p_return_id,
    'defective_status',p_status,
    'disposition_date',v_effective_date
  );
end;
$function$;

create or replace function public.update_product_return_disposition(
  p_return_id bigint,
  p_status text,
  p_disposition_date date,
  p_notes text
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  return private.update_product_return_disposition(
    p_return_id,p_status,p_disposition_date,p_notes
  );
end;
$function$;

revoke all on function private.update_product_return_disposition(bigint,text,date,text) from public, anon;
revoke all on function public.update_product_return_disposition(bigint,text,date,text) from public, anon;
revoke all on function private.link_product_sale_store(bigint,bigint) from public, anon;
revoke all on function private.link_product_return_store(bigint,bigint,bigint) from public, anon;
revoke all on function public.link_product_sale_store(bigint,bigint) from public, anon;
revoke all on function public.link_product_return_store(bigint,bigint,bigint) from public, anon;

revoke all on function private.record_product_sale_for_store(date,text,integer,bigint,numeric,text,uuid,bigint,text) from public, anon;
revoke all on function private.record_product_return_for_store(date,text,integer,text,uuid,bigint,bigint) from public, anon;
revoke all on function public.record_product_sale_for_store(date,text,integer,bigint,numeric,text,uuid,bigint,text) from public, anon;
revoke all on function public.record_product_return_for_store(date,text,integer,text,uuid,bigint,bigint) from public, anon;

grant execute on function private.update_product_return_disposition(bigint,text,date,text) to authenticated;
grant execute on function public.update_product_return_disposition(bigint,text,date,text) to authenticated;
grant execute on function private.link_product_sale_store(bigint,bigint) to authenticated;
grant execute on function private.link_product_return_store(bigint,bigint,bigint) to authenticated;
grant execute on function private.record_product_sale_for_store(date,text,integer,bigint,numeric,text,uuid,bigint,text) to authenticated;
grant execute on function private.record_product_return_for_store(date,text,integer,text,uuid,bigint,bigint) to authenticated;
grant execute on function public.link_product_sale_store(bigint,bigint) to authenticated;
grant execute on function public.link_product_return_store(bigint,bigint,bigint) to authenticated;
grant execute on function public.record_product_sale_for_store(date,text,integer,bigint,numeric,text,uuid,bigint,text) to authenticated;
grant execute on function public.record_product_return_for_store(date,text,integer,text,uuid,bigint,bigint) to authenticated;

commit;
