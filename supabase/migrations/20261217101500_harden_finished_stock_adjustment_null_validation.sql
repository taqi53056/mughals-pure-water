begin;
create or replace function public.record_finished_stock_adjustment(
 p_product_type text,p_quantity integer,p_adjustment_type text,p_adjustment_date date,p_reason text,p_request_id uuid
) returns table(id bigint,loss_amount numeric)
language plpgsql security definer set search_path=''
as $function$
declare v_id bigint; v_loss numeric;
begin
 if auth.uid() is null or not public.is_admin() then
  raise exception 'صرف مجاز ایڈمن اسٹاک درستگی محفوظ کر سکتا ہے۔' using errcode='42501';
 end if;
 if p_product_type is null or p_product_type not in ('500ml','1.5L','6L')
  or p_quantity is null or p_quantity<=0
  or p_adjustment_type is null or p_adjustment_type not in ('increase','decrease')
  or p_adjustment_date is null or nullif(btrim(p_reason),'') is null or p_request_id is null then
  raise exception 'پروڈکٹ، تاریخ، مثبت مقدار، درست سمت اور وجہ لازمی درج کریں۔' using errcode='22023';
 end if;
 insert into public.finished_stock_adjustments(product_type,quantity,adjustment_type,adjustment_date,reason,entered_by,request_id)
 values(p_product_type,p_quantity,p_adjustment_type,p_adjustment_date,btrim(p_reason),auth.uid(),p_request_id)
 on conflict(request_id) do nothing
 returning finished_stock_adjustments.id,finished_stock_adjustments.loss_amount into v_id,v_loss;
 if v_id is null then
  select a.id,a.loss_amount into v_id,v_loss from public.finished_stock_adjustments a where a.request_id=p_request_id;
  if v_id is null then raise exception 'اسٹاک درستگی محفوظ ہونے کی تصدیق نہیں ہو سکی۔' using errcode='P0001'; end if;
 end if;
 return query select v_id,coalesce(v_loss,0);
end;
$function$;
revoke all on function public.record_finished_stock_adjustment(text,integer,text,date,text,uuid) from public,anon;
grant execute on function public.record_finished_stock_adjustment(text,integer,text,date,text,uuid) to authenticated;
commit;