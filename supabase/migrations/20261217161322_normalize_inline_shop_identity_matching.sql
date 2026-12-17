DO $migration$
DECLARE
  v_definition text;
  v_old_lock text := $old$
   'mpw-shop-identity-'||lower(btrim(p_store_name))||'|'||
   lower(btrim(coalesce(p_store_mobile,'')))||'|'||
   lower(btrim(coalesce(p_store_address,''))),0
$old$;
  v_new_lock text := $new$
   'mpw-shop-identity-'||lower(btrim(p_store_name)),0
$new$;
  v_old_match text := $old$
    and lower(btrim(coalesce(s.mobile,'')))=lower(btrim(coalesce(p_store_mobile,'')))
    and lower(btrim(coalesce(s.address,'')))=lower(btrim(coalesce(p_store_address,'')))
$old$;
  v_new_match text := $new$
    and (
      (nullif(btrim(coalesce(p_store_mobile,'')),'') is not null
       and translate(coalesce(s.mobile,''),' +()-','')=translate(btrim(p_store_mobile),' +()-',''))
      or
      (nullif(btrim(coalesce(p_store_mobile,'')),'') is null
       and lower(btrim(coalesce(s.address,'')))=lower(btrim(coalesce(p_store_address,''))))
    )
$new$;
BEGIN
  v_definition:=pg_get_functiondef('public.record_product_sale_with_new_store(date,text,integer,bigint,numeric,text,numeric,text,uuid,uuid,text,text,text)'::regprocedure);
  IF position(v_old_lock in v_definition)=0 OR position(v_old_match in v_definition)=0 THEN
    RAISE EXCEPTION 'Expected shop identity matching source was not found; migration stopped safely.';
  END IF;
  v_definition:=replace(v_definition,v_old_lock,v_new_lock);
  v_definition:=replace(v_definition,v_old_match,v_new_match);
  EXECUTE v_definition;
END
$migration$;