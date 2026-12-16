# MUGHAL'S PURE WATER

اردو RTL پانی کے کاروبار کی مینجمنٹ ایپ (PWA)۔

- تفصیلی اردو تکنیکی/ڈپلائمنٹ نوٹس: [README_UR.txt](README_UR.txt)
- مختصر ریلیز نوٹس: [README_URDU.txt](README_URDU.txt)
- موجودہ release gates اور اگلے verification steps: [RELEASE_READINESS_20261109.md](RELEASE_READINESS_20261109.md)
- 2026-11-10 برانڈ اور تاریخی ڈلیوری جانچ: [RELEASE_READINESS_20261110.md](RELEASE_READINESS_20261110.md)
- 2026-11-13 تازہ ریلیز اور 19L/اسٹاک تصدیقی نتائج: [RELEASE_READINESS_20261113.md](RELEASE_READINESS_20261113.md)
- 2026-11-14 جامع سکیورٹی، ایڈمن نیویگیشن، آج کی سرگرمی اور ڈیٹا سالمیت آڈٹ: [RELEASE_READINESS_20261114.md](RELEASE_READINESS_20261114.md)

**Security note:** Supabase organization is on the Free plan. Leaked-password protection is a Pro-and-above feature and is unavailable on this plan. The public stock-adjustment and inline new-shop sale RPCs intentionally use SECURITY DEFINER because they perform multi-table atomic writes. Both explicitly require a signed-in user and `public.is_admin()`, pin `search_path` to empty, and revoke execution from PUBLIC/anon; only authenticated callers can invoke them. Direct authenticated INSERT/UPDATE on finished-stock adjustments and INSERT on business stores are revoked. Security Advisor may flag these authenticated SECURITY DEFINER endpoints and the RLS-enabled, no-policy draft/private tables; review their explicit access model rather than weakening or blindly removing protections. Leaked-password protection is currently unavailable on this project's plan.

**Deployment warning:** static validation and desktop/mobile Playwright browser smoke tests pass. The live database now contains one active customer (C001), one delivery, one monthly bill, two in-app notifications, and one active push subscription; no customer payment is recorded yet. Simulated authenticated-role RLS checks confirm the customer can see only their own records and no admin financial, worker, or audit data. Push Edge Function requests have returned HTTP 200, but a visible notification on the customer's physical phone has not been independently confirmed. SMS/WhatsApp is not configured, and real payment, full browser transaction, and month-end customer notification workflows still require controlled verification. Do not interpret smoke tests as proof that every live workflow is error-free.

**Database warning:** موجودہ Supabase پر پہلے سے موجود V2/master schema اور incremental migrations کو دوبارہ نہ چلائیں۔ `MUGHALS_SECURITY_PERFORMANCE_REPAIR_20261109.sql`، `MUGHALS_RLS_POLICY_CONSOLIDATION_20261109.sql` اور `MUGHALS_PRODUCT_PRICE_SETTINGS_GUARD_20261109.sql`، `MUGHALS_19L_DELIVERY_GUARD_20261109.sql`، `MUGHALS_BILLING_GUARD_20261109.sql` اور `MUGHALS_OWNER_WORKER_GUARD_20261109.sql` میں 2026-11-09 کو live database پر لاگو کی گئی اضافی repairs کا ریکارڈ ہے؛ انہیں اسی live project پر دوبارہ چلانے کی ضرورت نہیں۔ بنیادی V2/master schema اس repository میں شامل نہیں۔
