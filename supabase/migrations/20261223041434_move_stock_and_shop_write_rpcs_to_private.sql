begin;

-- Keep privileged write implementations in the non-exposed private schema.
-- The public RPCs remain SECURITY INVOKER wrappers so the existing app API
-- stays unchanged while the private implementations enforce is_admin().

do $migration$
declare
  v_name text;
  v_oid oid;
  v_definition text;
begin
  foreach v_name in array array[
    'record_finished_stock_adjustment',
    'record_product_sale_with_new_store'
  ] loop
    select p.oid into v_oid
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname=v_name;

    if v_oid is null then
      raise exception 'Expected public function % was not found', v_name;
    end if;

    if not exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='private' and p.proname=v_name
    ) then
      v_definition := pg_get_functiondef(v_oid);
      v_definition := replace(
        v_definition,
        'FUNCTION public.' || v_name || '(',
        'FUNCTION private.' || v_name || '('
      );
      if v_definition = pg_get_functiondef(v_oid) then
        raise exception 'Could not move function % into private schema', v_name;
      end if;
      execute v_definition;
    end if;
  end loop;
end;
$migration$;

revoke all on function private.record_finished_stock_adjustment(text,integer,text,date,text,uuid) from public, anon;
grant execute on function private.record_finished_stock_adjustment(text,integer,text,date,text,uuid) to authenticated;

create or replace function public.record_finished_stock_adjustment(
  p_product_type text,
  p_quantity integer,
  p_adjustment_type text,
  p_adjustment_date date,
  p_reason text,
  p_request_id uuid
) returns table(id bigint, loss_amount numeric)
language sql
security invoker
set search_path to ''
as $function$
  select * from private.record_finished_stock_adjustment($1,$2,$3,$4,$5,$6);
$function$;

revoke all on function public.record_finished_stock_adjustment(text,integer,text,date,text,uuid) from public, anon;
grant execute on function public.record_finished_stock_adjustment(text,integer,text,date,text,uuid) to authenticated;

revoke all on function private.record_product_sale_with_new_store(date,text,integer,bigint,numeric,text,numeric,text,uuid,uuid,text,text,text) from public, anon;
grant execute on function private.record_product_sale_with_new_store(date,text,integer,bigint,numeric,text,numeric,text,uuid,uuid,text,text,text) to authenticated;

create or replace function public.record_product_sale_with_new_store(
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
) returns jsonb
language sql
security invoker
set search_path to ''
as $function$
  select private.record_product_sale_with_new_store(
    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13
  );
$function$;

revoke all on function public.record_product_sale_with_new_store(date,text,integer,bigint,numeric,text,numeric,text,uuid,uuid,text,text,text) from public, anon;
grant execute on function public.record_product_sale_with_new_store(date,text,integer,bigint,numeric,text,numeric,text,uuid,uuid,text,text,text) to authenticated;

commit;
