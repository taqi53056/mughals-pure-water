-- Revocable, server-side membership for the admin-only AI Business Copilot.
-- This controls Copilot access only; it does not change the existing app-wide
-- public.is_admin() authorization or the three fixed administrator profiles.
begin;

do $check$
begin
  if not exists (select 1 from pg_namespace where nspname = 'private') then
    raise exception 'Required private schema does not exist.';
  end if;
end;
$check$;

create table private.assistant_admin_memberships (
  user_id uuid primary key references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  granted_at timestamptz not null default clock_timestamp(),
  granted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null,
  last_change_reason text not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint assistant_admin_memberships_state_check check (
    (is_active and revoked_at is null and revoked_by is null)
    or (not is_active and revoked_at is not null)
  ),
  constraint assistant_admin_memberships_reason_check
    check (length(btrim(last_change_reason)) > 0)
);

create table private.assistant_admin_membership_audit (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete restrict,
  old_is_active boolean,
  new_is_active boolean not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  database_session_user text not null default session_user,
  reason text not null,
  changed_at timestamptz not null default clock_timestamp()
);

create table private.assistant_request_rate_limits (
  user_id uuid primary key references auth.users(id) on delete restrict,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 1),
  updated_at timestamptz not null default clock_timestamp()
);

alter table private.assistant_admin_memberships enable row level security;
alter table private.assistant_admin_memberships force row level security;
alter table private.assistant_admin_membership_audit enable row level security;
alter table private.assistant_admin_membership_audit force row level security;
alter table private.assistant_request_rate_limits enable row level security;
alter table private.assistant_request_rate_limits force row level security;

revoke all on private.assistant_admin_memberships from public, anon, authenticated;
revoke all on private.assistant_admin_membership_audit from public, anon, authenticated;
revoke all on private.assistant_request_rate_limits from public, anon, authenticated;
revoke all on sequence private.assistant_admin_membership_audit_id_seq
  from public, anon, authenticated;

create or replace function private.guard_assistant_admin_membership()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_other_active_count integer;
begin
  if tg_op = 'DELETE' then
    raise exception 'Assistant admin memberships cannot be deleted; revoke access instead.'
      using errcode = '55000';
  end if;

  if tg_op = 'INSERT' then
    if not new.is_active then
      raise exception 'New assistant memberships must be created active.'
        using errcode = '22023';
    end if;
    if nullif(btrim(new.last_change_reason), '') is null then
      raise exception 'A reason is required for assistant access grants.'
        using errcode = '22023';
    end if;
    new.granted_at := coalesce(new.granted_at, clock_timestamp());
    new.updated_at := clock_timestamp();
    return new;
  end if;

  if new.user_id is distinct from old.user_id then
    raise exception 'Assistant membership user IDs are immutable.'
      using errcode = '55000';
  end if;

  if new.is_active is distinct from old.is_active then
    if new.last_change_reason is not distinct from old.last_change_reason
       or nullif(btrim(new.last_change_reason), '') is null then
      raise exception 'A new reason is required for every access change.'
        using errcode = '22023';
    end if;

    if new.is_active then
      new.granted_at := clock_timestamp();
      new.granted_by := auth.uid();
      new.revoked_at := null;
      new.revoked_by := null;
    else
      -- Serialize revocations so two concurrent updates cannot both observe
      -- another active row and accidentally remove the final active member.
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('mpw-assistant-admin-last-active', 0)
      );

      select count(*)
        into v_other_active_count
        from private.assistant_admin_memberships m
       where m.is_active
         and m.user_id <> old.user_id;

      if v_other_active_count < 1 then
        raise exception 'Cannot revoke the final active Copilot administrator.'
          using errcode = '55000';
      end if;

      new.revoked_at := clock_timestamp();
      new.revoked_by := auth.uid();
    end if;
  end if;

  if nullif(btrim(new.last_change_reason), '') is null then
    raise exception 'A reason is required for assistant membership changes.'
      using errcode = '22023';
  end if;

  new.updated_at := clock_timestamp();
  return new;
end;
$function$;

revoke all on function private.guard_assistant_admin_membership()
  from public, anon, authenticated;

create trigger assistant_admin_membership_guard
  before insert or update or delete on private.assistant_admin_memberships
  for each row execute function private.guard_assistant_admin_membership();

create or replace function private.audit_assistant_admin_membership()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into private.assistant_admin_membership_audit (
    user_id,
    old_is_active,
    new_is_active,
    actor_user_id,
    database_session_user,
    reason
  )
  values (
    new.user_id,
    case when tg_op = 'INSERT' then null else old.is_active end,
    new.is_active,
    auth.uid(),
    session_user,
    new.last_change_reason
  );
  return new;
end;
$function$;

revoke all on function private.audit_assistant_admin_membership()
  from public, anon, authenticated;

create trigger assistant_admin_membership_audit
  after insert or update on private.assistant_admin_memberships
  for each row execute function private.audit_assistant_admin_membership();

-- Seed only the three already-established admin Auth accounts. Fail closed if
-- any expected account is missing; do not silently create a partial allowlist.
insert into private.assistant_admin_memberships (
  user_id,
  is_active,
  last_change_reason
)
select u.id,
       true,
       'Initial Copilot access seed for an existing fixed business administrator.'
  from auth.users u
 where u.id in (
   '471fce90-625e-4e8c-863a-659d68afaab3'::uuid,
   'c64d7186-1990-4487-8d0f-e9307f588fd1'::uuid,
   'd713d3c6-9c9e-408f-baa4-4a5b2a157944'::uuid
 );

do $verify_seed$
declare
  v_count integer;
begin
  select count(*)
    into v_count
    from private.assistant_admin_memberships
   where user_id in (
     '471fce90-625e-4e8c-863a-659d68afaab3'::uuid,
     'c64d7186-1990-4487-8d0f-e9307f588fd1'::uuid,
     'd713d3c6-9c9e-408f-baa4-4a5b2a157944'::uuid
   )
     and is_active;

  if v_count <> 3 then
    raise exception 'Expected three active seeded Copilot admins; found %.', v_count;
  end if;
end;
$verify_seed$;


create or replace function private.prevent_assistant_admin_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  raise exception 'Assistant membership audit records are append-only.'
    using errcode = '55000';
end;
$function$;

revoke all on function private.prevent_assistant_admin_audit_mutation()
  from public, anon, authenticated;

create trigger assistant_admin_membership_audit_immutable
  before update or delete on private.assistant_admin_membership_audit
  for each row execute function private.prevent_assistant_admin_audit_mutation();

create or replace function public.is_assistant_admin()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(
    auth.uid() is not null
    and public.is_admin()
    and exists (
      select 1
        from private.assistant_admin_memberships m
       where m.user_id = auth.uid()
         and m.is_active
         and m.revoked_at is null
    ),
    false
  );
$function$;

revoke all on function public.is_assistant_admin() from public, anon;
grant execute on function public.is_assistant_admin() to authenticated;

-- Every data-bearing Copilot read rechecks membership inside the same
-- database call that retrieves the report. These wrappers are invoker functions.
create or replace function public.assistant_get_management_dashboard(
  p_month_start date,
  p_month_end date
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  if auth.uid() is null or not public.is_assistant_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return private.get_management_dashboard(p_month_start, p_month_end);
end;
$function$;

create or replace function public.assistant_get_finished_stock_summary()
returns table(
  product_type text,
  unit text,
  manual_stock numeric,
  production_stock numeric,
  sold_quantity numeric,
  adjustment_quantity numeric,
  available_quantity numeric
)
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  if auth.uid() is null or not public.is_assistant_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return query select * from public.get_finished_stock_summary();
end;
$function$;

revoke all on function public.assistant_get_management_dashboard(date,date) from public, anon;
revoke all on function public.assistant_get_finished_stock_summary() from public, anon;
grant execute on function public.assistant_get_management_dashboard(date,date) to authenticated;
grant execute on function public.assistant_get_finished_stock_summary() to authenticated;

-- Durable per-admin fixed-minute rate limit. The per-user advisory lock prevents
-- concurrent calls from bypassing the 30-request window boundary.
create or replace function public.claim_assistant_request_slot()
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz;
  v_window timestamptz;
  v_count integer;
begin
  if v_user_id is null or not public.is_admin() or not exists (
    select 1
      from private.assistant_admin_memberships m
     where m.user_id = v_user_id
       and m.is_active
       and m.revoked_at is null
  ) then
    return 'forbidden';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('mpw-assistant-rate-' || v_user_id::text, 0)
  );
  v_now := clock_timestamp();
  v_window := date_trunc('minute', v_now);

  insert into private.assistant_request_rate_limits as current_limit (
    user_id, window_started_at, request_count, updated_at
  )
  values (v_user_id, v_window, 1, v_now)
  on conflict (user_id) do update
    set window_started_at = excluded.window_started_at,
        request_count = case
          when current_limit.window_started_at = excluded.window_started_at
            then least(current_limit.request_count + 1, 31)
          else 1
        end,
        updated_at = excluded.updated_at
  returning request_count into v_count;

  if v_count > 30 then
    return 'rate_limited';
  end if;
  return 'allowed';
end;
$function$;

revoke all on function public.claim_assistant_request_slot() from public, anon;
grant execute on function public.claim_assistant_request_slot() to authenticated;

comment on table private.assistant_admin_memberships is
  'Private revocable membership allowlist for the admin-only AI Business Copilot. Not app-wide admin authorization.';
comment on table private.assistant_admin_membership_audit is
  'Private append-only audit trail for Copilot administrator grants, revocations, and reactivations.';
comment on function public.is_assistant_admin() is
  'Returns whether auth.uid() is both a current app administrator and an active Copilot member. Safe boolean gate; does not grant access to assistant data.';
comment on function public.assistant_get_management_dashboard(date,date) is
  'Admin-Copilot-only read wrapper. Rechecks current assistant membership before calling the existing management dashboard.';
comment on function public.assistant_get_finished_stock_summary() is
  'Admin-Copilot-only read wrapper. Rechecks current assistant membership before returning finished stock.';
comment on function public.claim_assistant_request_slot() is
  'Checks current Copilot membership and enforces a durable limit of 30 assistant requests per user per minute.';

commit;
