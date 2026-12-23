-- Shared 1.5L / 6L sticker yield: approximately 23 stickers per gram.
-- This equals 23,000 stickers per kilogram. Keep all stock guards,
-- production validation, and monthly stock/cost reporting in sync.

DO $migration$
DECLARE
  v_schema text;
  v_name text;
  v_oid oid;
  v_definition text;
  v_updated text;
BEGIN
  FOR v_schema,v_name IN
    SELECT * FROM (VALUES
      ('private','mpw_guard_production_packaging_stock'),
      ('private','mpw_guard_raw_material_opening_stock'),
      ('private','record_production_with_workers'),
      ('public','build_business_monthly_report_legacy')
    ) AS targets(schema_name,function_name)
  LOOP
    SELECT p.oid INTO v_oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname=v_schema AND p.proname=v_name;

    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'Expected function %.% not found',v_schema,v_name;
    END IF;

    v_definition:=pg_get_functiondef(v_oid);
    v_updated:=replace(v_definition,'1100::numeric','23000::numeric');
    v_updated:=replace(v_updated,'quantity*1100','quantity*23000');
    v_updated:=replace(v_updated,'1,200/kg','23,000/kg');

    IF v_updated=v_definition THEN
      RAISE EXCEPTION 'No legacy shared-label yield found in %.%',v_schema,v_name;
    END IF;

    EXECUTE v_updated;
  END LOOP;
END;
$migration$;
