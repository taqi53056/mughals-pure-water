begin;

create table private.assistant_copilot_drafts (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete restrict,
  intent text not null check (intent = 'raw_material_purchase'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  preview jsonb not null check (jsonb_typeof(preview) = 'object'),
  request_id uuid not null unique,
  cap_request_id uuid unique,
  status text not null default 'awaiting_confirmation'
    check (status in ('awaiting_confirmation','saved','expired','cancelled')),
  result jsonb,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at timestamptz not null,
  confirmed_at timestamptz,
  constraint assistant_copilot_draft_saved_result_check check (
    (status = 'saved' and result is not null and confirmed_at is not null)
    or
    (status <> 'saved' and result is null and confirmed_at is null)
  )
);

create index assistant_copilot_drafts_owner_status_idx
  on private.assistant_copilot_drafts(created_by,status,created_at desc);

create table private.assistant_copilot_draft_events (
  id bigint generated always as identity primary key,
  draft_id uuid not null references private.assistant_copilot_drafts(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('prepared','confirmed','expired','cancelled')),
  request_id uuid not null,
  result_id bigint,
  event_at timestamptz not null default pg_catalog.clock_timestamp(),
  metadata jsonb not null default '{}'::jsonb
);

create index assistant_copilot_draft_events_draft_idx
  on private.assistant_copilot_draft_events(draft_id,event_at);

alter table private.assistant_copilot_drafts enable row level security;
alter table private.assistant_copilot_drafts force row level security;
alter table private.assistant_copilot_draft_events enable row level security;
alter table private.assistant_copilot_draft_events force row level security;

revoke all on private.assistant_copilot_drafts from public, anon, authenticated;
revoke all on private.assistant_copilot_draft_events from public, anon, authenticated;
revoke all on sequence private.assistant_copilot_draft_events_id_seq from public, anon, authenticated;

create or replace function private.audit_assistant_copilot_draft()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_event_type text;
  v_result_id bigint;
begin
  if tg_op = 'INSERT' then
    v_event_type := 'prepared';
  elsif old.status is distinct from new.status then
    v_event_type := case new.status
      when 'saved' then 'confirmed'
      when 'expired' then 'expired'
      when 'cancelled' then 'cancelled'
      else null
    end;
  else
    return new;
  end if;

  if new.result is not null then
    v_result_id := nullif(new.result->>'primary_id','')::bigint;
  end if;

  insert into private.assistant_copilot_draft_events(
    draft_id,actor_user_id,event_type,request_id,result_id,metadata
  ) values (
    new.id,auth.uid(),v_event_type,new.request_id,v_result_id,
    jsonb_build_object(
      'intent',new.intent,
      'status',new.status,
      'paired_cap_id',case when new.result is null then null else new.result->>'paired_cap_id' end
    )
  );

  return new;
end;
$function$;

create or replace function private.guard_assistant_copilot_draft_immutable()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.id is distinct from old.id
     or new.created_by is distinct from old.created_by
     or new.intent is distinct from old.intent
     or new.payload is distinct from old.payload
     or new.preview is distinct from old.preview
     or new.request_id is distinct from old.request_id
     or new.cap_request_id is distinct from old.cap_request_id
     or new.created_at is distinct from old.created_at
     or new.expires_at is distinct from old.expires_at then
    raise exception 'ڈرافٹ کی اصل تفصیل تبدیل نہیں کی جا سکتی۔' using errcode='55000';
  end if;

  if old.status <> 'awaiting_confirmation'
     or new.status not in ('saved','expired','cancelled') then
    raise exception 'ڈرافٹ کی موجودہ حالت سے یہ تبدیلی اجازت یافتہ نہیں۔' using errcode='55000';
  end if;

  return new;
end;
$function$;

create trigger assistant_copilot_draft_immutable_guard
before update on private.assistant_copilot_drafts
for each row execute function private.guard_assistant_copilot_draft_immutable();

create trigger assistant_copilot_draft_audit
after insert or update of status on private.assistant_copilot_drafts
for each row execute function private.audit_assistant_copilot_draft();

create or replace function public.prepare_assistant_raw_material_purchase(
  p_purchase jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_type text;
  v_record_type text;
  v_unit text;
  v_pair_type text;
  v_date date;
  v_quantity numeric;
  v_amount numeric;
  v_supplier text;
  v_payment text;
  v_details text;
  v_payload jsonb;
  v_preview jsonb;
  v_request_id uuid;
  v_cap_request_id uuid;
  v_draft_id uuid;
  v_expires_at timestamptz;
  v_pending_count integer;
begin
  if auth.uid() is null or not public.is_admin() or not public.is_assistant_admin() then
    raise exception 'Forbidden' using errcode='42501';
  end if;

  if p_purchase is null or jsonb_typeof(p_purchase) <> 'object' then
    raise exception 'خام مال کی خریداری کی تفصیل درست نہیں۔' using errcode='22023';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_object_keys(p_purchase) as supplied(key)
    where supplied.key not in (
      'record_type','material_type','purchase_date','quantity','unit',
      'total_amount','supplier','payment_method','details'
    )
  ) then
    raise exception 'خریداری کی درخواست میں غیر متعلقہ فیلڈ موجود ہے۔' using errcode='22023';
  end if;

  v_type := p_purchase->>'material_type';
  v_record_type := p_purchase->>'record_type';
  v_date := nullif(p_purchase->>'purchase_date','')::date;
  v_quantity := nullif(p_purchase->>'quantity','')::numeric;
  v_amount := nullif(p_purchase->>'total_amount','')::numeric;
  v_supplier := nullif(btrim(p_purchase->>'supplier'),'');
  v_payment := p_purchase->>'payment_method';
  v_details := nullif(btrim(p_purchase->>'details'),'');

  v_unit := case v_type
    when 'bottle_500ml' then 'bottle'
    when 'bottle_1_5l' then 'bottle'
    when 'bottle_6l' then 'bottle'
    when 'cap_500ml' then 'piece'
    when 'cap_1_5l' then 'piece'
    when 'cap_6l' then 'piece'
    when 'cap_19l' then 'piece'
    when 'carton_500ml' then 'carton'
    when 'carton_1_5l' then 'carton'
    when 'tape_bundle' then 'bundle'
    when 'sticker' then 'piece'
    when 'sticker_500ml' then 'kg'
    when 'sticker_1_5l_6l' then 'kg'
    else null
  end;

  v_pair_type := case v_type
    when 'bottle_500ml' then 'cap_500ml'
    when 'bottle_1_5l' then 'cap_1_5l'
    when 'bottle_6l' then 'cap_6l'
    else null
  end;

  if v_type is null or v_unit is null
     or v_record_type is null or v_record_type not in ('purchase','free_claim')
     or v_date is null
     or v_quantity is null or v_quantity <= 0
     or v_quantity::text in ('NaN','Infinity','-Infinity')
     or v_amount is null
     or v_amount::text in ('NaN','Infinity','-Infinity')
     or v_payment is null
     or p_purchase->>'unit' is distinct from v_unit
     or (v_supplier is not null and length(v_supplier)>120)
     or (v_details is not null and length(v_details)>300) then
    raise exception 'خام مال کی قسم، تاریخ، مقدار، اکائی یا رقم درست درج کریں۔' using errcode='22023';
  end if;

  if v_date > (pg_catalog.timezone('Asia/Karachi',pg_catalog.now()))::date then
    raise exception 'مستقبل کی تاریخ پر خریداری درج نہیں ہو سکتی۔' using errcode='22023';
  end if;

  if v_type in ('sticker_500ml','sticker_1_5l_6l') then
    if v_quantity > 100000 or v_quantity <> round(v_quantity,3) then
      raise exception 'اسٹیکر کی مقدار زیادہ سے زیادہ تین اعشاری جگہوں تک درج کریں۔' using errcode='22023';
    end if;
  elsif v_quantity <> trunc(v_quantity) then
    raise exception 'اس خام مال کی مقدار مکمل عدد میں درج کریں۔' using errcode='22023';
  end if;

  if v_record_type='purchase' then
    if v_amount <= 0 or v_payment not in ('cash','bank','jazzcash','easypaisa','other') then
      raise exception 'خریداری کی رقم یا ادائیگی کا طریقہ درست نہیں۔' using errcode='22023';
    end if;
  elsif v_amount <> 0 or v_payment <> 'free' then
    raise exception 'مفت کلیم کے لیے رقم صفر اور ادائیگی free ہونی چاہیے۔' using errcode='22023';
  end if;

  if exists (
    select 1 from public.business_month_closings c
    where c.month_start=pg_catalog.date_trunc('month',v_date)::date
      and c.status='closed'
  ) then
    raise exception 'بند مہینے میں خام مال کی نئی خریداری درج نہیں ہو سکتی۔' using errcode='55000';
  end if;

  select count(*)::integer into v_pending_count
  from private.assistant_copilot_drafts d
  where d.created_by=auth.uid()
    and d.status='awaiting_confirmation'
    and d.expires_at>pg_catalog.clock_timestamp();

  if v_pending_count>=5 then
    raise exception 'پہلے موجودہ زیرِ تصدیق ڈرافٹ مکمل یا منسوخ کریں۔' using errcode='54000';
  end if;

  v_payload:=jsonb_build_object(
    'record_type',v_record_type,
    'material_type',v_type,
    'purchase_date',v_date,
    'quantity',v_quantity,
    'unit',v_unit,
    'total_amount',v_amount,
    'supplier',v_supplier,
    'payment_method',v_payment,
    'details',v_details
  );

  v_preview:=jsonb_build_object(
    'record_type',v_record_type,
    'material_type',v_type,
    'purchase_date',v_date,
    'quantity',v_quantity,
    'unit',v_unit,
    'total_amount',v_amount,
    'supplier',v_supplier,
    'payment_method',v_payment,
    'details',v_details,
    'paired_cap_type',v_pair_type,
    'paired_cap_amount',case when v_pair_type is null then null else 0 end
  );

  v_request_id:=pg_catalog.gen_random_uuid();
  if v_pair_type is not null then
    v_cap_request_id:=pg_catalog.gen_random_uuid();
  end if;

  v_expires_at:=pg_catalog.clock_timestamp()+interval '10 minutes';

  insert into private.assistant_copilot_drafts(
    created_by,intent,payload,preview,request_id,cap_request_id,expires_at
  ) values (
    auth.uid(),'raw_material_purchase',v_payload,v_preview,
    v_request_id,v_cap_request_id,v_expires_at
  )
  returning id into v_draft_id;

  return jsonb_build_object(
    'status','awaiting_confirmation',
    'draft_id',v_draft_id,
    'expires_at',v_expires_at,
    'preview',v_preview
  );
end;
$function$;

create or replace function public.confirm_assistant_raw_material_purchase(
  p_draft_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_draft private.assistant_copilot_drafts%rowtype;
  v_result jsonb;
begin
  if auth.uid() is null or not public.is_admin() or not public.is_assistant_admin() then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if p_draft_id is null then
    raise exception 'ڈرافٹ شناخت درست نہیں۔' using errcode='22023';
  end if;

  select * into v_draft
  from private.assistant_copilot_drafts d
  where d.id=p_draft_id and d.created_by=auth.uid()
  for update;

  if not found then
    raise exception 'ڈرافٹ دستیاب نہیں یا اس اکاؤنٹ سے تعلق نہیں رکھتا۔' using errcode='42501';
  end if;

  if v_draft.status='saved' then
    return jsonb_build_object(
      'status','saved','draft_id',v_draft.id,
      'already_confirmed',true,'result',v_draft.result
    );
  end if;

  if v_draft.status='cancelled' then
    return jsonb_build_object('status','cancelled','draft_id',v_draft.id);
  end if;

  if v_draft.status='expired' then
    return jsonb_build_object('status','expired','draft_id',v_draft.id);
  end if;

  if v_draft.expires_at<=pg_catalog.clock_timestamp() then
    update private.assistant_copilot_drafts
       set status='expired'
     where id=v_draft.id;
    return jsonb_build_object('status','expired','draft_id',v_draft.id);
  end if;

  v_result:=public.save_raw_material_purchase_atomic(
    v_draft.payload,v_draft.request_id,v_draft.cap_request_id
  );

  update private.assistant_copilot_drafts
     set status='saved',
         result=v_result,
         confirmed_at=pg_catalog.clock_timestamp()
   where id=v_draft.id;

  return jsonb_build_object(
    'status','saved','draft_id',v_draft.id,
    'already_confirmed',false,'result',v_result
  );
end;
$function$;

create or replace function public.cancel_assistant_raw_material_purchase_draft(
  p_draft_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_draft private.assistant_copilot_drafts%rowtype;
begin
  if auth.uid() is null or not public.is_admin() or not public.is_assistant_admin() then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if p_draft_id is null then
    raise exception 'ڈرافٹ شناخت درست نہیں۔' using errcode='22023';
  end if;

  select * into v_draft
  from private.assistant_copilot_drafts d
  where d.id=p_draft_id and d.created_by=auth.uid()
  for update;

  if not found then
    raise exception 'ڈرافٹ دستیاب نہیں یا اس اکاؤنٹ سے تعلق نہیں رکھتا۔' using errcode='42501';
  end if;

  if v_draft.status='awaiting_confirmation' then
    update private.assistant_copilot_drafts
       set status='cancelled'
     where id=v_draft.id;
    return jsonb_build_object('status','cancelled','draft_id',v_draft.id);
  end if;

  return jsonb_build_object('status',v_draft.status,'draft_id',v_draft.id);
end;
$function$;

create or replace function public.list_assistant_raw_material_purchase_drafts()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not public.is_admin() or not public.is_assistant_admin() then
    raise exception 'Forbidden' using errcode='42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'draft_id',d.id,
        'status',d.status,
        'preview',d.preview,
        'created_at',d.created_at,
        'expires_at',d.expires_at,
        'result',d.result
      ) order by d.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from (
    select d.*
    from private.assistant_copilot_drafts d
    where d.created_by=auth.uid()
      and d.status in ('awaiting_confirmation','saved','expired','cancelled')
      and d.created_at>pg_catalog.clock_timestamp()-interval '7 days'
    order by d.created_at desc
    limit 20
  ) d;

  return v_result;
end;
$function$;

revoke all on function public.prepare_assistant_raw_material_purchase(jsonb) from public,anon;
revoke all on function public.confirm_assistant_raw_material_purchase(uuid) from public,anon;
revoke all on function public.cancel_assistant_raw_material_purchase_draft(uuid) from public,anon;
revoke all on function public.list_assistant_raw_material_purchase_drafts() from public,anon;

grant execute on function public.prepare_assistant_raw_material_purchase(jsonb) to authenticated;
grant execute on function public.confirm_assistant_raw_material_purchase(uuid) to authenticated;
grant execute on function public.cancel_assistant_raw_material_purchase_draft(uuid) to authenticated;
grant execute on function public.list_assistant_raw_material_purchase_drafts() to authenticated;

comment on table private.assistant_copilot_drafts is
  'Private immutable-payload Copilot drafts. Business records are created only by an explicit confirm RPC.';
comment on table private.assistant_copilot_draft_events is
  'Append-only audit events for Copilot draft preparation, confirmation, expiration, and cancellation.';
comment on function public.prepare_assistant_raw_material_purchase(jsonb) is
  'Creates a ten-minute admin-only raw-material purchase/free-claim draft. Does not write business inventory or cash records.';
comment on function public.confirm_assistant_raw_material_purchase(uuid) is
  'Confirms one owned, unexpired Copilot draft and calls the existing atomic raw-material purchase RPC using only the stored payload.';
comment on function public.cancel_assistant_raw_material_purchase_draft(uuid) is
  'Cancels an owned pending Copilot raw-material draft without creating a business record.';
comment on function public.list_assistant_raw_material_purchase_drafts() is
  'Lists the current admin user’s recent Copilot raw-material drafts and database-confirmed results.';

commit;
