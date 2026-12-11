
create index if not exists assistant_admin_membership_audit_actor_user_id_idx
  on private.assistant_admin_membership_audit(actor_user_id);
create index if not exists assistant_admin_membership_audit_user_id_idx
  on private.assistant_admin_membership_audit(user_id);
create index if not exists assistant_admin_memberships_granted_by_idx
  on private.assistant_admin_memberships(granted_by);
create index if not exists assistant_admin_memberships_revoked_by_idx
  on private.assistant_admin_memberships(revoked_by);
create index if not exists daily_cash_closings_created_by_idx
  on public.daily_cash_closings(created_by);
create index if not exists daily_cash_closings_reviewed_by_idx
  on public.daily_cash_closings(reviewed_by);
create index if not exists stock_reorder_levels_updated_by_idx
  on public.stock_reorder_levels(updated_by);
create index if not exists water_tank_measurement_requests_approved_measurement_id_idx
  on public.water_tank_measurement_requests(approved_measurement_id);
create index if not exists water_tank_measurement_requests_requested_by_idx
  on public.water_tank_measurement_requests(requested_by);
create index if not exists water_tank_measurement_requests_reviewed_by_idx
  on public.water_tank_measurement_requests(reviewed_by);
