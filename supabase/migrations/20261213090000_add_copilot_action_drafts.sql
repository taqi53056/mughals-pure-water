-- Safe, short-lived, administrator-only drafts for AI-assisted raw-material purchases.
-- A draft never changes business ledgers. The existing atomic purchase RPC runs only
-- after the administrator explicitly confirms the exact preview.

create table if not exists public.business_copilot_action_drafts (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  action_type text not null check (action_type in ('raw_material_purchase')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  request_id uuid not null unique,
  cap_request_id uuid unique,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  confirmed_at timestamptz,
  result jsonb,
  constraint business_copilot_action_drafts_expiry_check check (expires_at > created_at)
);

create index if not exists business_copilot_action_drafts_owner_status_idx
  on public.business_copilot_action_drafts (created_by, status, created_at desc);

alter table public.business_copilot_action_drafts enable row level security;
revoke all on table public.business_copilot_action_drafts from public, anon, authenticated;

create or replace function private.prepare_copilot_raw_material_purchase(p_purchase jsonb)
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
  v_request_id uuid;
  v_cap_request_id uuid;
  v_draft_id uuid;
  v_expires_at timestamptz;
begin
  if auth.uid() is null or not private.is_assistant_admin() or not public.is_admin() then
    raise exception 'صرف مجاز منتظم AI کے ذریعے خریداری کا مسودہ بنا سکتا ہے۔'
      using errcode = '42501';
  end if;

  if p_purchase is null or jsonb_typeof(p_purchase) <> 'object' then
    raise exception 'خریداری کی تفصیل درست نہیں۔' using errcode = '22023';
  end if;

  if (p_purchase - array[
    'purchase_date','record_type','material_type','quantity','unit',
    'total_amount','supplier','payment_method','details'
  ]::text[]) <> '{}'::jsonb then
    raise exception 'خریداری کے مسودے میں غیر متعلقہ فیلڈ موجود ہے۔' using errcode = '22023';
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

  if v_unit is null
     or v_record_type is null
     or v_record_type not in ('purchase','free_claim')
     or v_payment is null
     or v_date is null
     or v_date > (now() at time zone 'Asia/Karachi')::date
     or v_quantity is null or v_quantity <= 0
     or (v_type not in ('sticker_500ml','sticker_1_5l_6l') and v_quantity <> trunc(v_quantity))
     or (v_type in ('sticker_500ml','sticker_1_5l_6l') and (v_quantity > 100000 or v_quantity <> round(v_quantity,3)))
     or v_amount is null
     or (v_record_type = 'purchase' and (v_amount <= 0 or v_payment not in ('cash','bank','jazzcash','easypaisa','other')))
     or (v_record_type = 'free_claim' and (v_amount <> 0 or v_payment <> 'free'))
     or p_purchase->>'unit' is distinct from v_unit
     or length(coalesce(v_supplier,'')) > 120
     or length(coalesce(v_details,'')) > 300 then
    raise exception 'خام مال کی قسم، تاریخ، مقدار، اکائی، ادائیگی یا رقم درست نہیں۔'
      using errcode = '22023';
  end if;

  v_payload := jsonb_build_object(
    'purchase_date', v_date,
    'record_type', v_record_type,
    'material_type', v_type,
    'quantity', v_quantity,
    'unit', v_unit,
    'total_amount', v_amount,
    'supplier', v_supplier,
    'payment_method', v_payment,
    'details', v_details
  );

  v_request_id := gen_random_uuid();
  if v_pair_type is not null then
    v_cap_request_id := gen_random_uuid();
  end if;

  insert into public.business_copilot_action_drafts
    (created_by, action_type, payload, request_id, cap_request_id)
  values
    (auth.uid(), 'raw_material_purchase', v_payload, v_request_id, v_cap_request_id)
  returning id, expires_at into v_draft_id, v_expires_at;

  return jsonb_build_object(
    'status', 'pending',
    'draft_id', v_draft_id,
    'action_type', 'raw_material_purchase',
    'payload', v_payload,
    'paired_cap_type', v_pair_type,
    'expires_at', v_expires_at
  );
end;
$function$;

create or replace function private.confirm_copilot_action_draft(p_draft_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_draft public.business_copilot_action_drafts%rowtype;
  v_result jsonb;
begin
  if auth.uid() is null or not private.is_assistant_admin() or not public.is_admin() then
    raise exception 'صرف مجاز منتظم AI کا مسودہ محفوظ کر سکتا ہے۔'
      using errcode = '42501';
  end if;

  select *
    into v_draft
    from public.business_copilot_action_drafts
   where id = p_draft_id
     and created_by = auth.uid()
   for update;

  if not found then
    raise exception 'یہ مسودہ موجود نہیں یا اس اکاؤنٹ کے لیے نہیں ہے۔'
      using errcode = '42501';
  end if;

  if v_draft.status = 'confirmed' then
    return jsonb_build_object(
      'status', 'confirmed',
      'draft_id', v_draft.id,
      'result', v_draft.result,
      'already_confirmed', true
    );
  end if;

  if v_draft.status <> 'pending' then
    raise exception 'یہ مسودہ اب محفوظ نہیں کیا جا سکتا۔'
      using errcode = '22023';
  end if;

  if v_draft.expires_at <= now() then
    update public.business_copilot_action_drafts
       set status = 'expired'
     where id = v_draft.id;
    return jsonb_build_object('status', 'expired', 'draft_id', v_draft.id);
  end if;

  if v_draft.action_type <> 'raw_material_purchase' then
    raise exception 'یہ کارروائی اس وقت دستیاب نہیں۔' using errcode = '22023';
  end if;

  v_result := private.save_raw_material_purchase_atomic(
    v_draft.payload,
    v_draft.request_id,
    v_draft.cap_request_id
  );

  update public.business_copilot_action_drafts
     set status = 'confirmed',
         confirmed_at = now(),
         result = v_result
   where id = v_draft.id;

  return jsonb_build_object(
    'status', 'confirmed',
    'draft_id', v_draft.id,
    'result', v_result,
    'already_confirmed', false
  );
end;
$function$;

revoke all on function private.prepare_copilot_raw_material_purchase(jsonb) from public, anon, authenticated;
revoke all on function private.confirm_copilot_action_draft(uuid) from public, anon, authenticated;

create or replace function public.prepare_copilot_raw_material_purchase(p_purchase jsonb)
returns jsonb
language sql
security definer
set search_path to ''
as $function$
  select private.prepare_copilot_raw_material_purchase($1);
$function$;

create or replace function public.confirm_copilot_action_draft(p_draft_id uuid)
returns jsonb
language sql
security definer
set search_path to ''
as $function$
  select private.confirm_copilot_action_draft($1);
$function$;

revoke all on function public.prepare_copilot_raw_material_purchase(jsonb) from public, anon;
revoke all on function public.confirm_copilot_action_draft(uuid) from public, anon;
grant execute on function public.prepare_copilot_raw_material_purchase(jsonb) to authenticated;
grant execute on function public.confirm_copilot_action_draft(uuid) to authenticated;
