-- Keep stock adjustments and new shop creation on their validated atomic RPC paths.
-- The frontend only reads adjustment history; it must not write adjustment rows directly.
revoke insert, update on table public.finished_stock_adjustments from authenticated;
drop policy if exists "Admins insert finished stock adjustments" on public.finished_stock_adjustments;
drop policy if exists "Admins update finished stock adjustments" on public.finished_stock_adjustments;

-- New shops are created only inside record_product_sale_with_new_store so a failed sale
-- cannot leave an orphan shop. Existing-shop edits/status changes remain available.
revoke insert on table public.business_stores from authenticated;
drop policy if exists "business_stores_admin_insert" on public.business_stores;
