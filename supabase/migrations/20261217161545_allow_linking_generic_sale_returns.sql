DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$
 if v_store_id is null then
  raise exception 'اصل فروخت منتخب کریں تاکہ دکان خود بخود معلوم ہو سکے۔' using errcode='22023';
 end if;
$old$;
  v_new text := $new$
 if v_store_id is null and p_original_sale_id is null then
  raise exception 'اصل فروخت منتخب کریں تاکہ واپسی درست ریکارڈ سے منسلک ہو سکے۔' using errcode='22023';
 end if;
$new$;
BEGIN
  v_definition:=pg_get_functiondef('private.link_product_return_store(bigint,bigint,bigint)'::regprocedure);
  IF position(v_old in v_definition)=0 THEN
    RAISE EXCEPTION 'Expected return-link validation was not found; migration stopped safely.';
  END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$migration$;