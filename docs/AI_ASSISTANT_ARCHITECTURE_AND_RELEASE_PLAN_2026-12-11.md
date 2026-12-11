# MUGHAL'S PURE WATER — AI Assistant Architecture & Delivery Plan
**Prepared:** 11 December 2026  
**Target branch:** `app-quality-audit-dec2026`  
**Status:** Design specification only. No production schema, app, authentication, or business data changed.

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
