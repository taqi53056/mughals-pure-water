-- Finished goods are now read-only in the application.
-- Keep historical rows and SELECT access; block direct client-side stock writes.
begin;

drop policy if exists "Admins insert finished goods" on public.finished_goods;
drop policy if exists "Admins update finished goods" on public.finished_goods;
drop policy if exists "Admins insert finished stock adjustments" on public.finished_stock_adjustments;

revoke insert, update, delete on table public.finished_goods from anon, authenticated, public;
revoke insert, update, delete on table public.finished_stock_adjustments from anon, authenticated, public;

commit;
