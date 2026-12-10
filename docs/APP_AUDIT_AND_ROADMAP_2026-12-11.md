# MUGHAL'S PURE WATER — App Audit & Improvement Roadmap
**Audit date:** 11 December 2026  
**Working branch:** `app-quality-audit-dec2026`  
**Production status:** No merge, migration application, or deployment was performed.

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
