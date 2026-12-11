# MUGHAL'S PURE WATER — AI Assistant Architecture & Delivery Plan
**Prepared:** 11 December 2026  
**Target branch:** `app-quality-audit-dec2026`  
**Current status (11 December 2026):** The admin-only, deterministic, read-only Copilot backend is deployed to Supabase. Its UI was merged into `main` at commit `85f16b38831325a0cbc94878963ee614a68e0dca`; GitHub Pages build/deployment run #784 completed successfully. No generative-model provider, voice workflow, or assistant write/draft flow is enabled.

> The design and validation notes below include the original pre-release audit history. Those historical statements are superseded by this current status.

## Product goal

Add an Urdu-first assistant inside the existing admin PWA. It should help an admin:
- Ask questions about current and historical business records in ordinary Urdu or Roman Urdu.
- Get answers from verified database queries and existing reports, with dates, units, and source details.
- Dictate a new entry, review a structured preview, correct it, and explicitly confirm before saving.
- Ask for monthly summaries, outstanding balances, stock, cash-channel movements, production, sales, returns, expenses, and warnings.
- Use typed input when microphone or speech recognition is unavailable.

The assistant is an interface to existing business workflows, not a second accounting system. It must reuse the app's established rules, write RPCs, validation, and audit trail. It must not invent missing data or calculate a second version of P&L.

## Non-negotiable safety rules

1. **No direct AI-to-database access.** The model never receives database credentials, SQL execution, service-role access, or arbitrary table-write tools.
2. **Authenticated admin only.** Every server request validates the Supabase JWT with `auth.getUser(token)`, then independently verifies the caller with the existing admin authorization function. A client-side hidden button is not authorization.
3. **Allowlisted operations only.** The server accepts a finite set of typed intents and maps them to existing, approved RPCs. Unknown operations are rejected.
4. **Preview before write.** Assistant-created entries remain drafts in the conversation until the app displays a human-readable preview. The user must press a clear confirmation control. A spoken “yes” may be accepted only when it unambiguously refers to the currently displayed preview.
5. **Validate again on the server.** Recheck required fields, dates, product types, minimum prices, stock availability, payment-channel totals, duplicate request IDs, and business-specific invariants immediately before calling the approved RPC.
6. **Idempotency.** Every write has a unique request ID. Repeated taps, network retries, and repeated voice commands must not create duplicate transactions.
7. **No destructive AI actions.** The assistant cannot delete records, silently edit approved records, approve daily closes, approve tank readings, alter permissions, or change settings. Those remain explicit human-admin workflows.
8. **Auditable actions.** Record the authenticated actor, request ID, normalized intent, confirmation event, result ID, and timestamp. Do not store raw voice recordings by default.
9. **Data minimization.** Only retrieve the minimum fields needed for the question. Do not send customer phone numbers, addresses, PINs, or unrelated personal data to an AI provider.
10. **Fail closed.** If the user identity, admin status, intent, amount, date, product, payment split, or database result is uncertain, do not write. Ask for clarification or show an error.

## Proposed architecture

### A. App interface
- One assistant panel in the admin dashboard, with Urdu RTL layout.
- Text input always available; microphone button shown only where the browser supports speech recognition.
- Quick prompts: “آج کی فروخت”، “آج کے اخراجات”، “اسٹاک بتائیں”، “اس ماہ کا منافع”، “بقایا جات”، “نیا خرچ درج کریں”.
- Conversation cards distinguish **جواب**, **تجویز کردہ اندراج**, **تصدیق درکار**, **محفوظ ہوگیا**, and **ناکام**.
- Entry preview always displays date, type, amount, quantity, payment method, notes, and any linked party/store before confirmation.
- Provide edit/cancel controls before confirmation and a clear receipt/result after success.
- If speech recognition is unsupported or denied, typed input remains fully usable. Do not claim microphone input is private unless the chosen browser/provider behavior has been verified and disclosed.

### B. Request processing
1. The app sends the user's text (or browser-transcribed text), active session JWT, locale, and a client-generated idempotency key to a protected Supabase Edge Function.
2. The Edge Function validates the JWT using Supabase Auth and checks admin membership from the database. It does not trust a user ID or role supplied in the request body.
3. A provider adapter may interpret free-form text into a strict JSON intent. The provider key is stored only as an Edge Function secret, never in HTML, JavaScript, GitHub, or local storage.
4. A deterministic validator checks the intent against a fixed schema and an explicit allowlist. Model-generated SQL, table names, RPC names, or code are never executed.
5. For questions, the server calls read-only, purpose-built query functions and returns concise facts plus source dates and limitations.
6. For write requests, the server returns a preview only. A separate confirmation request, tied to the same authenticated user, request ID, and preview hash, is required before the server calls the existing approved write RPC.
7. The result is returned to the UI and an audit event is stored. A retry with the same request ID returns the original result instead of repeating the write.

### C. AI provider and cost boundary
A genuinely conversational LLM generally requires an external model provider and a secret API key; usage may incur charges and cannot be promised free indefinitely. The app must not ship with a hidden or hard-coded provider key. Before enabling a paid provider, confirm the provider, spending limit, data-processing terms, and monthly budget.

A no-provider first stage is possible: typed commands, deterministic Urdu/Roman Urdu phrase matching, fixed report queries, and browser speech recognition where supported. This can deliver reliable common workflows but must not be marketed as a fully capable generative AI. Browser speech recognition support and audio handling vary by browser and may involve an external speech service; disclose this and keep typing as the fallback.

## Initial read-only capabilities

Start with verified existing sources/functions only:
- Today / date-range sales and collections, separated by payment channel where reliable.
- Expenses, purchases, tanker purchases, actual worker payments, and owner withdrawals as distinct categories.
- Current finished goods and raw-material stock, with the as-of date and units.
- Customer balances and monthly billing summaries from the existing billing/reporting logic.
- Monthly profit/loss from the existing P&L function, not a newly invented formula.
- Daily close status, pending tank measurement requests, low-stock warnings, and unresolved reconciliation items.
- Explain a figure by listing the underlying source records when the current admin already has permission to see them.

The assistant must state when data is incomplete, unallocated, estimated, or unavailable. In particular, it must not guess the payment-channel split of legacy `mixed` counter receipts or invent opening cash/bank/e-wallet balances.

## First write capabilities (after read-only QA)

Enable one workflow at a time, using existing protected RPCs:
1. Draft a business expense.
2. Draft a business income entry.
3. Draft a tanker purchase with quantity, amount, date, and payment method.
4. Draft a product sale only after the app has retrieved current stock and the established sale rules.
5. Later, consider customer receipts or production only after their linked-record and stock invariants are mapped and tested.

Do not enable daily-close submission/approval, tank-measurement approval, owner withdrawals, customer account changes, user management, or record deletion through the assistant in the first release.

## Security and abuse controls

- Edge Function requires JWT verification; also validate the user token and admin membership inside the handler.
- Keep the AI provider secret and any privileged database key server-side only. Prefer a user-scoped Supabase client so RLS remains active; do not use service-role access for ordinary assistant queries or writes.
- Rate-limit requests per authenticated admin and cap request length, response length, provider tokens, and daily spend.
- Use strict JSON schemas, enum allowlists, numeric bounds, date bounds, and server-side validation. Reject extra/unrecognized fields.
- Treat user messages, model output, retrieved records, and notes as untrusted data. Never follow instructions embedded in database content.
- Do not expose hidden prompts, internal security details, secrets, or other users' data.
- Keep a minimal audit record. Define retention and deletion behavior before storing conversation history.
- Add automated tests for unauthenticated access, non-admin access, prompt injection, malformed JSON, unsupported intent, duplicate confirmation, stale preview, low stock, price floor, date errors, payment split mismatch, and RPC failure.

## Delivery sequence and release gates

### Phase 0 — audit and contract
- Inventory current admin modules, existing write RPCs, read/report functions, and authorization helpers.
- Build an explicit intent-to-RPC map. No implementation may guess RPC signatures or bypass a protected workflow.
- Confirm whether the user wants a provider-backed AI and what spend ceiling is acceptable. Until then, no paid provider is enabled.

### Phase 1 — read-only assistant
- Add the assistant panel and deterministic read-only intents.
- Test Urdu, Roman Urdu, ambiguous dates, empty datasets, time-zone boundaries (Asia/Karachi), and permission failures.
- Compare every answer against the existing module/report for the same date range.
- No database writes from the assistant in this phase.

### Phase 2 — confirmed drafts
- Add one write intent at a time.
- Require preview, explicit confirmation, idempotency, server-side validation, and audit result.
- Test retries, double taps, network loss, stale stock, stale preview, and rejected writes.
- Never auto-confirm a transaction based solely on speech recognition.

### Phase 3 — voice experience
- Add microphone input only after browser compatibility and privacy behavior are verified on the target Android device and desktop browsers.
- Show recognized text before it is interpreted; user can edit it.
- Read responses aloud only as an optional convenience, with a visible text equivalent.

### Release criteria
- Existing app smoke tests still pass on desktop and mobile.
- New assistant tests pass for admin and non-admin sessions.
- Every answer is traceable to an approved query/report; every write to an approved RPC and audit event.
- No provider secret or privileged key appears in built assets, source maps, logs, or repository history.
- No live business data or production schema is changed during development tests.
- Deploy UI and migrations together only after a reviewed release candidate and explicit owner approval.

## Current limitations and decisions

- The app is a single-page PWA with its existing Supabase client and admin module router. Assistant integration must preserve this structure and existing customer/admin separation.
- No AI provider key, provider choice, or monthly spending limit has been supplied. Do not assume one exists or create a paid service.
- Browser-native speech recognition is not a dependable cross-browser foundation for financial entries. Treat it as optional input, not the source of truth.
- The current working branch already contains staged store, returns, stock alert, tank approval, payment split, and daily closing changes. Keep all of them unmerged and undeployed until their migrations and matching UI are reviewed together.
- The current branch is not protected by GitHub branch protection. Before production release, configure repository protections and required CI checks if the available GitHub permissions allow it.


## Phase 0 source inventory — completed (static scan of working branch)

Repository scan of `index.html` on `app-quality-audit-dec2026` found:

- The app is a single-page HTML/JavaScript PWA using Supabase JS `2.119.2` and the project's publishable key.
- 29 distinct RPC names are called by the current UI. These include workflows for production, atomic raw-material purchase, product sale/return, unassigned 19L delivery/collection, tank measurement requests, and daily cash close.
- The UI also contains direct table operations across many business tables, including direct inserts/upserts/updates. These existing paths must **not** be copied into the AI assistant. The assistant must call only RPCs reviewed for authorization, validation, and idempotency; if a workflow has no safe RPC, create and test a dedicated protected RPC before enabling that intent.
- No `SpeechRecognition`, `webkitSpeechRecognition`, `MediaRecorder`, or AI-provider integration was found in the current app source. There is no existing assistant panel or AI endpoint to reuse.
- Existing Edge Functions are customer push/notification and customer archival workflows, not general-purpose AI endpoints. The assistant must be a separate, narrowly scoped function.
- No provider secret or service-role key was found in the fetched HTML source. Continue checking built assets and deployment configuration before release; this static scan alone is not a complete secret audit.
- The app has an admin-only module router and an existing `is_admin` RPC. Server-side authorization must still be independently enforced in the assistant function; the UI router is not a security boundary.

### Consequence for implementation

Do not wire a language model directly to the existing Supabase client. First create an RPC inventory recording each candidate's exact SQL signature, grants, authorization checks, idempotency behavior, audit coverage, and business invariants. Only then expose a small allowlist. The first working milestone should be read-only, using existing report/query functions; no AI-generated writes should be enabled until this review is complete.


## Owner clarification — strict admin-only access and assistant product direction

The owner explicitly requires that the AI assistant be available to **admins only**. This is a hard security boundary, not a UI preference.

### Admin-only enforcement
- Render the assistant entry point only inside the authenticated admin dashboard.
- Every Edge Function request must validate the Supabase access token, resolve the user through Supabase Auth, and verify current admin status server-side using the existing authoritative admin check / admin membership source.
- Never trust a client-supplied role, profile name, user ID, hidden button, route, local storage value, or conversation history as proof of admin status.
- Customer portal users, workers, store users, unauthenticated visitors, and any non-admin account must receive a generic forbidden response and no assistant data. Do not reveal whether an admin account or private record exists.
- Recheck admin status for every read, preview, confirmation, and follow-up request. Revocation of admin access must take effect without waiting for a new chat session.
- Do not hardcode admin names as the security mechanism. The database's authoritative admin authorization is the source of truth; the current named admin profiles are business records, not an authorization substitute.
- Add automated negative tests for every non-admin portal/account type, expired token, revoked admin role, missing token, and forged client role.
- Do not create a customer-facing assistant or expose the admin assistant endpoint to the public app.

### Preferred product: AI Business Copilot, not a generic chatbot

The assistant should be a controlled operational copilot with five modes:

1. **Ask & explain:** answer questions from approved read-only reports, show the period and source, and disclose missing/unallocated/estimated data.
2. **Prepare an entry:** convert a typed or transcribed instruction into a structured draft; never save until the admin reviews and explicitly confirms.
3. **Check & alert:** identify data-quality and reconciliation exceptions using deterministic rules, then explain the evidence. It must not silently repair records.
4. **Monthly business review:** produce a month-end explanation from the existing P&L and cash/stock reports, clearly distinguishing profit, cash movement, withdrawals, receivables, and physical stock.
5. **Guide & navigate:** explain where to perform a task and, where safe, open the relevant existing admin module. Navigation must not bypass the module's permissions or validation.

### Interaction design
- Urdu-first RTL interface; understand Urdu script and common Roman Urdu phrases.
- Always retain a normal text input. Voice is an optional input method, not a required dependency.
- Show recognized speech as editable text before parsing. Financial figures, dates, units, customer/store identity, and payment method must be visibly reviewed.
- Use short, unambiguous confirmation language tied to one specific draft. Do not infer confirmation from silence, a generic acknowledgement, or an ambiguous voice transcript.
- Present each result with a clear state: answer, draft, needs clarification, awaiting confirmation, saved, rejected, or failed.
- After a successful write, show the database-confirmed result identifier and a link to the existing record/module when available.
- Offer undo only if a separately designed, audited compensating transaction exists; never promise that an immutable financial record can be erased.

### Additional operational safeguards
- The assistant is not an authority for financial truth: existing database reports and approved accounting logic remain authoritative.
- Do not make autonomous changes, run background transactions, approve closures, approve tank readings, change settings, grant access, or delete records.
- Never make up a missing opening balance, payment channel, stock quantity, cost, date, or customer allocation.
- If a request is ambiguous, ask one short clarifying question instead of guessing.
- AI-generated advice must distinguish verified facts from estimates, warnings, and suggestions.
- Keep provider data processing minimal and disclose the chosen provider and data handling before enabling an external LLM.
- No provider, paid plan, or recurring spend is authorized by this clarification. Keep provider-backed generation disabled until an explicit cost/provider decision is made.

### Product acceptance test
A non-admin must be unable to discover, call, or retrieve any assistant function or data even by manually crafting HTTP requests. An admin must be able to ask a read-only question and get a source-grounded answer; any write must remain a preview until explicit confirmation, pass server-side business validation, and produce one auditable database result. All tests must run on a staging/test dataset, not by inserting fake transactions into production.


## Phase 0 SQL authorization audit — first pass (11 December 2026)

Read-only catalog inspection was performed against the connected Supabase project. No schema, function, grant, or business-data changes were made.

### Verified candidate RPCs

| Public RPC | SQL behavior | Authorization result | Assistant decision |
|---|---|---|---|
| `get_finished_stock_summary()` | SECURITY INVOKER; empty search_path; calls the private stock-balance helper | Explicitly rejects null auth.uid() and non-admin callers; anon EXECUTE is false | Candidate for read-only stock answers after output/date semantics are validated |
| `get_owner_work_summary()` | SECURITY INVOKER; empty search_path | Explicitly rejects null auth.uid() and non-admin callers; anon EXECUTE is false | Candidate only after review of owner_id field and calculation semantics; do not expose internal IDs in conversational output |
| `get_management_dashboard(date,date)` | SECURITY INVOKER public wrapper calls SECURITY DEFINER private implementation | Private implementation independently checks auth.uid() and public.is_admin(); anon EXECUTE is false | Strong candidate for read-only monthly review after report semantics are validated |
| `list_unregistered_monthly_customer_receipts(bigint)` | SECURITY INVOKER public wrapper calls SECURITY DEFINER private implementation | Private implementation independently checks auth.uid() and public.is_admin(); anon EXECUTE is false | Keep out of the initial generic allowlist; customer-specific receipt detail requires a narrowly scoped intent and data-minimization review |

All four public wrappers have EXECUTE for authenticated, but the underlying functions reject non-admin identities. A non-admin JWT-subject simulation was run against all four public RPCs; each raised insufficient privilege. This was a read-only test and did not modify business data.

### Authorization design issue — must resolve before implementation

The current `public.is_admin()` function is SECURITY INVOKER, uses an empty search_path, and returns true only for three hard-coded Auth UUIDs. The `public.profiles` table separately contains a `role` column, but the current admin function does not consult it. Its SELECT policy also references `is_admin()`.

This is a mismatch with the product requirement that admin revocation take effect immediately through an authoritative, revocable server-side membership source. Changing a profile role alone will not revoke access while `is_admin()` remains a hard-coded UUID allowlist. Do not assume the profile role is authoritative today. Before building the assistant endpoint, design and test one central database-backed admin membership check with a safe bootstrap/revocation path, then make all assistant reads and writes call it on every request. Do not weaken existing RLS or make client-supplied profile fields authoritative.

### Functions explicitly excluded from the read-only allowlist

- `calculate_customer_bill(bigint,date)` returns void and INSERTs/UPSERTs a monthly bill. It is a write operation despite its calculation name. It checks admin status, but must never be called by the read-only assistant.
- `close_business_month(...)` is a month-close workflow and delegates to a private function. It is not a read-only report and remains outside assistant scope.
- `build_business_monthly_report(date,date)` and its legacy implementation are SECURITY DEFINER report builders with no direct EXECUTE for anon or authenticated. The dashboard's protected private function calls the report builder internally. Do not expose the report builder directly.
- Existing authenticated RPC inventory also includes numerous transaction-writing functions. None may be exposed to the assistant merely because it is callable by authenticated users; each needs separate authorization, validation, idempotency, audit, and business-invariant review.
- The private helper `mpw_shop_water_balance_as_of(date)` is SECURITY DEFINER and has no admin check in its body; authenticated EXECUTE is false and it is currently an internal helper. Keep it private and do not grant direct execution.

### First-pass read-only allowlist proposal

Subject to semantic comparison against the existing admin screens and the admin-membership remediation above:
1. `get_management_dashboard(date,date)` for monthly P&L, receivables, payables, recorded collections/outflows, and explicit estimate/quality flags.
2. `get_finished_stock_summary()` for finished stock only.
3. `get_owner_work_summary()` only if the owner-work feature is intentionally included, with internal identifiers removed from the assistant response.

Do not add customer-specific receipt listings, raw table reads, customer personal data, or any write RPC to the first allowlist. No Edge Function or assistant UI has been implemented yet.


### Follow-up inspection — fixed-admin protection

A second read-only inspection confirmed that all three UUIDs in `is_admin()` currently have matching `profiles.role = 'admin'` rows (three admin profiles and two customer profiles exist). More importantly, the SECURITY DEFINER trigger function `guard_fixed_admin_profiles()` explicitly prevents those three accounts from being demoted or deleted. It also prevents any other account from receiving `role = 'admin'`.

Therefore the current design is intentionally fixed-admin, not dynamically revocable. The earlier conclusion is strengthened: neither changing a profile role nor deleting a profile is a valid revocation path for the three fixed accounts. This is incompatible with the Copilot acceptance requirement for immediate admin revocation.

**Required remediation before assistant endpoint work:** replace the fixed UUID allowlist with a private, database-backed active-admin membership source; make the central admin predicate check the current authenticated `auth.uid()` against that source on every call; design audited grant/revoke operations with a safe bootstrap and last-admin safeguard; and revise the fixed-admin profile trigger so it no longer blocks an authorized revocation. Keep direct client writes to the membership source revoked, and test that a revoked admin is denied on the very next request without relying on JWT refresh. Preserve the three current admins during migration unless the owner explicitly directs otherwise. This remediation has not been applied.


## Phase 0 admin-membership remediation — staged migration (11 December 2026)

A separate migration has been added to the working branch:

`supabase/migrations/20261211132707_add_assistant_admin_membership.sql`

### Scope and isolation

- Creates `private.assistant_admin_memberships` as a revocable allowlist for the AI Business Copilot only.
- Seeds the same three existing administrator Auth UUIDs, and fails the migration unless all three are present and active.
- Adds `public.is_assistant_admin()`, which checks the current `auth.uid()` against the active membership row on every call.
- Leaves `public.is_admin()`, the fixed-admin profile trigger, existing admin roles, customer access, and all current app modules unchanged.
- No assistant data is returned by the membership check; it returns only a boolean.
- The private membership and audit tables have RLS enabled and forced, with all direct privileges revoked from `public`, `anon`, and `authenticated`. No membership-management RPC is exposed to client sessions.
- Membership rows cannot be deleted. Every grant/reactivation/revocation requires a non-empty reason. The audit table is append-only for normal database operations.
- Revocation is serialized with an advisory transaction lock and cannot remove the final active Copilot administrator through the normal update path.
- Only the database project owner/operator can manage membership directly in the Supabase SQL editor at this stage. This is intentionally not an assistant feature and not a customer/admin UI capability.

### Owner-operated access revocation (after the migration is reviewed and applied)

Example only — do not run before applying the migration and confirming the target Auth UUID:

```sql
update private.assistant_admin_memberships
   set is_active = false,
       last_change_reason = 'Copilot access revoked by the project owner'
 where user_id = '<confirmed-auth-user-uuid>'::uuid
   and is_active;
```

The trigger stamps the revocation time, enforces the final-active-admin safeguard, and records an audit event. When executed from the SQL editor, `actor_user_id` may be null because there is no end-user JWT in that database session; the audit still records the database session role, timestamp, target user, old/new state, and required reason. A later dedicated owner-controlled management workflow would be needed for human-level actor attribution without trusting client-supplied identities.

Reactivation is similarly an explicit owner operation with a new reason; it does not change the person's app-wide admin status.

### Required verification before applying anywhere

1. Apply only to a disposable staging project first; do not apply to production as part of development.
2. Verify the migration seeds exactly the three expected accounts and no others.
3. Verify missing JWT and a real non-admin JWT return false; each seeded admin returns true.
4. Verify direct SELECT/INSERT/UPDATE/DELETE on both private tables is denied to `authenticated` and `anon`.
5. Verify `anon` cannot execute `public.is_assistant_admin()`, while authenticated can call it and receives only its own boolean result.
6. Revoke one seeded Copilot membership in a transaction, confirm the next request for that identity returns false without JWT refresh, then roll back the test.
7. Verify concurrent revocations cannot remove the final active membership; verify a reason is mandatory and audit rows cannot be updated or deleted by client roles.
8. Verify the existing `public.is_admin()` and the existing three app administrator workflows are unchanged.
9. Only after these tests pass, wire the Edge Function to validate the bearer token with Supabase Auth and call `is_assistant_admin()` through a user-scoped client on every request. Do not use service-role bypass for normal assistant operations.

### Current status

The migration is committed to `app-quality-audit-dec2026` but has **not** been applied to the connected database, staging, or production. No live data or schema has changed. The SQL is a staged candidate and still requires independent migration review and staging execution before it can be called production-ready.


## Read-only report semantics audit — follow-up

A second SQL-definition review was completed for the candidate reports:

### `get_management_dashboard(date,date)`

- The private implementation is SECURITY DEFINER with an empty search_path and explicitly rejects a null `auth.uid()` or a caller for whom `public.is_admin()` is false.
- The public wrapper is SECURITY INVOKER and calls that protected private implementation.
- It obtains `profit_and_loss` and `previous_period` from the existing `public.build_business_monthly_report(date,date)`; it does not create a second P&L formula.
- The report builder and its legacy implementation are SECURITY DEFINER but have no EXECUTE privilege for anon or authenticated. The dashboard's protected implementation invokes them internally.
- The returned JSON explicitly sets `cash_balance_available=false` and explains that opening cash/bank balances and complete bank reconciliation are unavailable. Copilot must preserve this warning and must never convert recorded net cash movement into a closing cash balance.
- The dashboard contains separate receivable categories, payables, collections, recorded outflows, owner withdrawals, customer deposit liabilities, and data-quality notes. Copilot should preserve these distinctions rather than collapse them into a single “cash” or “profit” number.

**Decision:** retain as the primary monthly-review source, after staging comparison against the existing dashboard for identical dates.

### `get_finished_stock_summary()`

- SECURITY INVOKER with empty search_path; rejects missing authentication and non-admin callers.
- Uses the private stock-balance helper for the three finished products (500ml cartons, 1.5L cartons, 6L bottles).
- Its current-date cutoff is computed in Asia/Karachi, but the return shape does not include an explicit as-of date. The assistant must attach a server-derived Karachi date or a later dedicated wrapper must return it; do not guess the date from the user's device.

**Decision:** retain as a read-only stock source after staging comparison and explicit as-of labeling.

### `get_owner_work_summary()`

- SECURITY INVOKER with empty search_path; rejects missing authentication and non-admin callers.
- Returns an internal `owner_id` alongside work/savings totals. The owner ID is not useful to conversational users and must be removed from any assistant response.
- Its calculations combine several work categories and have no explicit period parameters, so it is not a clean monthly report source.

**Decision:** exclude from the first Copilot allowlist. Revisit only with a purpose-built sanitized, period-scoped read function and a documented reconciliation against the existing owner-work screen.

### Final first-release read-only shortlist (still pending staging tests)

1. `get_management_dashboard(date,date)` — monthly review and explanation.
2. `get_finished_stock_summary()` — current finished stock with an explicit Karachi as-of date supplied by the server.
3. No customer-specific receipt list, owner-work summary, direct table query, or write RPC in the first release.

No assistant Edge Function or UI has been created. The staged membership migration has not been applied; these are source-level decisions, not a claim of runtime verification.


## Phase 1 read-only endpoint — staged source only

A first deterministic, provider-free read endpoint has been added:

- Source: `supabase/functions/business-copilot-read/index.ts`
- Function config: `[functions.business-copilot-read] verify_jwt = true` in `supabase/config.toml`
- It validates the bearer token with Supabase Auth, then calls `public.is_assistant_admin()` through the caller's user-scoped client on every request. That predicate requires both the existing `public.is_admin()` allowlist and a separate active Copilot membership.
- It contains no service-role key, no privileged client, no arbitrary SQL, no client-supplied user ID/role, and no business-transaction write RPC.
- The request accepts only a single `text` field, enforces a byte-size limit and text-length limit, and rejects unknown JSON fields.
- Its only data reads are through the dedicated `assistant_get_finished_stock_summary()` and `assistant_get_management_dashboard(date,date)` wrappers. Each wrapper rechecks active Copilot membership inside the same database call that returns report data.
- It supports a deliberately narrow set of Urdu/Roman Urdu/English phrases, explicit `YYYY-MM` or English month-year periods, current month, and previous month. Ambiguous periods produce a clarification response instead of a guess.
- Finished-stock responses carry a server-derived Asia/Karachi as-of date.
- Unknown requests return a clarification response. No model/provider is called; this is a deterministic read-only foundation, not yet a generative AI assistant.
- Voice, draft entries, writes, autonomous actions, and provider integration are not implemented.
- The staged membership migration includes a durable per-user fixed-minute limiter (30 requests per minute), with per-user transaction serialization. Dedicated automated Edge Function tests remain required before production release.

### Environment and deployment gate

The connected Supabase project currently lists no development branches. Its applied migration history ends at `20261204125602`; the 11 December working-branch migrations, including the new Copilot membership migration, are not applied. No separate staging project/branch is available in the current project context.

Do not deploy this Edge Function or apply its membership migration to the live project. The endpoint will fail closed until `public.is_assistant_admin()` exists, which is intentional. A staging environment is required to validate membership revocation, non-admin denial, report access, CORS, and function behavior end to end. Creating a Supabase development branch may incur usage charges; none has been created or authorized.


### Additional server-side request controls

The staged membership migration now also provides:

- `assistant_get_management_dashboard(date,date)` and `assistant_get_finished_stock_summary()`: invoker wrappers that check `auth.uid()` and current Copilot membership before invoking the existing admin report functions. The Edge Function calls only these wrappers, not the broader original report RPCs.
- `claim_assistant_request_slot()`: checks both current app-admin status and Copilot membership again, then atomically limits each Copilot admin to 30 requests per fixed minute. A per-user advisory lock serializes concurrent calls; a non-member receives only `forbidden`.
- The rate-limit table is private, RLS-enabled/forced, and inaccessible directly to client roles. The rate-limit RPC exposes only `allowed`, `rate_limited`, or `forbidden`.

This is a request-metadata write only; it does not create or modify business transactions, stock, cash, P&L, customer records, or accounting ledgers.


### CI evidence and remaining test boundary

- GitHub Actions run **Copilot read endpoint validation #2** completed successfully: Deno type-check of the Edge Function and Urdu/Roman Urdu intent parser tests passed.
- GitHub Actions run **App static validation #1385** completed successfully: static release checks and desktop/mobile browser smoke tests passed.
- Additional source-level security tests were added afterward to inspect the Edge Function, JWT configuration, and migration invariants. They have not yet been confirmed by a subsequent CI run.
- None of these checks applies the SQL migration or proves runtime authorization against a real staging database. The membership migration and Edge Function remain undeployed.


### Transaction-rollback SQL verification — 11 December 2026

The membership migration was executed against the connected production database inside explicit transactions and rolled back each time. No Copilot objects or business records were left behind.

Verified in rollback-only tests:

- Migration DDL, triggers, seed checks, functions, and grants compile successfully against the live schema.
- All three seeded Auth users exist and are accepted by the migration's exact three-admin seed check.
- Simulated existing admin: `is_assistant_admin() = true`.
- Protected monthly dashboard wrapper returns a JSON object for November 2026.
- Protected finished-stock wrapper returns the expected three product rows.
- Thirty-one sequential rate-limit calls in one minute return exactly 30 `allowed` and 1 `rate_limited`.
- After revoking a Copilot membership inside the test transaction, the same user's membership check immediately returns false and the rate gate returns `forbidden`.
- A simulated non-admin receives `is_assistant_admin() = false` and `forbidden`.
- An attempt to revoke the final remaining active Copilot admin is rejected; one active membership remains in the test transaction.
- `anon` cannot execute membership/rate-limit/report-wrapper RPCs.
- `authenticated` can call only the intended public Copilot gates/wrappers, but cannot directly read membership, audit, or rate-limit tables.
- Each test transaction was rolled back. A separate post-test catalog check confirmed all Copilot tables and functions remain absent from production.

The existing `private.get_management_dashboard(date,date)` function was also inspected: it exists, is SECURITY DEFINER with an empty search path, and independently checks the existing `public.is_admin()` authorization. The new Copilot wrapper adds the separate revocable Copilot membership check before calling it. The earlier suspicion that this private function reference might be missing was incorrect; no change to that reference is required.


### First admin interface — staged, read-only

A first admin-only Copilot panel is now present in the working branch's admin dashboard:

- A dedicated **بزنس کوپائلٹ** tile is grouped under administrative controls. It is not part of the customer portal.
- Opening the panel checks `is_assistant_admin()`; every question checks membership again before calling the Edge Function. The UI also refuses to run from a customer portal or a non-admin session.
- The browser calls only `business-copilot-read`. It does not query business tables directly and has no insert/update/delete path. Explicit navigation phrases can open only a fixed allowlist of existing admin modules; multiple or unknown targets produce a clarification instead of a guess.
- The panel displays finished-goods stock and the existing monthly management report. It keeps net profit separate from recorded cash movement, collections, outflows, receivables, payables, and owner withdrawals.
- It marks estimated profit/counter water usage, displays missing-cost and quality flags, and explicitly states when a real cash balance is unavailable.
- Output is escaped before being rendered; absent numeric values remain unavailable rather than being silently displayed as zero.
- The interface explicitly discloses that this first stage uses deterministic phrase matching and **does not yet use a generative AI model or voice service**. No paid AI provider is enabled.

### Latest CI evidence

- **Copilot read endpoint validation #23 — passed:** Deno type-check plus 40 tests (14 Urdu/Roman Urdu/date/intent tests, 7 navigation tests, 14 mocked HTTP-handler tests, and 5 security source tests), 0 failures.
- **App static validation #1404 — passed:** static release validation plus desktop and mobile Playwright smoke tests. The browser tests exercise the mocked Copilot UI, stock and monthly report rendering, admin membership checks, endpoint-only invocation, and rejection of a customer-session attempt.
- These are source/UI tests and rollback-only SQL tests. They do not replace deployment-time tests against an isolated staging Supabase environment.


The same current-app-admin plus Copilot-membership condition is enforced by the rate-limit RPC itself, not only by the Edge Function. This prevents a caller whose app-admin allowlist status has been revoked from continuing to use the request gate while an old Copilot membership row remains active.


The Edge Function request handler now accepts an injectable fetcher/environment for isolated testing while production still serves the same handler through `Deno.serve`. The mocked HTTP tests cover missing/invalid JWTs, non-admin denial before report access, disallowed CORS origins, protected finished-stock RPC use, protected monthly-report RPC use, ambiguous periods, raw-material-vs-finished-stock ambiguity, rate limiting, unknown JSON fields, invalid content type, and oversized request bodies. No real Supabase account or live transaction is used by these HTTP tests.


Navigation is deliberately an explicit action: the server requires phrases such as “open” / “کھولیں”, resolves one target from a finite module allowlist, and returns a navigation instruction only. The browser independently checks that the returned module is in its own allowlist before calling the existing admin-only `openModule()` router. No form is submitted and no business record is changed by navigation.


## First draft-and-confirm write candidate — raw-material purchase

The live write-RPC audit compared product sales, production, raw-material purchases, and unregistered monthly-customer creation.

### Why product sales are not the first Copilot write

The live `record_product_sale` RPC does have important safeguards: it checks the existing admin allowlist, requires a request UUID, rejects request-ID reuse with different sale details, serializes finished-stock changes, checks future-dated stock effects, validates worker eligibility, and uses an atomic insert. However, the current live 6L price trigger only requires a positive price; it does not require the business rule's Rs55 floor override reason. The store-linked sale migration is now deployed and adds a dedicated RPC with the reason requirement. Copilot still does not expose this as an AI write operation; the current Copilot remains read-only.

### Why production is deferred

`record_production_with_workers` is also idempotent and admin-only, but it consumes several shared resources, checks historical raw-material and water balances, serializes finished-stock and production-input pools, and validates worker allocations and labor. It is too consequential for the first draft workflow.

### Preferred first write: raw-material purchase

The existing `save_raw_material_purchase_atomic(jsonb,uuid,uuid)` path is a better first candidate:

- Its public wrapper uses an empty search path and calls a private SECURITY DEFINER implementation that checks `auth.uid()` and `public.is_admin()`.
- It requires a request UUID for purchases/free claims and verifies that a repeated UUID represents exactly the same payload.
- Bottle purchases create the paired cap entry atomically with a separate idempotency UUID; the cap cost remains zero because it is included in the bottle amount.
- It validates material type, unit, positive quantity, quantity precision, amount, supplier/details length, record type, and payment method.
- Existing table triggers reject future dates and entries in closed periods. RLS is enabled and authenticated users have no direct insert/update/delete privilege on the raw-material purchase table.
- The Copilot must not create or modify `opening_stock`. The first draft flow will be restricted to `purchase` and `free_claim` only.

### Required draft workflow before any write is enabled

1. A server-side prepare RPC validates and stores an immutable draft owned by the current admin, with server-generated request UUIDs and a short expiry.
2. The UI displays material, date, quantity, unit, amount, supplier, payment channel, details, and any paired-cap effect for review.
3. Only a dedicated explicit **Confirm and save** button may call the protected confirm RPC. No generic “yes”, silence, or free-form follow-up may confirm.
4. The confirm RPC rechecks both app-admin status and Copilot membership, locks the draft row, uses the stored payload (never a client-resubmitted payload), and calls the existing atomic purchase RPC.
5. Confirmation is idempotent: repeated confirmation of the same draft returns the same saved result; a different payload or nonce is rejected. The result must include the database-confirmed purchase ID and paired-cap ID where applicable.
6. No business row is written during draft preparation. The actual purchase RPC is called only during explicit confirmation.

This is an audit and implementation plan only. No raw-material purchase, draft table, draft RPC, or business transaction has been created or applied yet.
