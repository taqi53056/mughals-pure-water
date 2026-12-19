drop policy if exists "Copilot admins read customer order requests" on public.customer_order_requests;
create policy "Copilot admins read customer order requests"
  on public.customer_order_requests
  for select
  to authenticated
  using ((select public.is_assistant_admin()));
