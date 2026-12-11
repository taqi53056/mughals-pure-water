
begin;
grant usage on schema private to authenticated;

alter function public.approve_daily_cash_close(bigint,text) set schema private;
alter function public.approve_water_tank_measurement_request(bigint,text) set schema private;
alter function public.reject_water_tank_measurement_request(bigint,text) set schema private;
alter function public.submit_daily_cash_close(date,jsonb,jsonb,text) set schema private;
alter function public.submit_water_tank_measurement_request(text,numeric,text) set schema private;
alter function public.is_assistant_admin() set schema private;
alter function public.claim_assistant_request_slot() set schema private;

revoke all on function private.approve_daily_cash_close(bigint,text) from public, anon;
revoke all on function private.approve_water_tank_measurement_request(bigint,text) from public, anon;
revoke all on function private.reject_water_tank_measurement_request(bigint,text) from public, anon;
revoke all on function private.submit_daily_cash_close(date,jsonb,jsonb,text) from public, anon;
revoke all on function private.submit_water_tank_measurement_request(text,numeric,text) from public, anon;
revoke all on function private.is_assistant_admin() from public, anon;
revoke all on function private.claim_assistant_request_slot() from public, anon;

grant execute on function private.approve_daily_cash_close(bigint,text) to authenticated;
grant execute on function private.approve_water_tank_measurement_request(bigint,text) to authenticated;
grant execute on function private.reject_water_tank_measurement_request(bigint,text) to authenticated;
grant execute on function private.submit_daily_cash_close(date,jsonb,jsonb,text) to authenticated;
grant execute on function private.submit_water_tank_measurement_request(text,numeric,text) to authenticated;
grant execute on function private.is_assistant_admin() to authenticated;
grant execute on function private.claim_assistant_request_slot() to authenticated;

create or replace function public.approve_daily_cash_close(p_close_id bigint,p_review_note text default null)
returns void language sql volatile security invoker set search_path to ''
as $function$ select private.approve_daily_cash_close(p_close_id,p_review_note); $function$;

create or replace function public.approve_water_tank_measurement_request(p_request_id bigint,p_review_note text default null)
returns bigint language sql volatile security invoker set search_path to ''
as $function$ select private.approve_water_tank_measurement_request(p_request_id,p_review_note); $function$;

create or replace function public.reject_water_tank_measurement_request(p_request_id bigint,p_review_note text)
returns void language sql volatile security invoker set search_path to ''
as $function$ select private.reject_water_tank_measurement_request(p_request_id,p_review_note); $function$;

create or replace function public.submit_daily_cash_close(p_close_date date,p_counted_closing jsonb,p_opening_balances jsonb default null,p_notes text default null)
returns bigint language sql volatile security invoker set search_path to ''
as $function$ select private.submit_daily_cash_close(p_close_date,p_counted_closing,p_opening_balances,p_notes); $function$;

create or replace function public.submit_water_tank_measurement_request(p_tank_code text,p_measured_litres numeric,p_note text default null)
returns bigint language sql volatile security invoker set search_path to ''
as $function$ select private.submit_water_tank_measurement_request(p_tank_code,p_measured_litres,p_note); $function$;

create or replace function public.is_assistant_admin()
returns boolean language sql stable security invoker set search_path to ''
as $function$ select private.is_assistant_admin(); $function$;

create or replace function public.claim_assistant_request_slot()
returns text language sql volatile security invoker set search_path to ''
as $function$ select private.claim_assistant_request_slot(); $function$;

revoke all on function public.approve_daily_cash_close(bigint,text) from public, anon;
revoke all on function public.approve_water_tank_measurement_request(bigint,text) from public, anon;
revoke all on function public.reject_water_tank_measurement_request(bigint,text) from public, anon;
revoke all on function public.submit_daily_cash_close(date,jsonb,jsonb,text) from public, anon;
revoke all on function public.submit_water_tank_measurement_request(text,numeric,text) from public, anon;
revoke all on function public.is_assistant_admin() from public, anon;
revoke all on function public.claim_assistant_request_slot() from public, anon;

grant execute on function public.approve_daily_cash_close(bigint,text) to authenticated;
grant execute on function public.approve_water_tank_measurement_request(bigint,text) to authenticated;
grant execute on function public.reject_water_tank_measurement_request(bigint,text) to authenticated;
grant execute on function public.submit_daily_cash_close(date,jsonb,jsonb,text) to authenticated;
grant execute on function public.submit_water_tank_measurement_request(text,numeric,text) to authenticated;
grant execute on function public.is_assistant_admin() to authenticated;
grant execute on function public.claim_assistant_request_slot() to authenticated;

notify pgrst, 'reload schema';
commit;
