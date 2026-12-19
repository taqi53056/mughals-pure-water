-- Keep the four approved owner withdrawal recipients aligned with the admin UI.
-- Normalize historical spelling variants on new/updated entries; existing rows are not rewritten.
create or replace function private.enforce_owner_withdrawal_recipient_allowlist()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.entry_type = 'owner_withdrawal' then
    new.counterparty := case btrim(coalesce(new.counterparty, ''))
      when 'M.Taqi Mughal' then 'M. Taqi Mughal'
      when 'M.Usama Mughal' then 'M. Usama Mughal'
      else btrim(coalesce(new.counterparty, ''))
    end;

    if new.counterparty not in (
      'M. Muzamil Mughal',
      'M. Taqi Mughal',
      'M. Usama Mughal',
      'M. Rafi Mughal'
    ) then
      raise exception 'مالک کی نکاسی کے لیے صرف مقررہ چار وصول کنندگان منتخب کیے جا سکتے ہیں۔'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;
