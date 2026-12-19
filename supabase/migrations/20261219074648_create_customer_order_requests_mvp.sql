create table if not exists public.customer_order_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id bigint not null references public.customers(id) on delete restrict,
  product_code text not null default '19L' check (product_code = '19L'),
  bottles_requested integer not null check (bottles_requested between 1 and 100),
  empty_bottles_expected integer not null default 0 check (empty_bottles_expected between 0 and 500),
  requested_delivery_date date not null default (now() at time zone 'Asia/Karachi')::date,
  delivery_address text not null check (length(btrim(delivery_address)) between 5 and 500),
  customer_note text check (customer_note is null or length(customer_note) <= 500),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled','fulfilled')),
  admin_note text check (admin_note is null or length(admin_note) <= 500),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  fulfilled_delivery_id bigint references public.customer_19l_deliveries(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_order_request_review_state_check check (
    (status in ('pending','cancelled') and reviewed_at is null)
    or (status in ('approved','rejected','fulfilled') and reviewed_at is not null)
  ),
  constraint customer_order_request_fulfilled_delivery_check check (
    status <> 'fulfilled' or fulfilled_delivery_id is not null
  )
);

create index if not exists customer_order_requests_customer_created_idx
  on public.customer_order_requests(customer_id, created_at desc);
create index if not exists customer_order_requests_status_date_idx
  on public.customer_order_requests(status, requested_delivery_date);

alter table public.customer_order_requests enable row level security;

drop policy if exists "Customers read own order requests" on public.customer_order_requests;
create policy "Customers read own order requests"
  on public.customer_order_requests for select to authenticated
  using (
    exists (
      select 1 from public.customers c
      where c.id = customer_order_requests.customer_id
        and c.auth_user_id = (select auth.uid())
        and c.is_active is true
    )
  );

drop policy if exists "Customers create own order requests" on public.customer_order_requests;
create policy "Customers create own order requests"
  on public.customer_order_requests for insert to authenticated
  with check (
    status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and fulfilled_delivery_id is null
    and exists (
      select 1 from public.customers c
      where c.id = customer_order_requests.customer_id
        and c.auth_user_id = (select auth.uid())
        and c.is_active is true
    )
  );

drop policy if exists "Admins read all order requests" on public.customer_order_requests;
create policy "Admins read all order requests"
  on public.customer_order_requests for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins update order requests" on public.customer_order_requests;
create policy "Admins update order requests"
  on public.customer_order_requests for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Copilot admins read customer order requests" on public.customer_order_requests;
create policy "Copilot admins read customer order requests"
  on public.customer_order_requests
  for select
  to authenticated
  using ((select public.is_assistant_admin()));


revoke all on public.customer_order_requests from anon, public;
grant select, insert, update on public.customer_order_requests to authenticated;

create or replace function private.mpw_customer_order_request_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    if new.status in ('pending','cancelled') then
      new.reviewed_by := null;
      new.reviewed_at := null;
    else
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists customer_order_request_updated_at on public.customer_order_requests;
create trigger customer_order_request_updated_at
before update on public.customer_order_requests
for each row execute function private.mpw_customer_order_request_updated_at();

revoke all on function private.mpw_customer_order_request_updated_at() from public, anon, authenticated;

-- Final hardening: authenticated admins may update only workflow fields.
revoke update on table public.customer_order_requests from authenticated;
grant update (status, admin_note, fulfilled_delivery_id)
  on table public.customer_order_requests to authenticated;

create unique index if not exists customer_order_requests_unique_fulfilled_delivery
  on public.customer_order_requests (fulfilled_delivery_id)
  where fulfilled_delivery_id is not null;

create or replace function private.mpw_customer_order_request_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_delivery public.customer_19l_deliveries%rowtype;
begin
  new.updated_at := now();

  if new.customer_id is distinct from old.customer_id
     or new.product_code is distinct from old.product_code
     or new.bottles_requested is distinct from old.bottles_requested
     or new.empty_bottles_expected is distinct from old.empty_bottles_expected
     or new.requested_delivery_date is distinct from old.requested_delivery_date
     or new.delivery_address is distinct from old.delivery_address
     or new.customer_note is distinct from old.customer_note
     or new.created_at is distinct from old.created_at then
    raise exception 'Customer order request details cannot be edited after submission';
  end if;

  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status not in ('approved', 'rejected', 'cancelled') then
      raise exception 'Invalid customer order request transition from pending';
    elsif old.status = 'approved' and new.status not in ('fulfilled', 'cancelled') then
      raise exception 'Invalid customer order request transition from approved';
    else
      raise exception 'Customer order request is already final';
    end if;

    if new.status = 'fulfilled' then
      if new.fulfilled_delivery_id is null then
        raise exception 'A saved delivery is required to fulfil a customer order request';
      end if;
      select * into v_delivery
      from public.customer_19l_deliveries
      where id = new.fulfilled_delivery_id;
      if not found or v_delivery.customer_id is distinct from new.customer_id then
        raise exception 'Fulfilment delivery must belong to the requesting customer';
      end if;
      if v_delivery.delivery_date < new.requested_delivery_date
         or v_delivery.successful_bottles < new.bottles_requested then
        raise exception 'Fulfilment delivery date or quantity does not satisfy the request';
      end if;
    elsif new.fulfilled_delivery_id is not null then
      raise exception 'Only fulfilled requests may reference a delivery';
    end if;

    if new.status in ('pending', 'cancelled') then
      new.reviewed_by := null;
      new.reviewed_at := null;
    else
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
  elsif new.fulfilled_delivery_id is distinct from old.fulfilled_delivery_id then
    raise exception 'Fulfilment delivery can only be set during the fulfilled transition';
  end if;

  return new;
end;
$function$;
