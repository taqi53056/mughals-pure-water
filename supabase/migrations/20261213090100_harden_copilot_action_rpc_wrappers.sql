-- Keep the REST-exposed RPC wrappers SECURITY INVOKER.
-- Privileged work remains inside guarded functions in the non-exposed private schema.

revoke all on function private.prepare_copilot_raw_material_purchase(jsonb) from public, anon;
revoke all on function private.confirm_copilot_action_draft(uuid) from public, anon;
grant execute on function private.prepare_copilot_raw_material_purchase(jsonb) to authenticated;
grant execute on function private.confirm_copilot_action_draft(uuid) to authenticated;

create or replace function public.prepare_copilot_raw_material_purchase(p_purchase jsonb)
returns jsonb
language sql
security invoker
set search_path to ''
as $function$
  select private.prepare_copilot_raw_material_purchase($1);
$function$;

create or replace function public.confirm_copilot_action_draft(p_draft_id uuid)
returns jsonb
language sql
security invoker
set search_path to ''
as $function$
  select private.confirm_copilot_action_draft($1);
$function$;

revoke all on function public.prepare_copilot_raw_material_purchase(jsonb) from public, anon;
revoke all on function public.confirm_copilot_action_draft(uuid) from public, anon;
grant execute on function public.prepare_copilot_raw_material_purchase(jsonb) to authenticated;
grant execute on function public.confirm_copilot_action_draft(uuid) to authenticated;
