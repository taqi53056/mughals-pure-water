CREATE OR REPLACE FUNCTION private.submit_daily_cash_close(
  p_close_date date,
  p_counted_closing jsonb,
  p_opening_balances jsonb DEFAULT NULL::jsonb,
  p_notes text DEFAULT NULL::text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_previous public.daily_cash_closings%rowtype;
  v_existing public.daily_cash_closings%rowtype;
  v_period_start date;
  v_opening jsonb;
  v_movement jsonb;
  v_inflows jsonb;
  v_outflows jsonb;
  v_expected jsonb;
  v_variance jsonb;
  v_id bigint;
  v_key text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'صرف مجاز ایڈمن روزانہ کلوزنگ جمع کر سکتا ہے۔' using errcode='42501';
  end if;
  if p_close_date is null or p_close_date > (now() at time zone 'Asia/Karachi')::date then
    raise exception 'کلوزنگ کی تاریخ درست منتخب کریں۔' using errcode='22023';
  end if;
  if p_counted_closing is null or jsonb_typeof(p_counted_closing) <> 'object' then
    raise exception 'پانچوں ذرائع کے اختتامی بیلنس درج کریں۔' using errcode='22023';
  end if;

  foreach v_key in array array['cash','bank','jazzcash','easypaisa','other'] loop
    if not (p_counted_closing ? v_key)
       or (p_counted_closing->>v_key) is null
       or (p_counted_closing->>v_key) !~ '^[0-9]+([.][0-9]{1,2})?$'
       or (p_counted_closing->>v_key)::numeric < 0 then
      raise exception 'اختتامی بیلنس میں ہر ذریعہ کی صفر یا مثبت درست رقم ضروری ہے۔' using errcode='22023';
    end if;
  end loop;

  perform pg_advisory_xact_lock(hashtext('daily_cash_close'),p_close_date - date '2000-01-01');
  if exists(select 1 from public.daily_cash_closings where status='draft' and close_date<>p_close_date) then
    raise exception 'پہلے موجودہ ڈرافٹ منظور یا اسی تاریخ پر دوبارہ تیار کریں؛ ایک وقت میں ایک ڈرافٹ رکھا جا سکتا ہے۔' using errcode='55000';
  end if;
  select * into v_previous from public.daily_cash_closings
   where status='approved' and close_date < p_close_date
   order by close_date desc limit 1;

  if found then
    v_period_start:=v_previous.close_date+1;
    v_opening:=v_previous.counted_closing;
    if p_opening_balances is not null and p_opening_balances <> v_opening then
      raise exception 'افتتاحی بیلنس پچھلی منظور شدہ کلوزنگ سے خودکار طور پر آئے گا؛ اسے دستی تبدیل نہیں کیا جا سکتا۔' using errcode='22023';
    end if;
  else
    v_period_start:=p_close_date;
    if p_opening_balances is null or jsonb_typeof(p_opening_balances) <> 'object' then
      raise exception 'پہلی کلوزنگ کے لیے پانچوں ذرائع کے حقیقی افتتاحی بیلنس ضروری ہیں۔' using errcode='22023';
    end if;
    foreach v_key in array array['cash','bank','jazzcash','easypaisa','other'] loop
      if not (p_opening_balances ? v_key)
         or (p_opening_balances->>v_key) is null
         or (p_opening_balances->>v_key) !~ '^[0-9]+([.][0-9]{1,2})?$'
         or (p_opening_balances->>v_key)::numeric < 0 then
        raise exception 'پہلی کلوزنگ کے لیے ہر افتتاحی بیلنس صفر یا مثبت درست رقم میں درج کریں۔' using errcode='22023';
      end if;
    end loop;
    v_opening:=p_opening_balances;
  end if;
  if v_period_start>p_close_date then
    raise exception 'اس تاریخ کی کلوزنگ پہلے ہی گزر چکی ہے؛ اگلی غیر بند تاریخ منتخب کریں۔' using errcode='22023';
  end if;

  select * into v_existing from public.daily_cash_closings where close_date=p_close_date for update;
  if found and v_existing.status='approved' then
    raise exception 'یہ تاریخ پہلے ہی منظور شدہ ہے؛ منظور شدہ کلوزنگ تبدیل نہیں ہو سکتی۔' using errcode='55000';
  end if;

  v_movement:=private.get_daily_cash_movement(v_period_start,p_close_date);
  v_inflows:=v_movement->'inflows';
  v_outflows:=v_movement->'outflows';
  v_expected:=jsonb_build_object(
    'cash',(v_opening->>'cash')::numeric+(v_inflows->>'cash')::numeric-(v_outflows->>'cash')::numeric,
    'bank',(v_opening->>'bank')::numeric+(v_inflows->>'bank')::numeric-(v_outflows->>'bank')::numeric,
    'jazzcash',(v_opening->>'jazzcash')::numeric+(v_inflows->>'jazzcash')::numeric-(v_outflows->>'jazzcash')::numeric,
    'easypaisa',(v_opening->>'easypaisa')::numeric+(v_inflows->>'easypaisa')::numeric-(v_outflows->>'easypaisa')::numeric,
    'other',(v_opening->>'other')::numeric+(v_inflows->>'other')::numeric-(v_outflows->>'other')::numeric
  );
  v_variance:=jsonb_build_object(
    'cash',(p_counted_closing->>'cash')::numeric-(v_expected->>'cash')::numeric,
    'bank',(p_counted_closing->>'bank')::numeric-(v_expected->>'bank')::numeric,
    'jazzcash',(p_counted_closing->>'jazzcash')::numeric-(v_expected->>'jazzcash')::numeric,
    'easypaisa',(p_counted_closing->>'easypaisa')::numeric-(v_expected->>'easypaisa')::numeric,
    'other',(p_counted_closing->>'other')::numeric-(v_expected->>'other')::numeric
  );

  insert into public.daily_cash_closings(
    close_date,period_start,opening_balances,inflows,outflows,expected_closing,counted_closing,variance,
    unallocated_inflows,unallocated_outflows,unallocated_transaction_count,source_snapshot,notes,created_by
  ) values (
    p_close_date,v_period_start,v_opening,v_inflows,v_outflows,v_expected,p_counted_closing,v_variance,
    coalesce((v_movement->>'unallocated_inflows')::numeric,0),
    coalesce((v_movement->>'unallocated_outflows')::numeric,0),
    coalesce((v_movement->>'unallocated_transaction_count')::integer,0),
    v_movement,nullif(btrim(coalesce(p_notes,'')),''),auth.uid()
  )
  on conflict (close_date) do update set
    period_start=excluded.period_start,
    opening_balances=excluded.opening_balances,
    inflows=excluded.inflows,
    outflows=excluded.outflows,
    expected_closing=excluded.expected_closing,
    counted_closing=excluded.counted_closing,
    variance=excluded.variance,
    unallocated_inflows=excluded.unallocated_inflows,
    unallocated_outflows=excluded.unallocated_outflows,
    unallocated_transaction_count=excluded.unallocated_transaction_count,
    source_snapshot=excluded.source_snapshot,
    notes=excluded.notes,
    created_by=auth.uid(),
    created_at=now(),
    reviewed_by=null,
    reviewed_at=null,
    review_note=null,
    status='draft'
  returning id into v_id;
  return v_id;
end;
$function$;