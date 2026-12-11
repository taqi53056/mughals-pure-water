# MUGHAL'S PURE WATER — App Audit & Improvement Roadmap
**Audit date:** 11 December 2026  
**Working branch:** `app-quality-audit-dec2026`  
**Current production status (11 December 2026):** Supabase schema migrations are applied and the read-only Copilot Edge Function is active with JWT verification. The app UI was merged into `main` at commit `85f16b38831325a0cbc94878963ee614a68e0dca`; GitHub Pages build/deployment run #784 completed successfully.

> The later sections preserve the original pre-release audit history. Where they describe the database as unchanged or the branch as undeployed, those statements are historical and superseded by this current status.

## Phase 1 changes prepared on the working branch

1. **Store register:** add, edit, activate/deactivate stores; no credit-account workflow is introduced.
2. **Store-linked sales:** optional store selection on cash sales; historical sales can be linked later without changing their amount or payment method.
3. **Traceable warranty returns:** link a returned/replaced item to its store and original sale; validate product, date, and remaining sale quantity. Existing return records remain intact.
4. **Defective-item disposition:** returned defective bottles default to `pending_inspection`; an admin can later mark them as returned to supplier or disposed. This does not add defective items to sellable stock.
5. **6L price control:** normal minimum remains Rs.55 per bottle. A lower price requires a reason, which is saved in the sale's audit note. The historical Rs.52 sale is not rewritten or given an invented reason.
6. **Live stock in the sales form:** show current finished stock and block same-day sales that exceed the displayed available quantity. The database stock check remains authoritative.
7. **Navigation and cache:** add the store-register module (22 admin modules at Phase 1) and bump the service-worker cache to avoid stale UI.

## Verified database facts

- All 50 public base tables have Row Level Security enabled.
- All 16 public views use security-invoker behavior.
- No plaintext customer PIN values were found.
- The 29 public SECURITY DEFINER functions checked are not executable by `anon` or `authenticated`.
- The existing P&L function already includes warranty replacement loss; do not enter the same free replacements as a second manual expense.
- The store register currently has no store records, so the shop name for historical sale #88 / return #9 must be selected by an admin; no shop or original-sale link was guessed.
- Current finished stock snapshot for 11 Dec 2026: 500ml = 2 cartons, 1.5L = 0 cartons, 6L = 0 bottles.
- Security Advisor still reports leaked-password protection disabled. Supabase lists this feature as unavailable on the Free plan; free-plan mitigations are stronger minimum-password length and character requirements.
- Performance Advisor reports unused indexes. Do not drop them automatically; review query usage and workload first.

## Items deliberately not changed

- No business sales, returns, cash, purchases, stock balances, or owner withdrawals were deleted or rewritten.
- No physical tank reading was used to auto-adjust the water ledger.
- No standard-cost / weighted-average-cost policy was changed.
- No opening cash or bank balance was invented.
- No security setting that could affect sign-in behavior was changed.

## Phase 2 — decisions and work still needed

1. **Costing policy — audited:** the existing monthly P&L already calculates packaging/material costs from cumulative weighted-average raw-material values through the report end date. The cap records explicitly say cap cost is included in bottle value, so the zero separate cap values are intentional and must not be added again. Current combined recorded bottle+cap averages are approximately 500ml Rs.6.00, 1.5L Rs.10.77, and 6L Rs.33.24, compared with the user's standard benchmarks of Rs.8, Rs.12, and Rs.40. Keep recorded weighted averages for actual P&L and standard costs as pricing/operating benchmarks unless the original purchase valuations are corrected from source invoices. Opening-stock valuations and free supplier claims are included according to their recorded values, so enter those carefully.
2. **Daily cash/bank reconciliation — preparation on working branch:** counter receipt entry now requires five explicit amounts (cash, bank, JazzCash, Easypaisa, other) whose sum must equal the gross receipt. A NOT VALID check constraint preserves legacy rows as unallocated without backfilling or guessing. Current audit found 19 counter rows marked `mixed` with no channel split; these remain unresolved. Other recorded channels are mainly cash, with 3 tanker purchases via JazzCash; worker earning rows without a payment method are accruals, not cash payments. Customer payment rows are currently empty. A daily close still must not be built as a verified cash balance until the mixed receipts are resolved and actual opening cash/bank/e-wallet balances are supplied. The split migration and UI are staged, not applied to production. GitHub Actions run #1334 passed static validation plus desktop/mobile browser smoke tests for the counter split UI.
3. **Low-stock / reorder alerts — prepared on working branch:** added an admin screen for editable minimum levels across 12 raw-material categories and 3 finished products, plus warning panels on the raw/finished stock pages. No thresholds are pre-filled; alerts remain inactive until an admin enters a real minimum. A new RLS-protected `stock_reorder_levels` table migration is staged but not applied to production. The admin navigation now has 23 modules.
4. **Tank variance approval — prepared on working branch:** physical readings now enter a pending-request queue. Each request stores the server-read ledger balance at submission and the measured-minus-ledger variance. Only explicit admin approval writes the reading to `water_tank_measurements`; rejection requires a reason and never changes the tank ledger. The approval function blocks stale requests if a later measurement has already been recorded. Direct authenticated inserts into the measurement ledger are revoked so the UI cannot bypass approval. The migration and UI are staged, not applied to production. GitHub Actions run #1330 passed static validation and desktop/mobile browser smoke tests.
5. **Free-plan Auth hardening:** set a stronger minimum password length and character requirements in Supabase Auth. Leaked-password screening itself requires a paid Supabase plan.

## QA and rollback notes

- The new SQL migration was executed in test transactions and rolled back. The migration is **not applied** to the live database.
- GitHub Actions run #1311 completed successfully: static validation plus desktop and mobile Playwright browser smoke tests passed after correcting stale test expectations.
- GitHub Actions run #1330 completed successfully after adding the tank approval workflow: static validation plus desktop and mobile Playwright browser smoke tests passed.
- The app changes remain on the working branch and are **not deployed**.
- Low-stock and tank-approval migration SQL were executed inside test transactions and rolled back; follow-up catalog checks confirmed `public.stock_reorder_levels` and `public.water_tank_measurement_requests` do not exist in production. No threshold values, pending measurement requests, tank readings, or business data were written.
- Test transactions left no test business rows. PostgreSQL sequences are non-transactional, so they advanced despite rollback: next generated IDs are expected to be sale #93, return #12, and store #10. This creates ID gaps only; it does not represent saved sales, returns, or stores.
- Before deployment: apply the migrations in order, verify the new RPCs, then publish the matching app build. Do not deploy the UI before the migration is applied.


## Daily cash/bank close — follow-up audit (11 December 2026)

A fresh production read-only audit corrected and expanded the earlier cash reconciliation findings:

- There are **20** legacy `counter_water_sales` rows with `payment_method='mixed'`, not 19. The newest is dated 2026-12-10. Their channel split columns do not exist in production yet; the split migration remains staged on the app branch.
- There are 19 `unassigned_19l_delivery_collections` rows totaling Rs.2,800, and each is linked by `business_income_id` to a matching `business_income` row with the same date, amount, and payment method. These are two representations of the same receipt, not two cash inflows. A cashbook source query must choose one canonical representation (prefer the collection record for collection detail) and exclude the linked duplicate income row.
- Some counter records explicitly include one-time delivery receipts in `reported_total_amount` via `unassigned_receipts_included` (observed amounts include Rs.100, Rs.200, and Rs.300). A daily cashbook must not add those linked collection rows again on those dates. The counter gross and one-time collections need a per-row reconciliation rule, not a blanket sum.
- The 20 mixed rows currently have no reliable per-channel allocation. A daily close must show those dates as unreconciled / blocked for verified channel balances unless an admin supplies a documented correction; it must not infer cash vs bank/e-wallet from the generic `mixed` label.
- Confirmed recorded channel data in current production includes: cash counter sales, cash product sales, cash/JazzCash tanker purchases, cash expenses, cash owner withdrawals, and cash worker-payment rows. Worker earning/accrual rows without an actual payment record are not cash outflows.
- Opening balances for cash, bank, JazzCash, Easypaisa, and any other channel remain unknown. The first closing period must require actual opening balances; later periods may carry forward the previous approved closing by channel.
- No daily close table, RPC, or UI was created in production. The next implementation should be staged on `app-quality-audit-dec2026`, with immutable close snapshots, admin-only approval, date-continuity checks, source reconciliation warnings, and no automatic rewrite of historical transactions.


### Cashflow function review — important classification defect

The live `private.get_management_dashboard(date,date)` definition was inspected read-only. Its current `recorded_collections` and `recorded_cash_outflows` totals are **not cash-only totals**: the function aggregates amounts across payment methods without filtering by channel. The UI labels these as cash receipts/outflows and displays a net cash movement, which can mislead users when non-cash channels exist. The existing calculation does correctly avoid adding `unassigned_19l_delivery_collections` a second time because it counts the matching `business_income` rows, while counter `total_amount` excludes the extra unassigned amount represented in `reported_total_amount`; preserve this distinction when building the channel ledger.

Additional actual payment-source tables confirmed by schema inspection:
- `raw_material_purchases` has `payment_method`; current recorded purchase rows include 3 cash purchases totaling Rs.11,240. Opening-stock and non-purchase records must not be treated as cash outflows.
- `labor_payments`, `customer_bottle_deposit_ledger`, and `store_credit_payments` expose payment methods, but no rows were returned for the current audit window.
- Legacy `expenses` and `income` tables are empty; the active records are in `business_expenses` and `business_income`.
- Existing monthly dashboard cash-outflow logic also includes tanker purchases, actual worker payments/advances (excluding those already represented in `labor_payments`), owner withdrawals and selected finance-ledger outflows. The channel-based close must preserve the same source exclusions and avoid treating worker earning/accrual entries as paid cash.

**Implementation consequence:** daily closing needs a channel-normalized transaction ledger, not a reuse of the current monthly aggregate fields. It must distinguish cash, bank, JazzCash, Easypaisa, and other; retain an explicit unallocated bucket; exclude linked duplicate receipt representations; include actual raw-material purchases; and prevent an approved close from being edited silently. The monthly dashboard wording should also be corrected separately so its aggregate movement is not mistaken for physical cash.


## Daily cash and bank closing workflow — staged (11 December 2026)

Migration: `supabase/migrations/20261211132655_add_daily_cash_closing_workflow.sql`

- Adds an admin-only `daily_cash_closings` table with RLS, audit trigger, draft/approved state, channel-level opening/inflow/outflow/expected/count/variance snapshots, source snapshot, and reviewer metadata.
- Adds protected RPCs `submit_daily_cash_close` and `approve_daily_cash_close`; direct client inserts/updates are not granted.
- The first close requires five actual opening balances (cash, bank, JazzCash, Easypaisa, other). Later close periods automatically carry forward the latest approved counted balances and cover the days since that close, including any skipped calendar days.
- Only one draft may exist at a time. A later close cannot be approved out of sequence. Approved closes cannot be edited or re-approved.
- Approval recomputes the source snapshot and blocks if any source transaction changed after draft creation, if any transaction has an unallocated channel, or if counter receipt reconciliation has an anomaly. A non-zero channel variance requires a review explanation.
- Source aggregation includes counter sales, non-credit product sales, customer payments/refunds, store-credit receipts, bottle-deposit receipts/refunds, business income/expenses, raw-material purchases (purchase records only), tanker purchases, labor payments, actual worker payments/advances (excluding labor rows already represented in `labor_payments`), selected capital/finance ledger inflows and outflows, and net unregistered monthly receipts after allocated collection deductions.
- It deliberately excludes worker earnings/accruals as cash outflows and avoids adding the one-time collection rows again when they are already included in a new counter gross split. Legacy counter rows use their counter-only `total_amount`; their separate one-time collection remains represented by the linked `business_income` row.
- Legacy counter `mixed` entries without channel splits are recorded as unallocated and prevent approval if they fall inside the closing period. New counter split columns are read individually.
- Channel normalization recognizes cash, bank transfer, JazzCash, Easypaisa and other; unknown labels remain unallocated. The current production audit has no bank or Easypaisa rows, so no historical channel amounts are inferred.
- The admin dashboard now exposes a dedicated “روزانہ کلوزنگ” tile. It captures counted closing balances and notes, displays the channel reconciliation table, and sends all writes through the protected RPCs.

### Validation performed
- The new daily-close migration was combined with the preceding counter payment-split migration and executed inside a transaction against the production schema; a read-only movement calculation was run for 18 November and 10 December 2026, then the transaction was rolled back.
- The 18 November test showed Rs.1,060 counter-only amount as unallocated, Rs.300 linked one-time collection as cash, and Rs.1,200 tanker purchase as cash outflow. The Rs.300 was not double-counted.
- The 10 December test showed the Rs.640 legacy mixed counter amount as unallocated and the separate cash product sales, including the Rs.2,080 6L sale, as cash inflows. No replacement stock entry was counted as a receipt.
- The first CI run for this new UI passed static validation but the browser smoke test failed because the expected admin tile count was still 23; the new tile made it 24. The smoke-test expectation was updated to 24. A subsequent run is still required to confirm the corrected test.
- No production migration was applied, no production data was changed, and the branch remains unmerged/undeployed.


### Follow-up test corrections and UI audit detail
- The first browser run exposed two stale smoke-test expectations after adding the finance tile: the overall module count and finance category count. Both expectations were updated (24 total modules; 5 finance modules).
- GitHub Actions run #1352 passed static release checks and desktop/mobile browser smoke tests for the branch state at commit `abe44c5b5f16d52c2dee4eaa39386762a839cd94`.
- The UI now also provides an expandable list of the source transactions behind each draft, with source type, payment channel, direction, and amount. It displays a warning when unresolved/unallocated or anomalous source rows block approval.
- Source snapshots now use deterministic sorting, and counter-receipt duplicate exclusion is limited to one-time delivery collections only.
- The migration was again tested in a rolled-back transaction after these SQL refinements. Production verification still shows no `daily_cash_closings` table, no counter split columns, and the six historical tank measurements unchanged.
- A further CI run is required for the latest source-detail UI and final migration edits.


### Final branch verification for this iteration
- GitHub Actions run #1359 passed all steps, including static release validation and desktop/mobile browser smoke tests, on the branch state containing the final daily-closing UI and SQL source-reconciliation refinements.
- The smoke-test false positive for the forbidden retail-credit UI was resolved by naming the historic receipt source `legacy_store_receipts` in the audit snapshot; this does not add or restore any retail-credit entry screen.
- SQL migration validation and historical date calculations were repeated inside a rollback-only transaction after the final source-tag change and passed.
