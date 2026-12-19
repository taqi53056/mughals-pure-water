begin;
revoke update on table public.customer_order_requests from authenticated;
grant update (status, admin_note, fulfilled_delivery_id) on table public.customer_order_requests to authenticated;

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
commit;