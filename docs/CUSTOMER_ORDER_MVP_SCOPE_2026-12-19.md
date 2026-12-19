# MUGHAL'S PURE WATER — Customer Order MVP Scope
**Date:** 19 December 2026  
**Status:** Product scope confirmed for implementation; no production schema or business records changed by this document.

## Product rule
Extend the existing MUGHAL'S PURE WATER PWA and its current Supabase project. Do not replace the existing admin system, monthly billing, customer accounts, delivery ledger, stock ledgers, P&L, or AI assistant.

## Phase 1 — necessary customer ordering
- Existing approved customer accounts only.
- Customer can submit a request for 19L bottles, requested delivery date, expected empty-bottle return count, and delivery address/notes.
- A request is not a completed sale, payment, delivery, or stock movement.
- Admin reviews the request and accepts or rejects it.
- Only after actual delivery does the admin record the delivery through the existing 19L delivery workflow. Existing monthly billing remains the source of customer charges.
- Customer can view request status and prior deliveries/bills.
- Do not automatically charge the customer, deduct stock, count empty 19L bottles as sellable stock, or post delivery labor as a customer charge when a request is submitted.

## Existing business rules to preserve
- Successful 19L bottle charge: Rs.100.
- Damaged cap charge: Rs.10 each.
- Delivery labor: Rs.20 per delivered bottle for worker cost; it is not a separate customer charge.
- Empty 19L bottles are tracked as customer/company custody through existing delivery records, not as ordinary sellable stock.
- Existing monthly customer bills and customer payment ledger remain authoritative.
- Keep the current Urdu-first RTL, black/gold/white MUGHAL brand identity.

## Deliberately excluded from MVP
- Rider-specific login or employee accounts.
- GPS/live rider tracking and route optimization.
- SMS phone OTP until an affordable, reliable SMS provider is configured.
- JazzCash/Easypaisa/bank payment gateway integration.
- Subscription schedules, coupons, referrals, ratings, and marketing automation.
- Separate Flutter/React Native rewrite. Use the current responsive PWA first.

## Current implementation facts verified on 19 December 2026
- The current customer portal supports customer account details, monthly bills, payments, delivery history, notifications, and complaints.
- Customer signup/login currently uses email and password with admin approval; it is not phone-number OTP.
- Customer delivery records are currently entered by the admin through the existing 19L delivery module. There is no customer self-service order-request flow yet.
- Existing customer delivery records and monthly bills already exist in Supabase. Reuse them; do not create duplicate order, payment, or ledger tables without a concrete requirement.
- The live Supabase policies currently allow customers to read only their own active-customer records; delivery/payment/bill inserts are admin-only. Any order-request feature must preserve this isolation and must not grant customers write access to financial or delivery ledgers.

## Acceptance criteria for the next implementation
1. Customer request submission is restricted to the authenticated, active customer linked to that account.
2. A customer can only read their own requests; customers cannot approve, reject, alter price, post payment, or mark delivery complete.
3. Admin can review and accept/reject requests.
4. Accepted requests can be fulfilled only by recording an actual delivery through the existing delivery workflow.
5. A request by itself creates no sale, payment, stock movement, customer charge, or worker wage.
6. Repeated taps/network retries cannot create duplicate requests.
7. Mobile and desktop browser tests cover customer isolation, admin review, invalid quantities, empty-bottle bounds, and the no-financial-side-effect rule.
8. Production data and existing RLS policies remain intact; test records are rolled back or isolated.
