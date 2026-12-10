-- Preserve historical counter records as unallocated while requiring
-- explicit payment-channel splits for new or edited allocated records.
begin;

alter table public.counter_water_sales
  add column cash_received_amount numeric(14,2),
  add column bank_received_amount numeric(14,2),
  add column jazzcash_received_amount numeric(14,2),
  add column easypaisa_received_amount numeric(14,2),
  add column other_received_amount numeric(14,2);

alter table public.counter_water_sales
  add constraint counter_water_sales_payment_split_check
  check (
    num_nonnulls(
      cash_received_amount,
      bank_received_amount,
      jazzcash_received_amount,
      easypaisa_received_amount,
      other_received_amount
    ) = 0
    or (
      num_nonnulls(
        cash_received_amount,
        bank_received_amount,
        jazzcash_received_amount,
        easypaisa_received_amount,
        other_received_amount
      ) = 5
      and cash_received_amount >= 0
      and bank_received_amount >= 0
      and jazzcash_received_amount >= 0
      and easypaisa_received_amount >= 0
      and other_received_amount >= 0
      and reported_total_amount is not null
      and round(
        cash_received_amount + bank_received_amount + jazzcash_received_amount
        + easypaisa_received_amount + other_received_amount, 2
      ) = round(reported_total_amount, 2)
    )
  ) not valid;

comment on column public.counter_water_sales.cash_received_amount is 'Cash portion of the gross counter receipt; NULL means historical/unallocated.';
comment on column public.counter_water_sales.bank_received_amount is 'Bank portion of the gross counter receipt; NULL means historical/unallocated.';
comment on column public.counter_water_sales.jazzcash_received_amount is 'JazzCash portion of the gross counter receipt; NULL means historical/unallocated.';
comment on column public.counter_water_sales.easypaisa_received_amount is 'Easypaisa portion of the gross counter receipt; NULL means historical/unallocated.';
comment on column public.counter_water_sales.other_received_amount is 'Other payment-channel portion of the gross counter receipt; NULL means historical/unallocated.';

commit;