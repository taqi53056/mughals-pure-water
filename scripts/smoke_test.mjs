import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".css": "text/css; charset=utf-8"
};

const appSource = await readFile(resolve(ROOT, "index.html"), "utf8");
const liveConnectStart = appSource.indexOf("const session=await ai.live.connect(");
const liveConnectEnd = appSource.indexOf("callbacks:", liveConnectStart);
const liveConnectConfig = liveConnectStart >= 0 && liveConnectEnd > liveConnectStart
  ? appSource.slice(liveConnectStart, liveConnectEnd)
  : "";
if (!liveConnectConfig || liveConnectConfig.includes("systemInstruction") ||
    !liveConnectConfig.includes('responseModalities:["AUDIO"]') ||
    !liveConnectConfig.includes("inputAudioTranscription") ||
    !liveConnectConfig.includes("outputAudioTranscription")) {
  throw new Error("Gemini Live client configuration must use the server-locked system instruction and retain required audio/transcription settings");
}

if (!appSource.includes('<html lang="ur" dir="rtl">') ||
    !appSource.includes('mpw-complete-urdu-rtl') ||
    !appSource.includes('function translate(value)') ||
    !appSource.includes('window.__mpwTranslateUrduText=translate;') ||
    appSource.includes('document.documentElement.dir="ltr"')) {
  throw new Error("Urdu-first RTL interface is missing or incomplete");
}
const archiveAuditMigrationSource = await readFile(resolve(ROOT, "supabase/migrations/20261129100000_audit_customer_archive_job_updates.sql"), "utf8");
const storeLinkMigrationSource = await readFile(resolve(ROOT, "supabase/migrations/20261211132608_add_store_linked_sales_and_returns.sql"), "utf8");
const sixLitrePriceFlexMigrationSource = await readFile(resolve(ROOT, "supabase/migrations/20261212100000_allow_admin_entered_6l_sale_prices.sql"), "utf8");
const sixLitrePriceFlexMigrationLower = sixLitrePriceFlexMigrationSource.toLowerCase();
for (const required of ["create or replace function private.enforce_product_sale_minimum_price()", "create or replace function public.enforce_product_sale_price_floor()", "create or replace function private.record_product_sale_for_store(", "new.unit_price<=0", "new.unit_price<280", "security definer"]) {
  if (!sixLitrePriceFlexMigrationLower.includes(required)) throw new Error("6L flexible-price migration is incomplete: " + required);
}
if (sixLitrePriceFlexMigrationLower.includes("new.unit_price<55") ||
    sixLitrePriceFlexMigrationLower.includes("current_setting('mpw.special_6l_price_reason'")) {
  throw new Error("6L flexible-price migration still contains a Rs.55 floor or reason gate");
}
const tankApprovalMigrationSource = await readFile(resolve(ROOT, "supabase/migrations/20261211132632_add_approved_tank_measurement_workflow.sql"), "utf8");
const counterPaymentSplitMigrationSource = await readFile(resolve(ROOT, "supabase/migrations/20261211132643_add_counter_payment_channel_splits.sql"), "utf8");
const dailyCashCloseMigrationSource = await readFile(resolve(ROOT, "supabase/migrations/20261211132655_add_daily_cash_closing_workflow.sql"), "utf8");
for (const required of [
  "alter table public.product_sales",
  "add column if not exists store_id bigint",
  "add column if not exists original_sale_id bigint",
  "private.enforce_product_sale_minimum_price()",
  "mpw.special_6l_price_reason",
  "new.notes:=v_reason",
  "p_price_reason text",
  "private.record_product_sale_for_store",
  "private.record_product_return_for_store",
  "defective_status text not null default 'pending_inspection'",
  "private.update_product_return_disposition",
  "returned_to_supplier",
  "disposed",
  "grant execute on function public.update_product_return_disposition",
  "private.link_product_sale_store",
  "private.link_product_return_store",
  "auth.uid() is null or not public.is_admin()",
  "grant execute on function public.record_product_sale_for_store",
  "grant execute on function public.record_product_return_for_store"
]) {
  if (!storeLinkMigrationSource.toLowerCase().includes(required.toLowerCase())) {
    throw new Error("Store-linked sale/return migration is incomplete: " + required);
  }
}
for (const required of [
  "create table public.water_tank_measurement_requests",
  "alter table public.water_tank_measurement_requests enable row level security",
  "drop policy if exists \"Admins insert water tank measurements\"",
  "revoke insert on public.water_tank_measurements from public, anon, authenticated",
  "revoke all on sequence public.water_tank_measurement_requests_id_seq from public, anon, authenticated",
  "public.submit_water_tank_measurement_request",
  "public.approve_water_tank_measurement_request",
  "public.reject_water_tank_measurement_request",
  "auth.uid() is null or not public.is_admin()",
  "m.measured_at >= v_request.measured_at",
  "grant execute on function public.approve_water_tank_measurement_request"
]) {
  if (!tankApprovalMigrationSource.toLowerCase().includes(required.toLowerCase())) {
    throw new Error("Tank measurement approval migration is incomplete: " + required);
  }
}
for (const required of [
  "async function saveWaterTankMeasurement()",
  'db.rpc("submit_water_tank_measurement_request"',
  'db.rpc("approve_water_tank_measurement_request"',
  'db.rpc("reject_water_tank_measurement_request"',
  "water_tank_measurement_requests",
  "منظوری تک موجودہ لیجر یا ٹنکی کا بیلنس تبدیل نہیں ہوگا",
  "صرف منظور شدہ پیمائش موجودہ ٹنکی بیلنس کی بنیاد بنتی ہے"
]) {
  if (!appSource.includes(required)) throw new Error("Tank measurement approval UI is incomplete: " + required);
}
if (appSource.includes('db.from("water_tank_measurements").insert(')) {
  throw new Error("Physical tank measurements must not bypass the admin approval RPC");
}
for (const required of [
  "cash_received_amount numeric(14,2)",
  "bank_received_amount numeric(14,2)",
  "jazzcash_received_amount numeric(14,2)",
  "easypaisa_received_amount numeric(14,2)",
  "other_received_amount numeric(14,2)",
  "counter_water_sales_payment_split_check",
  "num_nonnulls(",
  ") not valid"
]) {
  if (!counterPaymentSplitMigrationSource.toLowerCase().includes(required.toLowerCase())) {
    throw new Error("Counter payment split migration is incomplete: " + required);
  }
}
for (const required of [
  'id="counterCashReceived"',
  'id="counterBankReceived"',
  'id="counterJazzcashReceived"',
  'id="counterEasypaisaReceived"',
  'id="counterOtherReceived"',
  "function updateCounterPaymentPreview()",
  "پانچوں رقوم کا مجموعہ اوپر درج مجموعی وصولی کے برابر ہونا لازمی ہے",
  "splitTotal-gross",
  "cash_received_amount:split[0]",
  "payment_method=used.length===1?used[0]:" 
]) {
  if (!appSource.includes(required)) throw new Error("Counter payment channel split UI is incomplete: " + required);
}
for (const required of [
  "create table public.daily_cash_closings",
  "alter table public.daily_cash_closings enable row level security",
  "private.get_daily_cash_movement",
  "public.submit_daily_cash_close",
  "public.approve_daily_cash_close",
  "unallocated_transaction_count",
  "source_snapshot",
  "status='approved'",
  "auth.uid() is null or not public.is_admin()",
  "grant execute on function public.approve_daily_cash_close"
]) {
  if (!dailyCashCloseMigrationSource.toLowerCase().includes(required.toLowerCase())) {
    throw new Error("Daily cash closing migration is incomplete: " + required);
  }
}
for (const required of [
  "const DAILY_CASH_CHANNELS=",
  "async function dailyCashCloseModule()",
  "async function submitDailyCashClose()",
  "async function approveDailyCashClose(id)",
  "function dailyCashSourceLabel(source)",
  "اصل مالی اندراجات کی تفصیل",
  'db.rpc("submit_daily_cash_close"',
  'db.rpc("approve_daily_cash_close"',
  'if(name==="dailyCashClose")return dailyCashCloseModule()',
  'onclick="openModule(\'dailyCashClose\')"',
  "پہلی کلوزنگ کے افتتاحی بیلنس",
  "پچھلی منظور شدہ کلوزنگ"
]) {
  if (!appSource.includes(required)) throw new Error("Daily cash closing UI is incomplete: " + required);
}
if (appSource.includes('db.from("daily_cash_closings").insert(') ||
    appSource.includes('db.from("daily_cash_closings").update(')) {
  throw new Error("Daily cash closings must be written only through protected RPCs");
}
for (const required of [
  "async function storesModule()",
  "async function storeCreditModule()",
  "async function saveStoreCreditPayment()",
  'if(name==="stores")return storesModule()',
  'id="saleStoreField"',
  'id="saleStoreName"',
  'record_product_sale_with_new_store',
  'record_product_sale_for_store',
  'id="returnOriginalSale"',
  'record_product_return_for_store',
  'updateProductReturnDisposition',
  'update_product_return_disposition',
  'id="returnDisposition_',
  'زیرِ جانچ / الگ رکھا',
  'link_product_return_store',
  'storeCreditPaymentHistory'
]) {
  if (!appSource.includes(required)) throw new Error("Inline shop account workflow is incomplete: " + required);
}
for (const obsolete of ['id="saleStore"', 'id="returnStore"', 'async function saveBusinessStore()', 'async function loadBusinessStores()', 'async function linkExistingSaleToStore(']) {
  if (appSource.includes(obsolete)) throw new Error("Separate shop directory or manual linking remains: " + obsolete);
}
for (const required of [
  "CREATE OR REPLACE FUNCTION private.log_customer_archive_job_changes()",
  "SECURITY DEFINER",
  "INSERT INTO public.audit_log",
  "CREATE TRIGGER customer_archive_jobs_audit_update",
  "EXECUTE FUNCTION private.log_customer_archive_job_changes()",
  "REVOKE ALL ON FUNCTION private.log_customer_archive_job_changes()"
]) {
  if (!archiveAuditMigrationSource.includes(required)) {
    throw new Error("Customer archive job updates must be audited by a protected database trigger: " + required);
  }
}
if (appSource.includes("updateUnassigned19lLabor") ||
    appSource.includes("مالک کی بچائی گئی مزدوری") ||
    !appSource.includes('id="u19SaveButton" onclick="saveUnassigned19lDelivery()">سپلائی محفوظ کریں</button>')) {
  throw new Error("One-time supply entry still exposes obsolete labor UI or stale callbacks");
}
if (appSource.includes("مقررہ قیمت خود آئے گی") || !appSource.includes("ہر سیل کی اصل فی یونٹ قیمت درج کریں")) {
  throw new Error("Sales module help must describe actual admin-entered per-sale pricing");
}
if (appSource.includes('id="finOwner"') || appSource.includes("toggleOwnerWithdrawalField") ||
    !appSource.includes("async function ownerWithdrawalsModule()") ||
    !appSource.includes('if(name==="ownerWithdrawals")return ownerWithdrawalsModule()')) {
  throw new Error("Owner withdrawals must have one dedicated entry module; duplicate finance-form controls must be removed");
}
if (!appSource.includes("<h3>سرمایہ اور اسٹاک نقصان</h3>") ||
    appSource.includes("<h3>سرمایہ، قرض اور دیگر مالی اندراجات</h3>") ||
    appSource.includes("<h3>سرمایہ، قرض یا مالک کی رقم</h3>")) {
  throw new Error("Finance form must be limited to business capital and inventory loss; owner withdrawals remain separate");
}
if (appSource.includes("product_cost_rates") || appSource.includes("saveProductCostRate") || appSource.includes("loadCostRateHistory")) {
  throw new Error("Unused product-cost override/history code must not duplicate purchase-derived product costing");
}
const legacyPriceRepair = await readFile(resolve(ROOT, "MUGHALS_CARTON_PRICE_FLOOR_REPAIR.sql"), "utf8");
if (!legacyPriceRepair.includes("READ-ONLY PRICE RULE VERIFICATION") ||
    /unit_price\s*>=\s*55|sale_rate\s*>=\s*55|THEN 55::numeric/i.test(legacyPriceRepair)) {
  throw new Error("Legacy price repair script must not reintroduce the obsolete 6L Rs.55 floor");
}
const sixLiterSettingsFloorRepair = await readFile(resolve(ROOT, "supabase/migrations/20261126162500_remove_obsolete_six_litre_settings_price_floor.sql"), "utf8");
const sixLiterSaleFloorRepair = await readFile(resolve(ROOT, "supabase/migrations/20261126163000_remove_obsolete_six_litre_sale_price_floor.sql"), "utf8");
if (!sixLiterSettingsFloorRepair.includes("new.default_rate<0") ||
    sixLiterSettingsFloorRepair.includes("new.default_rate<55") ||
    !sixLiterSaleFloorRepair.includes("new.unit_price<=0") ||
    sixLiterSaleFloorRepair.includes("new.unit_price<55")) {
  throw new Error("Database migrations must preserve admin-selected positive 6L pricing without a Rs.55 floor");
}
if (!appSource.includes("totalPayable=bill?") ||
    !appSource.includes("money(totalPayable)") || !appSource.includes("money(due)") ||
    !appSource.includes("monthlyUnregisteredSelectedMonth") || !appSource.includes("اس ماہ وصولی") ||
    !appSource.includes('id="umCustomerSelect"') || !appSource.includes('id="umCollectionAmount"') || appSource.includes('id="umCollectionBottles"')) {
  throw new Error("Monthly unregistered customer-first statement and total-amount receipt controls are incomplete");
}

const unifiedHistoryStart = appSource.indexOf("async function loadUnassigned19lHistory(){");
const unifiedHistoryEnd = appSource.indexOf("\nasync function loadUnassigned19lCollectionOptions", unifiedHistoryStart);
const unifiedHistorySource = unifiedHistoryStart >= 0 && unifiedHistoryEnd > unifiedHistoryStart
  ? appSource.slice(unifiedHistoryStart, unifiedHistoryEnd) : "";
if (!unifiedHistorySource.includes('.eq("customer_classification","one_time")') ||
    unifiedHistorySource.includes('customer_classification==="monthly"') ||
    !unifiedHistorySource.includes("عارضی ادھار — زیرِ وصولی") ||
    !unifiedHistorySource.includes("مکمل وصول شدہ ہسٹری") ||
    appSource.includes("async function loadUnifiedNonRegisteredHistory()")) {
  throw new Error("Consolidated one-time receivables history must separate pending and settled records and exclude monthly deliveries");
}
const pendingReviewStart = appSource.indexOf("async function loadPendingMonthlyDeliveryLinks()");
const pendingReviewEnd = appSource.indexOf("\n}\nasync function splitPendingMonthlyDelivery", pendingReviewStart);
const pendingReviewSource = pendingReviewStart >= 0 && pendingReviewEnd > pendingReviewStart
  ? appSource.slice(pendingReviewStart, pendingReviewEnd) : "";
if (!pendingReviewSource.includes('unassigned_19l_delivery_collections') ||
    !pendingReviewSource.includes("pendingCollectionTotals") ||
    !pendingReviewSource.includes("splitControls=splitEligible?(received>0?") ||
    !pendingReviewSource.includes("مکمل منتقلی کریں، پرانی وصولی برقرار رہے گی۔")) {
  throw new Error("Pending monthly deliveries with prior receipts must not expose the unsafe partial-split action");
}
const adminHomeStart = appSource.indexOf('<div id="homeTiles"');
const adminHomeEnd = appSource.indexOf('<div id="dashboard"', adminHomeStart);
if (adminHomeStart < 0 || adminHomeEnd < 0) {
  throw new Error("Admin home navigation or executive dashboard is missing");
}
for (const forbidden of [
  '<option value="loan_received">',
  '<option value="loan_repaid">',
  '<option value="loan_given">',
  '<option value="loan_collected">',
  '<option value="fixed_asset_purchase">',
  '<option value="depreciation_expense">',
  '<option value="interest_expense">',
  '<option value="بجلی کا بل">',
  '<option value="پانی کا بل">',
  '<option value="مزدوری">'
]) {
  if (appSource.includes(forbidden)) {
    throw new Error("An unused or disallowed business entry path is still exposed: " + forbidden);
  }
}
if (!appSource.includes('ALLOWED_FINANCE_ENTRY_TYPES=new Set(["capital_in","inventory_loss"])') ||
    !["مزدوری","اجرت","labor","labour","electricity","water","tanker","raw material","loan","interest","machine purchase"].every(term => appSource.includes('"'+term+'"'))) {
  throw new Error("Finance and expense safeguards do not match the approved business rules");
}
if (!appSource.includes('id="saleInitialPaid"') ||
    appSource.includes('id="saleStoreNames"') ||
    !appSource.includes('record_product_sale_with_new_store') ||
    !appSource.includes('async function storeCreditModule()') ||
    !appSource.includes('async function saveStoreCreditPayment()') ||
    !appSource.includes('id="saleCustomerMode"') ||
    !appSource.includes('id="saleStoreName"')) {
  throw new Error("Simplified shop-linked credit and partial payment workflow is incomplete");
}
const adminHome = appSource.slice(adminHomeStart, adminHomeEnd);
const adminQuickSearchChecks = [
  'id="adminQuickSearch"',
  'id="adminQuickResults"',
  "function searchAdminModules(query)",
  "function chooseAdminSearchResult(module)",
  "function handleAdminSearchKey(event)",
  "ADMIN_SEARCH_ALIASES"
];
for (const required of adminQuickSearchChecks) {
  if (!appSource.includes(required)) throw new Error("Admin quick search is missing: " + required);
}
const adminTiles = adminHome.match(/class="tile /g) || [];
if (adminTiles.length !== 23) {
  throw new Error("Admin Modules must expose 23 operational modules; Settings is a dedicated bottom-navigation destination and AI launches separately. Found " + adminTiles.length);
}
const tileElements = [...adminHome.matchAll(/<div class="tile [^"]*"[^>]*>/g)].map(match => match[0]);
if (tileElements.length !== 23 || tileElements.some(tile => !tile.includes('role="button"') || !tile.includes("onkeydown="))) {
  throw new Error("Every admin module tile must support keyboard activation");
}
const tileTargets = tileElements.map(tile => (tile.match(/onclick="openModule\('([^']+)'\)"/) || [])[1]);
if (tileTargets.length !== 23 || new Set(tileTargets).size !== 23) {
  throw new Error("Admin Modules contains duplicate or missing module destinations: " + tileTargets.join(","));
}
for (const required of [
  "async function businessCopilotModule()",
  "async function askBusinessCopilot(",
  'db.rpc("is_assistant_admin")',
  'db.functions.invoke("business-copilot-read"',
  '<details class="labor-entry" open>',
  '<details class="labor-entry">',
  'if(!user||myCustomer||$("app")?.dataset.portal!=="admin"||!answer)return;',
  "function refreshTodaySummaryIfDateChanged()",
  "window.__mpwTodaySummaryLoadedDate!==currentDate",
  'window.setInterval(refreshTodaySummaryIfDateChanged,60000)',
  'document.addEventListener("visibilitychange",refreshTodaySummaryIfDateChanged)',
  'window.addEventListener("focus",refreshTodaySummaryIfDateChanged)',
  "Today activity summary failed"
]) {
  if (!appSource.includes(required)) throw new Error("Today's activity midnight refresh/error handling is missing: " + required);
}

const supabaseCdnVersions = appSource.match(/@supabase\/supabase-js@(\d+\.\d+\.\d+)/g) || [];
if (supabaseCdnVersions.length < 2 || supabaseCdnVersions.some(value => !value.endsWith("@2.119.2"))) {
  throw new Error("Supabase JS CDN primary and fallback must use the same exact tested version 2.119.2");
}

const loadAppStart = appSource.indexOf("async function loadApp()");
const loadAppEnd = appSource.indexOf("// محفوظ Supabase سیشن", loadAppStart);
const loadAppSource = loadAppStart >= 0 && loadAppEnd > loadAppStart
  ? appSource.slice(loadAppStart, loadAppEnd) : "";
if (!loadAppSource.includes("loadTodaySummary()") || !loadAppSource.includes("loadExecutiveDashboard()")) {
  throw new Error("Admin login must load today's activity and the executive dashboard");
}
const tileCategories = [...adminHome.matchAll(/<div class="tile [^"]*"[^>]*data-category="([^"]+)"/g)].map(match => match[1]);
const categoryCounts = tileCategories.reduce((counts, category) => {
  counts[category] = (counts[category] || 0) + 1;
  return counts;
}, {});
if (categoryCounts.operations !== 6 || categoryCounts.inventory !== 5 ||
    categoryCounts.finance !== 5 || categoryCounts.management !== 7) {
  throw new Error("Admin modules must be grouped into 6 daily, 5 stock, 5 finance and 7 management actions; Settings and AI are separate app destinations");
}
const expectedModulesByCategory = {
  operations: ["delivery", "monthlyAccounts", "sales", "labor", "counterWater", "unassigned19l"],
  inventory: ["raw", "finished", "tanker", "returns", "lowStock"],
  finance: ["finance", "expenses", "income", "ownerWithdrawals", "dailyCashClose"],
  management: ["customers", "stores", "billing", "workers", "complaints", "audit", "monthClose"]
};
const tileElementsForMapping = [...adminHome.matchAll(/<div class="tile [^"]*"[^>]*>/g)].map(([tile]) => tile);
const tileModulePairs = tileElementsForMapping.map(tile => {
  const marker = 'onclick="openModule(';
  const markerStart = tile.indexOf(marker);
  const moduleEnd = tile.indexOf(')"', markerStart);
  const categoryMarker = 'data-category="';
  const categoryStart = tile.indexOf(categoryMarker);
  const categoryEnd = tile.indexOf('"', categoryStart + categoryMarker.length);
  const module = markerStart >= 0 && moduleEnd > markerStart
    ? tile.slice(markerStart + marker.length, moduleEnd).replaceAll("'", "") : "";
  const category = categoryStart >= 0 && categoryEnd > categoryStart
    ? tile.slice(categoryStart + categoryMarker.length, categoryEnd) : "";
  return [module, category];
}).filter(([module, category]) => module && category);
const actualModulesByCategory = Object.fromEntries(Object.keys(expectedModulesByCategory).map(category => [
  category, tileModulePairs.filter(([module, tileCategory]) => tileCategory === category).map(([module]) => module).sort()
]));
for (const [category, expected] of Object.entries(expectedModulesByCategory)) {
  const actual = actualModulesByCategory[category] || [];
  if (JSON.stringify(actual) !== JSON.stringify([...expected].sort())) {
    throw new Error("Admin " + category + " navigation is missing or misclassifying a module: " + actual.join(", "));
  }
}
const filterNavStart = adminHome.indexOf('<nav class="admin-module-filter"');
const filterNavEnd = adminHome.indexOf("</nav>", filterNavStart);
const filterNav = filterNavStart >= 0 && filterNavEnd > filterNavStart ? adminHome.slice(filterNavStart, filterNavEnd + 6) : "";
const filterValues = [...filterNav.matchAll(/data-filter="([^"]+)"/g)].map(([, value]) => value);
if (JSON.stringify(filterValues) !== JSON.stringify(["operations", "inventory", "finance", "management", "all"])) {
  throw new Error("Admin navigation must provide daily, stock, finance, management and all filters in order");
}
const openModuleStart = appSource.indexOf("function openModule(name)");
const openModuleEnd = appSource.indexOf("/* گاہک */", openModuleStart);
const openModuleSource = openModuleStart >= 0 && openModuleEnd > openModuleStart
  ? appSource.slice(openModuleStart, openModuleEnd) : "";
for (const modules of Object.values(expectedModulesByCategory)) {
  for (const module of modules) {
    if (!openModuleSource.includes('name==="' + module + '"')) {
      throw new Error("Admin tile has no matching module handler: " + module);
    }
  }
}
const monthlyUnregisteredTile = adminHome.match(/<div class="tile [^"]*"[^>]*aria-label="ماہانہ غیر رجسٹرڈ کھاتے"[^>]*data-category="([^"]+)"/);
if (!monthlyUnregisteredTile || monthlyUnregisteredTile[1] !== "operations") {
  throw new Error("Unregistered monthly accounts must appear in daily operations");
}
const reportShortcuts = adminHome.match(/onclick="openModule\('(finance|reports)'\)"/g) || [];
if (reportShortcuts.length !== 1) {
  throw new Error("Profit/loss and detailed reports must not appear as duplicate shortcuts");
}
const todayActivityPosition = appSource.indexOf('<section class="executive-today">');
const monthlyReportPosition = appSource.indexOf('<div id="execDashboard">');
if (todayActivityPosition < 0 || monthlyReportPosition < 0 || todayActivityPosition > monthlyReportPosition) {
  throw new Error("Today's activity must appear before the longer monthly dashboard report");
}
for (const required of [
  "async function readTodayRows(",
  'readTodayRows("production","product_type,quantity,labor_amount","production_date",date)',
  'readTodayRows("raw_material_purchases","material_type,quantity,unit,total_amount,record_type","purchase_date",date)',
  'readTodayRows("customer_payments","amount,payment_type,payment_method","payment_date",date)',
  'readTodayRows("worker_ledger","entry_type,amount,work_category","entry_date",date)',
  'readTodayRows("business_finance_ledger","entry_type,amount,counterparty,payment_method","entry_date",date)',
  'readTodayRows("finished_stock_adjustments","product_type,quantity,adjustment_type,loss_amount","adjustment_date",date)',
  'readTodayRows("business_income","amount,category","income_date",date)',
  'readTodayRows("unassigned_19l_delivery_collections","amount,payment_method","received_date",date)',
  'const income=incomeR.error?null:incomeR.rows.filter(row=>row.category!=="غیر منسلک 19L سپلائی کی وصولی")',
  'const collectionTotal=sum(collectionR,"amount")',
  'const rawPurchaseRows=rawPurchaseR.error?null:rawPurchaseR.rows.filter(r=>r.record_type==="purchase")',
  'const finishedSummary=finishedR.error?null:finishedR.rows.reduce(',
  'if(r.payment_type==="refund")o.refunds+=amount;else o.received+=amount',
  'const receiptsDisplay=customerPaymentTotals===null',
  'const productionDisplay=productionTotals===null',
  'const finishedDisplay=finishedSummary===null',
  'select(columns).eq(dateColumn,date)',
  'readTodayRows("customer_19l_deliveries","successful_bottles,bottle_difference,delivery_labor"',
  'readTodayRows("water_tanker_purchases","tanker_count,total_amount"',
  "segments.net_profit===null||segments.net_profit===undefined?null",
  "const hasPnlActivity=dailyReport.has_pnl_activity===true",
  'const netQualifier=hasPnlActivity?(dailyReport.net_profit_is_estimated?',
  "netQualifier?' — '+netQualifier:''",
  "آج منافع و نقصان کی سرگرمی درج نہیں ہوئی",
  "مخصوص سپلائی ماڈیول میں اسی سپلائی کے ریکارڈ کے تحت وصولی درج کریں",
  "اسے آمدن میں الگ سے دوبارہ درج نہ کریں",
  'finished=segments.finished_goods||{}',
  'const net=Number(segments.net_profit||0)',
  'const previousNet=Number(previous.segments?.net_profit||0)',
  'Number(previous.segments?.finished_goods?.revenue||0)',
  'money(report.segments?.net_profit||0)',
]) {
  if (!appSource.includes(required)) {
    throw new Error("Today activity reliability improvement is missing: " + required);
  }
}
if (appSource.includes("#adminPanel #homeTiles .tile:nth-child(1):before")) {
  throw new Error("Admin tile icons must account for the category navigation element");
}
for (const required of [
  "function paymentMethodLabel(method)",
  "paymentMethodLabel(paymentMethod)",
  'id="paymentMethod"',
  'payment_method:paymentMethod',
  'id="wlMethod"',
  "toggleWorkerPaymentMethod()",
  'payment_method:$("mMethod").value',
  "linkedIncomeIds",
  "سپلائی ماڈیول سے منسلک — صرف دیکھیں",
  'allowedIncomeCategories=["دیگر غیر فروخت آمدن"]'
]) {
  if (!appSource.includes(required)) {
    throw new Error("Payment method / linked income safeguards are missing: " + required);
  }
}
if (appSource.includes('<option value="غیر منسلک 19L سپلائی کی وصولی">')) {
  throw new Error("Linked 19L collection must not be manually entered as generic income");
}
const paymentMethodMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261114012739_track_payment_methods_and_protect_linked_unassigned_income.sql"),
  "utf8"
);
for (const required of [
  "customer_payments",
  "business_income",
  "worker_ledger",
  "private.record_unassigned_19l_collection",
  "payment_method,details,request_id",
  "mpw_guard_linked_unassigned_income_update",
  "BEFORE UPDATE ON public.business_income"
]) {
  if (!paymentMethodMigration.includes(required)) {
    throw new Error("Payment method migration is incomplete: " + required);
  }
}
const legacyLaborMethodMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261114013049_carry_payment_method_into_legacy_labor_worker_ledger.sql"),
  "utf8"
);
if (!legacyLaborMethodMigration.includes("NEW.payment_method") ||
    !legacyLaborMethodMigration.includes("payment_method,source_table,source_id,entered_by")) {
  throw new Error("Legacy labor payout trigger must preserve payment method");
}
const workerMethodCheckMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261114013156_require_payment_method_for_worker_payouts.sql"),
  "utf8"
);
if (!workerMethodCheckMigration.includes("payment_method IS NOT NULL")) {
  throw new Error("Worker payouts must require an explicit payment method");
}
const linkedIncomeGuardMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261114013821_require_link_for_unassigned_collection_income.sql"),
  "utf8"
);
if (!linkedIncomeGuardMigration.includes("CREATE CONSTRAINT TRIGGER business_income_unassigned_collection_link_guard") ||
    !linkedIncomeGuardMigration.includes("DEFERRABLE INITIALLY DEFERRED")) {
  throw new Error("Unassigned 19L income must be linked to a collection record in the same transaction");
}
for (const required of [
  'const due=Number(r.bottles_delivered||0)*100+Number(r.damaged_caps||0)*10;',
  'remaining:Number(d.bottles_delivered)*100+Number(d.damaged_caps||0)*10',
  '$("dOwn").value=String(data.customer_owned_bottles||0);'
]) {
  if (!appSource.includes(required)) {
    throw new Error("19L filled-bottle billing / ownership UI is missing: " + required);
  }
}
if (appSource.includes('Number(r.empty_bottles_returned||0)*100') ||
    appSource.includes('Number(d.empty_bottles_returned)*100')) {
  throw new Error("19L customer charges must not depend on returned empty bottles");
}
const filledBottleBillingMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113100952_bill_and_pay_unassigned_19l_by_filled_bottles.sql"),
  "utf8"
);
for (const required of [
  "sum(bottles_delivered),0),coalesce(sum(bottles_delivered),0)",
  "v_delivery.bottles_delivered::numeric*100",
  "new.bottles_delivered,0)::numeric*20",
  "unassigned_19l_delivery_collections"
]) {
  if (!filledBottleBillingMigration.includes(required)) {
    throw new Error("Filled-bottle billing migration is missing: " + required);
  }
}
const stickerKilogramMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261223042006_align_shared_sticker_yield_23_per_gram.sql"),
  "utf8"
);
for (const required of [
  "23000::numeric",
  "quantity*23000",
  "mpw_guard_production_packaging_stock",
  "mpw_guard_raw_material_opening_stock",
  "record_production_with_workers",
  "build_business_monthly_report_legacy"
]) {
  if (!stickerKilogramMigration.includes(required)) {
    throw new Error("Kilogram sticker stock/cost migration is incomplete: " + required);
  }
}
for (const required of [
  'sticker_500ml:"kg"',
  'sticker_1_5l_6l:"kg"',
  "rawMaterialYieldPerKg=Object.freeze({sticker_500ml:1900,sticker_1_5l_6l:23000})",
  "Number(x.quantity||0)*(rawMaterialYieldPerKg[key]||1)",
  "kg*rawMaterialYieldPerKg[type]",
  "مشترکہ 1.5L/6L کے 23,000 اسٹیکر فی کلو",
  "approximately 690 stickers per 30g",
  "فی کلو قیمت"
]) {
  if (!appSource.includes(required)) {
    throw new Error("Kilogram sticker purchase UI or yield calculation is missing: " + required);
  }
}
if (appSource.includes("1,100 per kg for shared 1.5L/6L stickers") || appSource.includes("مشترکہ 1.5L/6L کے 1,100 اسٹیکر فی کلو") || appSource.includes("30 گرام میں 33 اسٹیکر")) {
  throw new Error("Obsolete shared sticker yield guidance remains in the app.");
}
for (const required of [
  'db.from("product_returns").select("product_type,return_date,quantity,replacement_quantity,reason,defective_status")',
  'const replacementFactor={"500ml":24,"1.5L":12,"6L":1}',
  "متبادل بوتلوں کی ہسٹری",
  "اسٹاک درستگی"
]) {
  if (!appSource.includes(required)) throw new Error("Finished stock replacement/adjustment breakdown is missing: " + required);
}
for (const required of [
  "پروڈکشن میں خام مال کا تاریخ وار استعمال",
  "19L خراب ڈھکن کا تاریخ وار استعمال",
  'const valuationKeys=[...balanceKeys,"cap_19l"];',
  'k.startsWith("cap_")?"عدد":"بوتل"',
  "const counted=(key,row,amount)=>!rawOpeningDate(key)||row.production_date>=rawOpeningDate(key)?amount:0",
  ".mpw-stock-breakdown{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}"
]) {
  if (!appSource.includes(required)) throw new Error("Raw stock usage history or mobile stock readability regression: " + required);
}
const stickerUnitConstraintMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113114333_allow_kg_units_for_sticker_purchases.sql"),
  "utf8"
);
for (const required of [
  "sticker_500ml",
  "sticker_1_5l_6l",
  "unit='kg'",
  "quantity=round(quantity,3)",
  "raw_material_purchases_quantity_precision_check"
]) {
  if (!stickerUnitConstraintMigration.includes(required)) {
    throw new Error("Sticker kilogram database constraints are missing: " + required);
  }
}
const supplierReturnMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113121000_fix_supplier_replacement_return_stock_and_idempotency.sql"),
  "utf8"
);
for (const required of [
  "mpw-product-return-",
  "p_request_id IS NULL",
  "replacement_quantity",
  "ON CONFLICT(request_id) DO NOTHING",
  "SECURITY DEFINER",
  "SET search_path TO ''"
]) {
  if (!supplierReturnMigration.includes(required)) {
    throw new Error("Supplier replacement return guard is incomplete: " + required);
  }
}
if (supplierReturnMigration.includes("get_finished_stock_balance")) {
  throw new Error("Supplier replacement returns must not consume finished stock.");
}
for (const required of [
  "سپلائر کو واپس",
  "خراب بوتلیں قابلِ فروخت اسٹاک میں واپس شامل نہیں ہوں گی",
  "سپلائر سے مال کی تبدیلی اس فارم میں درج نہ کریں"
]) {
  if (!appSource.includes(required)) {
    throw new Error("Supplier replacement return guidance is missing: " + required);
  }
}
const approvedStoreCreditMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113130000_add_approved_store_credit_sales_and_receipts.sql"),
  "utf8"
);
for (const required of [
  "business_stores",
  "credit_approved",
  "product_sales_credit_store_required_check",
  "private.record_product_sale_with_store_credit",
  "private.record_store_credit_payment",
  "store_credit_sale_balances",
  "business_store_credit_balances",
  "store_credit_receivables",
  "payment_method<>'credit'",
  "store_credit_payments"
]) {
  if (!approvedStoreCreditMigration.includes(required)) {
    throw new Error("Approved-store credit accounting migration is incomplete: " + required);
  }
}
if (!appSource.includes('id="saleInitialPaid"') ||
    appSource.includes('id="saleStoreNames"') ||
    !appSource.includes("async function storeCreditModule()") ||
    !appSource.includes("async function saveStoreCreditPayment()") ||
    !appSource.includes("record_product_sale_with_new_store") ||
    !appSource.includes("record_store_credit_payment") ||
    !appSource.includes('id="saleCustomerMode"') ||
    !appSource.includes('id="saleStoreName"') ||
    !appSource.includes("function saleCustomerModeChanged()") ||
    !appSource.includes('id="saleStoreField"') ||
    !appSource.includes('r.payment_method==="credit"') ||
    appSource.includes('id="storeCreditLimit"') ||
    appSource.includes('id="storeCreditDays"') ||
    appSource.includes('id="saleCreditStore"')) {
  throw new Error("Simplified shop-linked sales and partial payment ledger are incomplete");
}
const storeCreditIndexMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113132500_index_store_credit_foreign_keys_and_optimize_rls.sql"),
  "utf8"
);
for (const required of [
  "business_stores_created_by_idx",
  "store_credit_payments_entered_by_idx",
  "(SELECT auth.uid())"
]) {
  if (!storeCreditIndexMigration.includes(required)) {
    throw new Error("Store credit RLS/index optimization is incomplete: " + required);
  }
}
if (!appSource.includes("store_credit_payments") ||
    !appSource.includes('id="storeCreditPaymentHistory"') ||
    !appSource.includes("ادھار رسیدوں") && !appSource.includes("بقایا رسیدیں")) {
  throw new Error("Store credit invoice and payment history screens are incomplete");
}
const companyBottleDepositMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113140000_add_company_bottle_deposit_and_refund_ledger.sql"),
  "utf8"
);
for (const required of [
  "customer_bottle_deposit_ledger",
  "unit_amount=1600",
  "bottle_return_confirmed",
  "private.record_customer_bottle_deposit",
  "customer_bottle_deposit_balances",
  "customer_bottle_deposit_held",
  "v_company_bottles_outstanding",
  "کمپنی کی تمام خالی بوتلیں واپس لیے بغیر کسٹمر آرکائیو نہیں ہو سکتا",
  "DELETE FROM public.customer_bottle_deposit_ledger"
]) {
  if (!companyBottleDepositMigration.includes(required)) {
    throw new Error("Company bottle deposit/refund safeguards are incomplete: " + required);
  }
}
for (const required of [
  "customerBottleDepositModule",
  "saveCustomerBottleDeposit",
  "کمپنی بوتل ضمانت / واپسی",
  "یہ رقم ماہانہ پانی کے بل سے الگ ہے",
  "customer_bottle_deposit_held"
]) {
  if (!appSource.includes(required)) {
    throw new Error("Company bottle deposit admin UI is incomplete: " + required);
  }
}
const lateBottleReturnMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113143000_track_late_company_bottle_returns_and_link_refunds.sql"),
  "utf8"
);
const depositReturnLinkMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113144500_persist_return_link_in_deposit_insert.sql"),
  "utf8"
);
for (const required of [
  "customer_19l_bottle_returns",
  "record_customer_19l_bottle_return",
  "customer_19l_bottle_return_balances",
  "bottle_return_id",
  "p_bottle_return_id",
  "Archive return month-lock anchor",
  "Archive return activity anchor",
  "company_bottles_outstanding"
]) {
  if (!lateBottleReturnMigration.includes(required)) {
    throw new Error("Late company bottle return/refund safeguards are incomplete: " + required);
  }
}
for (const required of [
  "mpw.customer_bottle_return_id",
  "bottle_return_id",
  "customer_bottle_deposit_ledger"
]) {
  if (!depositReturnLinkMigration.includes(required)) {
    throw new Error("Atomic bottle refund link is incomplete: " + required);
  }
}
for (const required of [
  "saveCustomerBottleReturn",
  "customer_19l_bottle_return_balances",
  "p_bottle_return_id",
  "متعلقہ بوتل واپسی منتخب کریں"
]) {
  if (!appSource.includes(required)) {
    throw new Error("Company bottle return/refund UI is incomplete: " + required);
  }
}
const bottleCustodySecurityMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113145500_move_bottle_custody_writes_to_private_definers.sql"),
  "utf8"
);
for (const required of [
  "private.record_customer_19l_bottle_return",
  "private.record_customer_bottle_deposit_v2",
  "LANGUAGE plpgsql",
  "GRANT EXECUTE ON FUNCTION public.record_customer_bottle_deposit"
]) {
  if (!bottleCustodySecurityMigration.includes(required)) {
    throw new Error("Bottle custody RPC security boundary is incomplete: " + required);
  }
}
const bottleCustodyGrantMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113151000_revoke_public_bottle_custody_rpc_execute.sql"),
  "utf8"
);
for (const required of [
  "FROM PUBLIC, anon",
  "TO authenticated",
  "record_customer_19l_bottle_return",
  "record_customer_bottle_deposit"
]) {
  if (!bottleCustodyGrantMigration.includes(required)) {
    throw new Error("Bottle custody RPC grants are too broad: " + required);
  }
}
const monthlyRetryMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111133356_retry_monthly_billing_and_reports.sql"),
  "utf8"
);
if (!monthlyRetryMigration.includes("schedule => '55 18 * * *'") ||
    !monthlyRetryMigration.includes("schedule => '5 19 * * *'")) {
  throw new Error("Monthly billing and report cron jobs must retry daily");
}
if (!monthlyRetryMigration.includes("business_month_closings") ||
    !monthlyRetryMigration.includes("status = 'closed'")) {
  throw new Error("Monthly report retries must preserve a formally closed snapshot");
}
if (!monthlyRetryMigration.includes("v_report->>'has_activity'")) {
  throw new Error("Monthly report retries must not create empty zero-activity snapshots");
}
if (monthlyRetryMigration.includes("extract(day from v_today)>3")) {
  throw new Error("Monthly report retries must not stop after the first three days");
}

for (const required of [
  "data.unassigned_receivables",
  "data.worker_payables",
  "درج شدہ ورکر واجب الادا"
]) {
  if (!appSource.includes(required)) {
    throw new Error("Executive cashflow dashboard is missing the approved receivable/payable display: " + required);
  }
}
const cashflowReceivablesMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113102000_include_unassigned_receivables_and_worker_loan_payables_in_dashboard.sql"),
  "utf8"
);
for (const required of [
  "v_unassigned_due",
  "public.unassigned_19l_delivery_collections",
  "v_worker_payables",
  "v_loan_payables",
  "v_payables"
]) {
  if (!cashflowReceivablesMigration.includes(required)) {
    throw new Error("Executive dashboard receivable/payable tracking is missing: " + required);
  }
}
const periodAwareBalancesMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261113103500_make_dashboard_receivable_payable_balances_period_aware.sql"),
  "utf8"
);
for (const required of [
  "bill_month<=date_trunc",
  "d.delivery_date<=p_month_end",
  "c.received_date<=p_month_end",
  "entry_date<=p_month_end"
]) {
  if (!periodAwareBalancesMigration.includes(required)) {
    throw new Error("Historical dashboard balances are not period-aware: " + required);
  }
}
const finishedStockActivityMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111141230_include_finished_stock_in_monthly_report_activity.sql"),
  "utf8"
);
if (!finishedStockActivityMigration.includes("public.finished_goods where entry_date between p_month_start and p_month_end") ||
    !finishedStockActivityMigration.includes("public.finished_stock_adjustments where adjustment_date between p_month_start and p_month_end") ||
    !finishedStockActivityMigration.includes("pg_get_functiondef") ||
    !finishedStockActivityMigration.includes("EXECUTE replace(v_definition, v_old, v_new)")) {
  throw new Error("Finished-goods opening stock and manual adjustments must trigger monthly report snapshots");
}

const productionPackagingMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111141236_enforce_production_packaging_stock.sql"),
  "utf8"
);
for (const material of ["bottle_500ml", "carton_500ml", "bottle_1_5l", "carton_1_5l", "bottle_6l", "tape_bundle", "sticker"]) {
  if (!productionPackagingMigration.includes("'" + material + "'")) {
    throw new Error("Production must validate stock for " + material);
  }
}
if (!productionPackagingMigration.includes("pg_advisory_xact_lock(hashtextextended('production-inputs', 0))") ||
    !productionPackagingMigration.includes("public.raw_material_purchases") ||
    !productionPackagingMigration.includes("p.production_date<=NEW.production_date") ||
    !productionPackagingMigration.includes("p.id IS DISTINCT FROM NEW.id") ||
    !productionPackagingMigration.includes("NEW.quantity/200::numeric") ||
    !productionPackagingMigration.includes("NEW.production_date < v_cutover_date") ||
    !productionPackagingMigration.includes("v_event_date<v_cutover_date") ||
    !productionPackagingMigration.includes("v_date<v_cutover_date") ||
    !productionPackagingMigration.includes("p.production_date>=v_cutover_date") ||
    !productionPackagingMigration.includes("private.mpw_guard_raw_material_opening_stock()") ||
    !productionPackagingMigration.includes("private.mpw_guard_production_cap_stock()") ||
    !productionPackagingMigration.includes("private.mpw_guard_operational_stock()") ||
    !productionPackagingMigration.includes("if new.material_type='cap_19l' then") ||
    !productionPackagingMigration.includes("raw-material-cap-19l") ||
    !productionPackagingMigration.includes("event_date>=v_cutover_date") ||
    !productionPackagingMigration.includes("delivery_date>=v_cutover_date") ||
    productionPackagingMigration.includes("SECURITY DEFINER")) {
  throw new Error("Production and delivery stock guards must enforce all inputs and share the raw opening-stock cutover safely");
}

const finishedStockCutoverMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111143117_date_aware_finished_stock_cutover.sql"),
  "utf8"
);
for (const required of [
  "private.get_finished_stock_balance",
  "SECURITY INVOKER",
  "auth.uid() IS NULL OR NOT public.is_admin()",
  "movement_date<=p_as_of_date",
  "sale_date<=p_as_of_date",
  "return_date<=p_as_of_date",
  "new.adjustment_date",
  "p_sale_date",
  "p_return_date",
  "new.production_date>(now() AT TIME ZONE 'Asia/Karachi')::date",
  "v_business_today:=(now() AT TIME ZONE 'Asia/Karachi')::date",
  "p_as_of_date>v_business_today",
  "GRANT EXECUTE ON FUNCTION private.get_finished_stock_balance"
]) {
  if (!finishedStockCutoverMigration.includes(required)) {
    throw new Error("Finished-stock cutover validation is missing: " + required);
  }
}
for (const callSite of [
  "private.mpw_guard_finished_goods_opening_stock()",
  "private.mpw_guard_finished_stock_adjustment()",
  "private.record_product_sale(date,text,integer,bigint,numeric,text,uuid)",
  "private.record_product_return(date,text,integer,text,uuid)",
  "public.get_finished_stock_summary()"
]) {
  if (!finishedStockCutoverMigration.includes(callSite)) {
    throw new Error("Finished-stock date-aware balance is not wired into: " + callSite);
  }
}

const customerBillNotificationMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111133717_customer_bill_notification_retry.sql"),
  "utf8"
);
const monthlyBillLock = customerBillNotificationMigration.indexOf("pg_advisory_xact_lock");
const monthlyBillRead = customerBillNotificationMigration.indexOf("FROM public.customer_19l_deliveries");
if (monthlyBillLock < 0 || monthlyBillRead < 0 || monthlyBillLock > monthlyBillRead) {
  throw new Error("Monthly billing must lock the month before reading source rows");
}
if (!customerBillNotificationMigration.includes("customer_monthly_bills.current_due") ||
    !customerBillNotificationMigration.includes("IS DISTINCT FROM ROW")) {
  throw new Error("Monthly billing must reconcile existing bill rows without needless updates");
}
if (!customerBillNotificationMigration.includes("customer_notifications.message IS DISTINCT FROM EXCLUDED.message") ||
    customerBillNotificationMigration.includes("is_read = false")) {
  throw new Error("Monthly bill notifications must update content without resetting read state");
}

const customerBillMessageMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111134004_customer_bill_message_newlines.sql"),
  "utf8"
);
if (!customerBillMessageMigration.includes("E'السلام علیکم %s صاحب!") ||
    !customerBillMessageMigration.includes("MUGHAL''S PURE WATER")) {
  throw new Error("Monthly bill notifications must contain correctly escaped Urdu text and line breaks");
}

const notificationGuardMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111134224_allow_cron_notification_updates.sql"),
  "utf8"
);
if (!notificationGuardMigration.includes("session_user = 'postgres'") ||
    !notificationGuardMigration.includes("Customers may only mark their own notification as read") ||
    !notificationGuardMigration.includes("SECURITY INVOKER")) {
  throw new Error("System notification updates must be cron-safe without weakening customer read-only protection");
}

const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    const relative = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
    const path = resolve(ROOT, relative);
    if (!path.startsWith(ROOT)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    const data = await readFile(path);
    res.writeHead(200, { "content-type": mime[extname(path)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end("Not found");
  }
});

await new Promise(resolveListen => server.listen(4173, "0.0.0.0", resolveListen));
const browser = await chromium.launch({ headless: true });
const failures = [];

const urduProbe = await browser.newPage({ viewport: { width: 390, height: 844 } });
await urduProbe.addInitScript(() => {
  Object.defineProperty(Navigator.prototype, "webdriver", {
    configurable: true,
    get: () => false
  });
});
await urduProbe.route("https://cdn.jsdelivr.net/**", route =>
  route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: "window.supabase = { createClient: () => ({}) };"
  })
);
await urduProbe.goto("http://localhost:4173/index.html", { waitUntil: "load" });
await urduProbe.locator("#loginForm").waitFor({ state: "visible" });
const voiceRoutingProbe = await urduProbe.evaluate(() => ({
  urduGreeting: isCopilotGreeting("السلام علیکم"),
  romanGreeting: isCopilotGreeting("Assalamualaikum"),
  romanSpacedGreeting: isCopilotGreeting("Assalam o Alaikum"),
  englishGreeting: isCopilotGreeting("Hello!"),
  ordinarySentenceNotGreeting: !isCopilotGreeting("hello how much wasooli hui"),
  romanPaisaQuestion: isCopilotLiveBusinessQuery("aaj kitne paise bache"),
  romanKamaiQuestion: isCopilotLiveBusinessQuery("meri kamai kitni hui"),
  romanWasooliQuestion: isCopilotLiveBusinessQuery("aaj kitni wasooli hui"),
  romanKharchaQuestion: isCopilotLiveBusinessQuery("is mahine ka kharcha kitna hai"),
  romanTankQuestion: isCopilotLiveBusinessQuery("tanki mein kitna pani hai"),
  romanWaterRateQuestion: isCopilotLiveBusinessQuery("pani ka rate kya hai"),
  romanWorkflowQuestionStaysGeneral: !isCopilotLiveBusinessQuery("tanki ka balance kaise check karun"),
  romanWorkerBalance: isCopilotLiveBusinessQuery("mazdoor Ahmed ko kitna dena hai"),
  romanShopCredit: isCopilotLiveBusinessQuery("dokan ka udhar kitna hai"),
  urduAmountQuestion: isCopilotLiveBusinessQuery("کتنے پیسے باقی ہیں"),
  workflowQuestionStaysGeneral: !isCopilotLiveBusinessQuery("mujhe app ka tareeqa samjhao")
}));
const tankSummaryProbe = await urduProbe.evaluate(() => {
  const summary = summarizeCopilotLiveBusinessAnswer({
    intent: "daily_records",
    record_type: "tank_balance",
    record_count: 2,
    groups: [
      { label: "دکان والی ٹنکی", rows: [{ measured_at: "2026-12-10T14:01:20Z", measured_litres: 1940.8, ledger_litres: 1989.8, variance_litres: -49, current_balance_litres: 1359.2 }] },
      { label: "پروڈکشن والی ٹنکی", rows: [{ measured_at: "2026-12-04T12:51:31Z", measured_litres: 1300, ledger_litres: 2468, variance_litres: -1168, current_balance_litres: 784 }] }
    ]
  }, "");
  const normalized = summary.replace(/,/g, "");
  return normalized.includes("1940.8") && normalized.includes("1359.2") &&
    normalized.includes("1989.8") && normalized.includes("-49") &&
    normalized.includes("1300") && normalized.includes("784") &&
    normalized.includes("2468") && normalized.includes("-1168");
});
if (!tankSummaryProbe) failures.push("Live Voice tank summary must speak measured, current estimated, ledger, and variance values.");
const monthlySummaryProbe = await urduProbe.evaluate(() => {
  const summary = summarizeCopilotLiveBusinessAnswer({
    intent: "monthly_business_review",
    period: { start: "2026-12-01", end: "2026-12-13" },
    data: {
      profit_and_loss: {
        net_profit: 11354.42,
        net_profit_is_estimated: true,
        counter_water_usage_is_estimated: true,
        missing_costs: [],
        notes: "دکان والی ٹنکی کی فزیکل پیمائش اور لیجر سے فرق درج ہے۔"
      },
      recorded_collections: 68520,
      recorded_cash_outflows: 40242,
      recorded_net_cash_movement: 28278,
      receivables: 7460,
      payables: 0,
      owner_withdrawals: 2580,
      cash_balance_available: false,
      month_closed: false
    }
  }, "");
  return summary.includes("تخمینی منافع") && summary.includes("حتمی نہیں") &&
    summary.includes("یہ منافع یا نقد بیلنس نہیں") && summary.includes("مالکان کی نکاسی") &&
    summary.includes("منافع سے الگ") && summary.includes("اصل اختتامی نقد بیلنس دستیاب نہیں") &&
    summary.includes("فزیکل پیمائش") && summary.includes("وجہ کی تصدیق نہیں ہوئی") &&
    summary.includes("مہینہ ابھی بند نہیں ہوا");
});
if (!monthlySummaryProbe) failures.push("Live Voice monthly summary must state estimated profit, water measurement caveats, separate owner withdrawals, and missing cash closing.");
const cashCloseSummaryProbe = await urduProbe.evaluate(() => {
  const summary = summarizeCopilotLiveBusinessAnswer({
    intent: "daily_records",
    record_type: "daily_cash_close",
    title: "روزانہ کیش کلوزنگ",
    date: "2026-12-13",
    record_count: 0,
    rows: []
  }, "");
  return summary.includes("روزانہ کیش کلوزنگ درج نہیں") &&
    summary.includes("اصل نقد بیلنس نہیں بتایا جا سکتا") &&
    summary.includes("افتتاحی بیلنس") &&
    summary.includes("گنی گئی رقم");
});
if (!cashCloseSummaryProbe) failures.push("Live Voice must not invent cash balance when no daily cash close exists.");
const supplierSummaryProbe = await urduProbe.evaluate(() => {
  const summary = summarizeCopilotLiveBusinessAnswer({
    intent: "daily_records",
    record_type: "supplier_history",
    title: "سپلائر کی خریداری ہسٹری — احمد",
    record_count: 2,
    groups: [],
    note: "یہ خریداریوں کی ہسٹری ہے، سپلائر کا واجب الادا بیلنس نہیں؛ الگ سپلائر ادائیگی/قابلِ ادائیگی لیجر موجود نہیں۔"
  }, "");
  return summary.includes("2 خریداری کے اندراجات") &&
    summary.includes("الگ سپلائر ادائیگی یا واجب الادا لیجر موجود نہیں") &&
    summary.includes("واجب الادا بیلنس کی تصدیق نہیں کی جا سکتی");
});
if (!supplierSummaryProbe) failures.push("Live Voice must clearly disclose that supplier payable balances are not tracked.");




if (Object.values(voiceRoutingProbe).some(value => value !== true)) {
  failures.push("Live Voice greeting or Roman Urdu business-question routing failed: " + JSON.stringify(voiceRoutingProbe));
}

const urduInterfaceProbe = await urduProbe.evaluate(async () => {
  const navText = document.querySelector("#adminBottomNav")?.textContent || "";
  const dynamic = document.createElement("span");
  dynamic.textContent = "Daily Tasks";
  document.body.appendChild(dynamic);
  const placeholder = document.createElement("input");
  placeholder.placeholder = "Email";
  document.body.appendChild(placeholder);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return {
    direction: document.documentElement.dir,
    language: document.documentElement.lang,
    bodyDirection: getComputedStyle(document.body).direction,
    navUrdu: ["ہوم", "ماڈیولز", "سیٹنگز", "پروفائل"].every(label => navText.includes(label)),
    translatorAvailable: typeof window.__mpwTranslateUrduText === "function",
    englishLabelTranslated: window.__mpwTranslateUrduText?.("Daily Tasks") === "روزمرہ اندراجات",
    aiLabelTranslated: window.__mpwTranslateUrduText?.("AI Assistant") === "ذہین معاون",
    currencyTranslated: window.__mpwTranslateUrduText?.("Rs. 100") === "روپے 100",
    size19Translated: window.__mpwTranslateUrduText?.("19L") === "19 لیٹر",
    size500Translated: window.__mpwTranslateUrduText?.("500ml") === "500 ملی لیٹر",
    size15Translated: window.__mpwTranslateUrduText?.("1.5L") === "1.5 لیٹر",
    size6Translated: window.__mpwTranslateUrduText?.("6L") === "6 لیٹر",
    voiceBrowserTranslated: window.__mpwTranslateUrduText?.("Android Chrome") === "اینڈرائیڈ کروم",
    pinTranslated: window.__mpwTranslateUrduText?.("PIN") === "خفیہ نمبر",
    idTranslated: window.__mpwTranslateUrduText?.("ID") === "شناختی نمبر",
    smsTranslated: window.__mpwTranslateUrduText?.("SMS") === "متنی پیغام",
    otpTranslated: window.__mpwTranslateUrduText?.("OTP") === "تصدیقی کوڈ",
    brandPreserved: window.__mpwTranslateUrduText?.("MUGHAL'S PURE WATER") === "MUGHAL'S PURE WATER",
    dynamicTextTranslated: dynamic.textContent === "روزمرہ اندراجات",
    placeholderTranslated: placeholder.placeholder === "ای میل",
    textWrapping: getComputedStyle(document.querySelector("#loginForm h2")).overflowWrap
  };
});
if (urduInterfaceProbe.direction !== "rtl" ||
    urduInterfaceProbe.language !== "ur" ||
    urduInterfaceProbe.bodyDirection !== "rtl" ||
    !urduInterfaceProbe.navUrdu ||
    !urduInterfaceProbe.translatorAvailable ||
    !urduInterfaceProbe.englishLabelTranslated ||
    !urduInterfaceProbe.aiLabelTranslated ||
    !urduInterfaceProbe.currencyTranslated ||
    !urduInterfaceProbe.size19Translated ||
    !urduInterfaceProbe.size500Translated ||
    !urduInterfaceProbe.size15Translated ||
    !urduInterfaceProbe.size6Translated ||
    !urduInterfaceProbe.voiceBrowserTranslated ||
    !urduInterfaceProbe.pinTranslated ||
    !urduInterfaceProbe.idTranslated ||
    !urduInterfaceProbe.smsTranslated ||
    !urduInterfaceProbe.otpTranslated ||
    !urduInterfaceProbe.brandPreserved ||
    !urduInterfaceProbe.dynamicTextTranslated ||
    !urduInterfaceProbe.placeholderTranslated) {
  failures.push("Urdu RTL must remain active for static and dynamic customer/admin interface content: " + JSON.stringify(urduInterfaceProbe));
}
await urduProbe.close();

const shellProbe = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await shellProbe.addInitScript(() => {
  Object.defineProperty(Navigator.prototype, "webdriver", { configurable: true, get: () => false });
});
await shellProbe.route("https://cdn.jsdelivr.net/**", route =>
  route.fulfill({ status: 200, contentType: "application/javascript", body: "window.supabase = { createClient: () => ({}) };" })
);
await shellProbe.goto("http://localhost:4173/index.html", { waitUntil: "load" });
const desktopShell = await shellProbe.evaluate(() => {
  const app = document.querySelector("#app");
  app.classList.remove("hidden");
  app.dataset.portal = "admin";
  document.querySelector("#adminPanel").classList.remove("hidden");
  document.body.classList.add("admin-view");
  const nav = document.querySelector("#adminBottomNav");
  const main = document.querySelector("main.wrap");
  const style = getComputedStyle(nav);
  return {
    navPosition: style.position,
    navWidth: Math.round(nav.getBoundingClientRect().width),
    navColumns: style.gridTemplateColumns,
    mainMarginRight: Math.round(parseFloat(getComputedStyle(main).marginRight)),
    navVisible: style.display !== "none"
  };
});
if (desktopShell.navPosition !== "fixed" || desktopShell.navWidth < 70 ||
    desktopShell.navColumns.split(" ").length !== 1 ||
    desktopShell.mainMarginRight < 100 || !desktopShell.navVisible) {
  failures.push("Desktop admin navigation must use a fixed right app rail with reserved content space: " + JSON.stringify(desktopShell));
}
await shellProbe.setViewportSize({ width: 390, height: 844 });
const mobileShell = await shellProbe.evaluate(() => {
  const nav = document.querySelector("#adminBottomNav");
  const buttons = [...nav.querySelectorAll("button")];
  const home = buttons.find(button => button.dataset.adminTab === "home");
  const profile = buttons.find(button => button.dataset.adminTab === "profile");
  const style = getComputedStyle(nav);
  return {
    position: style.position,
    direction: style.direction,
    homeRight: home.getBoundingClientRect().right,
    profileRight: profile.getBoundingClientRect().right
  };
});
if (mobileShell.position !== "fixed" || mobileShell.direction !== "rtl" ||
    mobileShell.homeRight <= mobileShell.profileRight) {
  failures.push("Mobile admin navigation must keep Home at the right edge: " + JSON.stringify(mobileShell));
}
const customerShell = await shellProbe.evaluate(() => {
  document.body.classList.add("customer-portal");
  return getComputedStyle(document.querySelector("#adminBottomNav")).display;
});
if (customerShell !== "none") failures.push("Customer portal must never display admin navigation");
await shellProbe.close();

const billLockMigration = await readFile(
  resolve(ROOT, "supabase/migrations/20261111132842_serialize_customer_bill_recalculation.sql"),
  "utf8"
);
const billLockPosition = billLockMigration.indexOf("pg_advisory_xact_lock");
const billSourceReadPosition = billLockMigration.indexOf("FROM public.customer_19l_deliveries");
if (billLockPosition < 0 || billSourceReadPosition < 0 || billLockPosition > billSourceReadPosition) {
  failures.push("Customer bill recalculation must acquire the month advisory lock before reading delivery rows");
}
if (!billLockMigration.includes("SECURITY INVOKER") ||
    !billLockMigration.includes("auth.uid() IS NULL OR NOT public.is_admin()")) {
  failures.push("Customer bill recalculation must remain invoker-secured and explicitly admin-only");
}
if (!billLockMigration.includes("Future customer bills cannot be calculated.")) {
  failures.push("Customer bill recalculation must reject future billing months");
}
if (!appSource.includes('id="bMonth" type="month" value="${today().slice(0,7)}" max="${today().slice(0,7)}"')) {
  failures.push("Customer bill month picker must prevent selecting future months");
}
if (!appSource.includes('monthInput>today().slice(0,7)') &&
    !appSource.includes('monthInput > today().slice(0,7)')) {
  failures.push("Customer bill save must reject future months even if typed manually");
}

try {
  for (const viewport of [{ width: 1365, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    page.on("pageerror", error => failures.push(`${viewport.width}px page error: ${error.message}`));

    // The test is intentionally a UI smoke test; no authentication or live data is used.
    await page.route("https://cdn.jsdelivr.net/**", route =>
      route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: "window.supabase = { createClient: () => ({}) };"
      })
    );

    await page.goto("http://localhost:4173/index.html", { waitUntil: "load" });
    await page.locator("#loginForm").waitFor({ state: "visible" });

    const navigationFilterResult = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll("#homeTiles .tile")];
      const filters = [...document.querySelectorAll("#homeTiles .admin-module-filter [data-filter]")].map(button => button.dataset.filter);
      filterAdminModules("operations");
      const operations = tiles.filter(tile => tile.style.display !== "none");
      const operationsCorrect = operations.length === 6;
      filterAdminModules("inventory");
      const inventory = tiles.filter(tile => tile.style.display !== "none");
      const inventoryCorrect = inventory.length === 5;
      filterAdminModules("finance");
      const finance = tiles.filter(tile => tile.style.display !== "none");
      const financeCorrect = finance.length === 5;
      filterAdminModules("management");
      const management = tiles.filter(tile => tile.style.display !== "none");
      const managementCorrect = management.length === 7;
      filterAdminModules("all");
      const all = tiles.filter(tile => tile.style.display !== "none");
      return {
        filters: filters.join(","),
        operationsCorrect,
        inventoryCorrect,
        financeCorrect,
        managementCorrect,
        copilotIsNotDashboardTile: !tiles.some(tile => tile.id === "businessCopilotTile"),
        allVisible: all.length,
        allRestored: all.every(tile => tile.getAttribute("aria-hidden") === "false")
      };
    });
    if (navigationFilterResult.filters !== "operations,inventory,finance,management,all" ||
        !navigationFilterResult.operationsCorrect || !navigationFilterResult.inventoryCorrect ||
        !navigationFilterResult.financeCorrect || !navigationFilterResult.managementCorrect ||
        !navigationFilterResult.copilotIsNotDashboardTile || navigationFilterResult.allVisible !== 23 || !navigationFilterResult.allRestored) {
      failures.push(`Admin navigation filters do not correctly show all category modules: ${JSON.stringify(navigationFilterResult)}`);
    }

    const state = await page.evaluate(() => ({
      title: document.title,
      direction: document.documentElement.dir,
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute("href")
    }));

    if (!state.title.includes("MUGHAL'S PURE WATER")) failures.push("Incorrect page title");
    if (state.direction !== "rtl") failures.push("Document direction is not RTL");
    if (state.width > state.viewport + 1) failures.push(`Horizontal overflow at ${viewport.width}px`);
    if (!state.manifest) failures.push("PWA manifest link is missing");
    const logoResponse = await page.request.get("http://localhost:4173/logo.svg");
    if (!logoResponse.ok()) failures.push("Unified MPW logo did not load");
    if (!(await page.locator(".brand-logo").isVisible())) failures.push("Brand logo is not visible in the app header");
    const logoAlt = await page.locator(".brand-logo").getAttribute("alt");
    if (!logoAlt?.includes("MUGHAL'S PURE WATER")) failures.push("Brand logo accessible text is missing");

    const manifestResponse = await page.request.get("http://localhost:4173/manifest.webmanifest");
    if (!manifestResponse.ok()) failures.push("PWA manifest did not load");
    else {
      const manifest = await manifestResponse.json();
      if (!String(manifest.name || "").includes("MUGHAL'S PURE WATER")) failures.push("PWA manifest name is incorrect");
    }
    const serviceWorkerActive = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const registration = await navigator.serviceWorker.ready;
      return Boolean(registration.active && new URL(registration.active.scriptURL).pathname.endsWith("/SW.js"));
    });
    if (!serviceWorkerActive) failures.push("PWA Service Worker did not activate");

    for (const id of ["email", "password"]) {
      const field = page.locator("#" + id);
      if (!(await field.isVisible())) failures.push("Missing login field: " + id);
      if ((await field.getAttribute("required")) === null) failures.push("Login field is not required: " + id);
      if (!(await page.locator('label[for="' + id + '"]').count())) failures.push("Login field has no visible label: " + id);
    }
    await page.locator("#email").fill("customer@example.com");
    await page.locator('button[onclick="showPasswordReset()"]').click();
    await page.locator("#passwordResetForm").waitFor({ state: "visible" });
    if ((await page.locator("#resetEmail").inputValue()) !== "customer@example.com") {
      failures.push("Password reset did not reuse the entered login email");
    }
    if ((await page.locator("#resetEmail").getAttribute("required")) === null) failures.push("Password reset email is not required");
    const resetRequestResult = await page.evaluate(async () => {
      const originalDb = window.db;
      let request = null;
      try {
        window.db = {
          auth: {
            resetPasswordForEmail: async (email, options) => {
              request = { email, redirectTo: options?.redirectTo || null };
              return { error: null };
            }
          }
        };
        await sendPasswordResetLink();
      } finally {
        window.db = originalDb;
      }
      return {
        request,
        expectedRedirect: new URL("./", window.location.href).href,
        message: document.querySelector("#loginMsg").textContent
      };
    });
    if (resetRequestResult.request?.email !== "customer@example.com" ||
        resetRequestResult.request?.redirectTo !== resetRequestResult.expectedRedirect) {
      failures.push("Password reset request does not use the entered email and app-base redirect URL");
    }
    if (!resetRequestResult.message.includes("اگر اس ای میل سے اکاؤنٹ موجود ہے")) {
      failures.push("Password reset does not show the non-enumerating confirmation message");
    }
    await page.locator('#passwordResetForm button[onclick="showLogin()"]').click();
    await page.locator("#loginForm").waitFor({ state: "visible" });

    await page.locator('button[onclick="showSignup()"]').click();
    await page.locator("#signupForm").waitFor({ state: "visible" });
    for (const id of ["signupName", "signupMobile", "signupAddress", "signupEmail", "signupPassword"]) {
      const field = page.locator("#" + id);
      if (!(await field.isVisible())) failures.push("Missing signup field: " + id);
      if ((await field.getAttribute("required")) === null) failures.push("Signup field is not required: " + id);
      if (!(await page.locator('label[for="' + id + '"]').count())) failures.push("Signup field has no visible label: " + id);
    }
    const signupMobileResult = await page.evaluate(async () => {
      const cases = [
        ["03001234567", "03001234567"],
        ["+92 300-1234567", "03001234567"],
        ["923001234567", "03001234567"],
        ["3001234567", "03001234567"],
        ["not-a-number", null]
      ];
      const normalizedCases = cases.map(([input]) => normalizePkMobile(input));
      const originalDb = window.db;
      let signupPayload = null;
      let signupCalls = 0;
      let successMessage = "";
      try {
        window.db = {
          auth: {
            signUp: async payload => {
              signupCalls++;
              signupPayload = payload;
              return {
                data: { user: { id: "smoke-test-user", identities: [{}] }, session: { access_token: "smoke-test" } },
                error: null
              };
            },
            signOut: async () => ({ error: null })
          }
        };
        document.querySelector("#signupName").value = "Smoke Test";
        document.querySelector("#signupMobile").value = "+92 300-1234567";
        document.querySelector("#signupAddress").value = "Smoke Test Address";
        document.querySelector("#signupEmail").value = "smoke-test@example.invalid";
        document.querySelector("#signupPassword").value = "SmokeTest123";
        await signupCustomer();
        successMessage = document.querySelector("#loginMsg").textContent;
        document.querySelector("#signupMobile").value = "not-a-valid-mobile";
        await signupCustomer();
      } finally {
        window.db = originalDb;
      }
      return {
        expectedCases: cases.map(x => x[1]),
        normalizedCases,
        sentMobile: signupPayload?.options?.data?.mobile || null,
        successMessage,
        invalidMobileBlocked: signupCalls === 1,
        invalidMobileMessage: document.querySelector("#loginMsg").textContent
      };
    });
    if (JSON.stringify(signupMobileResult.normalizedCases) !== JSON.stringify(signupMobileResult.expectedCases)) {
      failures.push("Pakistani mobile normalization does not cover local and international formats");
    }
    if (signupMobileResult.sentMobile !== "03001234567") {
      failures.push("Customer signup did not send the normalized Pakistani mobile to Supabase");
    }
    if (!signupMobileResult.successMessage.includes("درخواست موصول ہوگئی ہے")) {
      failures.push("Mock customer signup did not complete the pending-approval confirmation path");
    }
    if (!signupMobileResult.invalidMobileBlocked ||
        !signupMobileResult.invalidMobileMessage.includes("موبائل نمبر درست درج کریں")) {
      failures.push("Invalid Pakistani mobile number was not blocked before Supabase signup");
    }
    await page.evaluate(async () => {
      history.replaceState(null, document.title, window.location.pathname + "#type=recovery");
      await window.restoreSavedSession();
    });
    await page.locator("#passwordResetCompleteForm").waitFor({ state: "visible" });
    if ((await page.locator("#newPassword").getAttribute("required")) === null ||
        (await page.locator("#confirmNewPassword").getAttribute("required")) === null) {
      failures.push("Password recovery completion fields are not required");
    }
    const recoveryValidationResult = await page.evaluate(async () => {
      const originalDb = window.db;
      let updateCalls = 0;
      try {
        window.db = { auth: { updateUser: async () => { updateCalls++; return { error: null }; } } };
        document.querySelector("#newPassword").value = "short";
        document.querySelector("#confirmNewPassword").value = "short";
        await completePasswordReset();
        const shortPasswordBlocked = updateCalls === 0;
        document.querySelector("#newPassword").value = "LongPassword123";
        document.querySelector("#confirmNewPassword").value = "DifferentPassword123";
        await completePasswordReset();
        return {
          shortPasswordBlocked,
          mismatchBlocked: updateCalls === 0,
          mismatchMessage: document.querySelector("#loginMsg").textContent
        };
      } finally {
        window.db = originalDb;
      }
    });
    if (!recoveryValidationResult.shortPasswordBlocked || !recoveryValidationResult.mismatchBlocked ||
        !recoveryValidationResult.mismatchMessage.includes("دونوں پاس ورڈ ایک جیسے")) {
      failures.push("Password recovery does not block short or mismatched passwords before updateUser");
    }

    const recoveryCompletionResult = await page.evaluate(async () => {
      const originalDb = window.db;
      let updatedPassword = null;
      let signedOut = false;
      try {
        window.db = {
          auth: {
            updateUser: async values => {
              updatedPassword = values?.password || null;
              return { error: null };
            },
            signOut: async () => {
              signedOut = true;
              return { error: null };
            }
          }
        };
        document.querySelector("#newPassword").value = "NewSmokePassword123";
        document.querySelector("#confirmNewPassword").value = "NewSmokePassword123";
        await completePasswordReset();
      } finally {
        window.db = originalDb;
      }
      return {
        updatedPassword,
        signedOut,
        hash: window.location.hash,
        message: document.querySelector("#loginMsg").textContent
      };
    });
    if (recoveryCompletionResult.updatedPassword !== "NewSmokePassword123" ||
        !recoveryCompletionResult.signedOut ||
        recoveryCompletionResult.hash.includes("type=recovery")) {
      failures.push("Password recovery does not update the password, sign out, and clear the recovery URL");
    }
    if (!recoveryCompletionResult.message.includes("پاس ورڈ تبدیل ہوگیا ہے")) {
      failures.push("Password recovery completion does not show success confirmation");
    }
    await page.locator("#loginForm").waitFor({ state: "visible" });

    const customerAuthRouting = await page.evaluate(async () => {
      const originalDb = window.db;
      const originals = {
        loadCustomerPanel: window.loadCustomerPanel,
        startAdminCustomerRealtime: window.startAdminCustomerRealtime,
        startCustomerNotificationRealtime: window.startCustomerNotificationRealtime,
        stopCustomerNotificationRealtime: window.stopCustomerNotificationRealtime,
        loadTodaySummary: window.loadTodaySummary,
        loadExecutiveDashboard: window.loadExecutiveDashboard,
        refreshAdminSignupNotice: window.refreshAdminSignupNotice
      };
      let signOutCount = 0;
      const queryResult = data => {
        const chain = {
          select() { return chain; },
          eq() { return chain; },
          maybeSingle: async () => ({ data, error: null })
        };
        return chain;
      };
      const resetPanels = () => {
        document.querySelector("#login").classList.remove("hidden");
        document.querySelector("#app").classList.add("hidden");
        document.querySelector("#adminPanel").classList.add("hidden");
        document.querySelector("#customerPanel").classList.add("hidden");
      };
      const runScenario = async (profile, customer) => {
        resetPanels();
        window.db = {
          auth: {
            getUser: async () => ({ data: { user: { id: "smoke-auth-user" } }, error: null }),
            signOut: async () => { signOutCount++; return { error: null }; }
          },
          rpc: async name => name === "is_admin"
            ? { data: profile?.role === "admin", error: null }
            : { data: null, error: { message: "Unexpected RPC" } },
          from: table => queryResult(table === "profiles" ? profile : customer)
        };
        await loadApp();
        return {
          loginHidden: document.querySelector("#login").classList.contains("hidden"),
          adminVisible: !document.querySelector("#adminPanel").classList.contains("hidden"),
          customerVisible: !document.querySelector("#customerPanel").classList.contains("hidden"),
          message: document.querySelector("#loginMsg").textContent
        };
      };
      try {
        window.loadCustomerPanel = async () => {};
        window.startAdminCustomerRealtime = () => {};
        window.startCustomerNotificationRealtime = async () => {};
        window.stopCustomerNotificationRealtime = async () => {};
        window.loadTodaySummary = async () => {};
        window.loadExecutiveDashboard = async () => {};
        window.refreshAdminSignupNotice = async () => {};
        const admin = await runScenario({ role: "admin", full_name: "Admin" }, null);
        const activeCustomer = await runScenario(
          { role: "customer", full_name: "Customer" },
          { id: 7, name: "Customer", is_active: true }
        );
        // RLS hides both the pending customer's profile and customer row.
        // The real client therefore receives null for both lookups.
        const pendingCustomer = await runScenario(null, null);
        const unlinkedUser = await runScenario(null, null);
        return { admin, activeCustomer, pendingCustomer, unlinkedUser, signOutCount };
      } finally {
        window.db = originalDb;
        window.loadCustomerPanel = originals.loadCustomerPanel;
        window.startAdminCustomerRealtime = originals.startAdminCustomerRealtime;
        window.startCustomerNotificationRealtime = originals.startCustomerNotificationRealtime;
        window.stopCustomerNotificationRealtime = originals.stopCustomerNotificationRealtime;
        window.loadTodaySummary = originals.loadTodaySummary;
        window.loadExecutiveDashboard = originals.loadExecutiveDashboard;
        window.refreshAdminSignupNotice = originals.refreshAdminSignupNotice;
      }
    });
    if (!customerAuthRouting.admin.loginHidden || !customerAuthRouting.admin.adminVisible ||
        customerAuthRouting.admin.customerVisible) {
      failures.push("Admin authentication does not route exclusively to the admin panel");
    }
    if (!customerAuthRouting.activeCustomer.loginHidden || !customerAuthRouting.activeCustomer.customerVisible ||
        customerAuthRouting.activeCustomer.adminVisible) {
      failures.push("Approved customer authentication does not route exclusively to the customer portal");
    }
    if (customerAuthRouting.pendingCustomer.loginHidden || customerAuthRouting.pendingCustomer.customerVisible ||
        customerAuthRouting.pendingCustomer.adminVisible ||
        !customerAuthRouting.pendingCustomer.message.includes("منتظم کی منظوری کا انتظار کریں")) {
      failures.push("RLS-hidden pending customer is not signed out and shown the approval-wait message");
    }
    if (customerAuthRouting.unlinkedUser.loginHidden || customerAuthRouting.unlinkedUser.adminVisible ||
        customerAuthRouting.unlinkedUser.customerVisible || customerAuthRouting.signOutCount < 2) {
      failures.push("Unlinked or unapproved authentication is not signed out and blocked");
    }

    const customerNotificationRealtime = await page.evaluate(async () => {
      const originalDb = window.db, originalLoad = window.loadCustomerNotifications;
      const originalCustomer = myCustomer, originalUser = user;
      let channelName = "", subscription = null, removed = false, loadCount = 0;
      const mockChannel = {
        on(event, filter, callback) {
          subscription = { event, filter, callback };
          return this;
        },
        subscribe(callback) {
          callback("SUBSCRIBED");
          return this;
        }
      };
      try {
        myCustomer = { id: 7 };
        user = { id: "smoke-test-customer" };
        window.db = {
          channel(name) { channelName = name; return mockChannel; },
          removeChannel: async channel => { removed = channel === mockChannel; return "ok"; }
        };
        window.loadCustomerNotifications = async () => { loadCount++; };
        await startCustomerNotificationRealtime();
        const afterSubscribe = loadCount;
        subscription.callback({ new: { customer_id: 8 } });
        const afterForeignEvent = loadCount;
        subscription.callback({ new: { customer_id: 7 } });
        const afterOwnEvent = loadCount;
        await stopCustomerNotificationRealtime();
        return {
          channelName,
          event: subscription?.event,
          eventFilter: subscription?.filter?.event,
          table: subscription?.filter?.table,
          filter: subscription?.filter?.filter,
          subscribedRefresh: afterSubscribe > 0,
          foreignEventIgnored: afterForeignEvent === afterSubscribe,
          ownEventRefresh: afterOwnEvent > afterForeignEvent,
          removed
        };
      } finally {
        window.db = originalDb;
        window.loadCustomerNotifications = originalLoad;
        myCustomer = originalCustomer;
        user = originalUser;
      }
    });
    if (!customerNotificationRealtime.channelName.includes("7") ||
        customerNotificationRealtime.event !== "postgres_changes" ||
        customerNotificationRealtime.eventFilter !== "*" ||
        customerNotificationRealtime.table !== "customer_notifications" ||
        customerNotificationRealtime.filter !== "customer_id=eq.7" ||
        !customerNotificationRealtime.subscribedRefresh ||
        !customerNotificationRealtime.foreignEventIgnored ||
        !customerNotificationRealtime.ownEventRefresh ||
        !customerNotificationRealtime.removed) {
      failures.push("Customer notification Realtime must refresh only the signed-in customer's notification list and clean up its channel: " + JSON.stringify(customerNotificationRealtime));
    }

    const customerSignupRealtimeSafety = await page.evaluate(() => {
      const source = String(startAdminCustomerRealtime);
      return {
        usesSafeEventTable: source.includes('table:"customer_signup_events"'),
        avoidsSensitiveCustomerTable: !source.includes('table:"customers"')
      };
    });
    if (!customerSignupRealtimeSafety.usesSafeEventTable ||
        !customerSignupRealtimeSafety.avoidsSensitiveCustomerTable) {
      failures.push("Customer signup Realtime must subscribe only to the admin-only minimal event table");
    }

    const adminNavigation = await page.evaluate(async () => {
      const panel = document.querySelector("#adminPanel");
      const tiles = document.querySelector("#homeTiles");
      const dashboard = document.querySelector("#dashboard");
      const module = document.querySelector("#module");
      if (!panel || !tiles || !dashboard || !module || typeof window.openModule !== "function") {
        return { missing: true };
      }
      user = { id: "smoke-test-admin" };
      myCustomer = null;
      document.querySelector("#app").classList.remove("hidden");
      setPortalMode("admin");
      panel.classList.remove("hidden");
      tiles.classList.remove("hidden");
      dashboard.classList.remove("hidden");
      module.classList.add("hidden");
      await window.openModule("__layout_smoke_test__");
      const state = {
        missing: false,
        moduleOpen: panel.classList.contains("module-open"),
        moduleVisible: !module.classList.contains("hidden"),
        tileDisplay: getComputedStyle(tiles).display,
        tilePosition: getComputedStyle(tiles).position
      };
      panel.classList.remove("module-open");
      module.classList.add("hidden");
      dashboard.classList.remove("hidden");
      tiles.classList.remove("hidden");
      return state;
    });
    if (adminNavigation.missing || !adminNavigation.moduleOpen || !adminNavigation.moduleVisible) {
      failures.push("Admin module navigation state did not activate correctly");
    }
    if (adminNavigation.tileDisplay !== "none") {
      failures.push("Module workspace should hide the module catalogue on every viewport");
    }
    const shellNavigation = await page.evaluate(() => {
      setAdminView("home");
      const home = document.querySelector("#adminPanel")?.dataset.view === "home";
      showAdminModules();
      const modules = document.querySelector("#adminPanel")?.dataset.view === "modules" &&
        getComputedStyle(document.querySelector("#homeTiles")).display !== "none";
      setAdminView("ai");
      const ai = document.querySelector("#adminPanel")?.dataset.view === "ai" &&
        document.querySelector("#adminBottomNav") &&
        document.querySelector("#adminBottomNav [data-admin-tab=ai]");
      setAdminView("settings");
      const settings = document.querySelector("#adminPanel")?.dataset.view === "settings" &&
        document.querySelector('#adminBottomNav [data-admin-tab="settings"]')?.getAttribute("aria-current") === "page" &&
        ![...document.querySelectorAll("#homeTiles .tile")].some(tile => tile.textContent.includes("ترتیبات"));
      setAdminView("home");
      return {home,modules,ai,settings};
    });
    if (!shellNavigation.home || !shellNavigation.modules || !shellNavigation.ai || !shellNavigation.settings) {
      failures.push("Compact app navigation did not switch between Home, Modules, AI and the single-destination Settings screen");
    }

    const homeLayout = await page.evaluate(() => {
      const app = document.querySelector("#app");
      const panel = document.querySelector("#adminPanel");
      const originalUser = user, originalCustomer = myCustomer;
      const originalPortal = app?.dataset.portal || "";
      try {
        if (app) app.dataset.portal = "admin";
        app?.classList.remove("hidden");
        panel?.classList.remove("hidden");
        user = {id:"smoke-admin-home"};
        myCustomer = null;
        showAdminHome();
        const home = panel.dataset.view === "home" &&
          document.querySelector("#homeTiles").classList.contains("hidden") &&
          !document.querySelector("#dashboard").classList.contains("hidden");
        const dateExists = !!document.querySelector("#homeDate");
        showAdminModules();
        const modules = panel.dataset.view === "modules" &&
          !document.querySelector("#homeTiles").classList.contains("hidden") &&
          document.querySelector("#dashboard").classList.contains("hidden");
        return {home,modules,dateExists};
      } finally {
        user = originalUser;
        myCustomer = originalCustomer;
        if (app) app.dataset.portal = originalPortal;
        panel?.classList.add("hidden");
      }
    });
    if (!homeLayout.home || !homeLayout.modules || !homeLayout.dateExists) {
      failures.push("Home must show only the command centre while Modules shows the full catalogue: " + JSON.stringify(homeLayout));
    }

    const taskHubs = await page.evaluate(() => {
      const originalUser = user;
      const originalCustomer = myCustomer;
      const app = document.querySelector("#app");
      const originalPortal = app?.dataset.portal || "";
      try {
        user = { id: "smoke-admin-task-hubs" };
        myCustomer = null;
        if (app) app.dataset.portal = "admin";
        openModule("saleEntry");
        const saleHub = document.querySelector("#moduleBody")?.textContent || "";
        const saleRoutes = saleHub.includes("19L") && saleHub.includes("500ml") &&
          document.querySelector('#moduleBody button[onclick*="counterWater"]') &&
          document.querySelector('#moduleBody button[onclick*="sales"]');
        openModule("collections");
        const collectionHub = document.querySelector("#moduleBody")?.textContent || "";
        const collectionRoutes = collectionHub.includes("رجسٹرڈ ماہانہ") &&
          collectionHub.includes("غیر رجسٹرڈ ماہانہ") &&
          collectionHub.includes("غیر منسلک ایک وقتی") &&
          document.querySelector('#moduleBody button[onclick*="billing"]') &&
          document.querySelector('#moduleBody button[onclick*="monthlyAccounts"]') &&
          document.querySelector('#moduleBody button[onclick*="unassigned19l"]');
        return {saleRoutes:!!saleRoutes,collectionRoutes:!!collectionRoutes};
      } finally {
        user = originalUser;
        myCustomer = originalCustomer;
        if (app) app.dataset.portal = originalPortal;
      }
    });
    if (!taskHubs.saleRoutes || !taskHubs.collectionRoutes) {
      failures.push("Task-first sale and collection hubs must route to existing entry forms without duplicate paths");
    }

    const complaintWorkflow = await page.evaluate(() => {
      const body = document.querySelector("#moduleBody");
      const list = document.createElement("div");
      list.id = "adminComplaintList";
      list.innerHTML = '<article data-complaint-status="new"></article><article data-complaint-status="in_progress"></article><article data-complaint-status="resolved"></article>';
      body.appendChild(list);
      const toolbar = document.createElement("div");
      toolbar.className = "mpw-complaint-toolbar";
      toolbar.innerHTML = '<button data-complaint-filter="all"></button><button data-complaint-filter="new"></button><button data-complaint-filter="in_progress"></button><button data-complaint-filter="resolved"></button>';
      body.appendChild(toolbar);
      filterAdminComplaints("new");
      const newOnly = [...list.children].map(card => !card.hidden);
      const active = toolbar.querySelector('[data-complaint-filter="new"]')?.getAttribute("aria-pressed");
      list.remove();toolbar.remove();
      return {newOnly,active};
    });
    if (complaintWorkflow.newOnly.join(",") !== "true,false,false" || complaintWorkflow.active !== "true") {
      failures.push("Complaint status filters must isolate new, active and resolved cases");
    }
    if (!appSource.includes('id="complaintSubmitStatus"') ||
        !appSource.includes('maxlength="1200"') ||
        !appSource.includes('async function filterAdminComplaints') && !appSource.includes('function filterAdminComplaints')) {
      failures.push("Customer complaint intake must be guided, length-bounded and status-filterable");
    }

    const copilotUi = await page.evaluate(async () => {
      const originalDb = window.db;
      const originalUser = user;
      const originalCustomer = myCustomer;
      const app = document.querySelector("#app");
      const originalPortal = app?.dataset.portal || "";
      const calls = [];
      try {
        user = { id: "smoke-copilot-admin" };
        myCustomer = null;
        if (app) app.dataset.portal = "admin";
        window.db = {
          rpc: async name => {
            calls.push({ type: "rpc", name });
            return name === "is_assistant_admin" ? { data: true, error: null } : { data: null, error: { message: "Unexpected RPC" } };
          },
          functions: {
            invoke: async (name, options) => {
              calls.push({ type: "function", name, text: options?.body?.text || "", history: options?.body?.history || [] });
              if (String(options?.body?.text || "").startsWith("عام گفتگو")) {
                return { data: { status: "answer", intent: "general_chat", message: options.body.text === "عام گفتگو ٹیسٹ" ? "میں آپ کی بات سمجھ گیا ہوں۔" : "پچھلی گفتگو بھی یاد ہے۔" }, error: null };
              }
              if (options?.body?.text === "open 19l delivery") {
                return { data: { status: "navigate", module: "delivery", title: "19L ڈلیوری" }, error: null };
              }
              if (options?.body?.text === "موجودہ تیار مال کا اسٹاک") {
                return {
                  data: {
                    status: "answer",
                    intent: "finished_stock",
                    as_of_date: "2026-12-11",
                    time_zone: "Asia/Karachi",
                    data: [
                      { product_type: "500ml", unit: "carton", available_quantity: 2 },
                      { product_type: "1.5L", unit: "carton", available_quantity: 0 },
                      { product_type: "6L", unit: "bottle", available_quantity: 0 }
                    ]
                  },
                  error: null
                };
              }
              return {
                data: {
                  status: "answer",
                  intent: "monthly_business_review",
                  period: { start: "2026-12-01", end: "2026-12-31" },
                  data: {
                    profit_and_loss: {
                      net_profit: 1234,
                      net_profit_is_estimated: true,
                      counter_water_usage_is_estimated: true,
                      missing_costs: ["Missing cost test <img src=x onerror=alert(1)>"],
                      products: {}
                    },
                    recorded_collections: 5000,
                    recorded_cash_outflows: 3000,
                    recorded_net_cash_movement: 2000,
                    receivables: 800,
                    payables: 400,
                    owner_withdrawals: 250,
                    month_closed: false,
                    cash_balance_available: false,
                    cash_balance_note: "ابتدائی بیلنس دستیاب نہیں۔",
                    quality_flags: ["Data quality test flag <script>alert(1)</script>"]
                  }
                },
                error: null
              };
            }
          }
        };
        await businessCopilotModule();
        const actionPreviewHost = document.createElement("div");
        actionPreviewHost.innerHTML = renderCopilotActionPreview({
          draft_id: "11111111-1111-4111-8111-111111111111",
          paired_cap_type: "cap_500ml",
          expires_at: "2026-12-13T23:10:00.000Z",
          payload: {
            purchase_date: "2026-12-13", record_type: "purchase", material_type: "bottle_500ml",
            quantity: 1000, unit: "bottle", total_amount: 5000, payment_method: "cash",
            supplier: "<img src=x onerror=alert(1)>", details: "<script>alert(1)</script>"
          }
        });
        const actionPreviewRendered = actionPreviewHost.textContent.includes("ابھی کاروباری ریکارڈ محفوظ نہیں ہوا") &&
          Boolean(actionPreviewHost.querySelector("button[onclick^='confirmCopilotActionDraft']")) &&
          !actionPreviewHost.querySelector("img,script") &&
          actionPreviewHost.innerHTML.includes("&lt;img") &&
          actionPreviewHost.innerHTML.includes("&lt;script");
        const liveBusinessBridge = typeof isCopilotLiveBusinessQuery === "function" &&
          isCopilotLiveBusinessQuery("اس مہینے کا منافع") &&
          isCopilotLiveBusinessQuery("customer Ahmed account balance") &&
          isCopilotLiveBusinessQuery("500ml botal ki khareedari") &&
          !isCopilotLiveBusinessQuery("how do I use the stock module");
        const voiceButton = document.querySelector("#copilotVoiceButton");
        const formVisible = Boolean(document.querySelector("#copilotQuestion") && document.querySelector("#copilotAskButton") && document.querySelector(".copilot-composer-plus") && document.querySelector("#copilotLiveVoiceButton") && !document.querySelector("#copilotVoiceLanguage") && voiceButton && voiceButton.getAttribute("onclick") === "startCopilotVoiceInput()");
        const voiceFallbackSource = document.documentElement.innerHTML;
        const voiceFallbackReady = voiceFallbackSource.includes("copilotSpeechLocales=[...new Set([preferred,fallback])]") && voiceFallbackSource.includes('["no-speech","language-not-supported"]') && voiceFallbackSource.includes("retryRequest===copilotVoiceRequest");
        if (!voiceFallbackReady) throw new Error("Automatic Urdu/English voice fallback is missing.");
        const referenceHeader = Boolean(document.querySelector(".mpw-copilot-menu-toggle") && document.querySelector(".mpw-copilot-new") && document.querySelector(".mpw-copilot-options") && !document.querySelector(".mpw-copilot-back"));
        const welcomeState = Boolean(document.querySelector("#copilotWelcome") &&
          !document.querySelector("#copilotWelcome h2") &&
          document.querySelectorAll(".copilot-prompt-grid .copilot-prompt").length === 0);
        const cleanAiWorkspace = !document.querySelector(".copilot-chat-header") &&
          !document.querySelector("#copilotSettingsView") &&
          !document.querySelector("#copilotProfileView") &&
          !document.querySelector(".copilot-composer-foot") &&
          Boolean(document.querySelector(".copilot-composer textarea") && document.querySelector(".copilot-composer .copilot-send-button"));
        await askBusinessCopilot("عام گفتگو ٹیسٹ");
        const generalChatText = document.querySelector("#copilotAnswer")?.textContent || "";
        const welcomeHiddenAfterFirstMessage = document.querySelector("#copilotWelcome")?.classList.contains("is-dismissed") === true;
        const generalChatCalls = calls.filter(call => call.type === "function" && String(call.text).startsWith("عام گفتگو"));
        await askBusinessCopilot("عام گفتگو دوسرا سوال");
        const generalChatHistorySaved = generalChatCalls.length === 1 && generalChatCalls[0].history.length === 0 &&
          generalChatCalls[0].text === "عام گفتگو ٹیسٹ" &&
          calls.find(call => call.type === "function" && call.text === "عام گفتگو دوسرا سوال")?.history?.length === 2 &&
          calls.find(call => call.type === "function" && call.text === "عام گفتگو دوسرا سوال")?.history?.[1]?.role === "model";
        const generalChatRendered = generalChatText.includes("میں آپ کی بات سمجھ گیا ہوں۔") &&
          (document.querySelector("#copilotAnswer")?.textContent || "").includes("پچھلی گفتگو بھی یاد ہے۔");
        await askBusinessCopilot("موجودہ تیار مال کا اسٹاک");
        const stockText = document.querySelector("#copilotAnswer")?.textContent || "";
        await askBusinessCopilot("اس مہینے کا منافع");
        const monthlyText = document.querySelector("#copilotAnswer")?.textContent || "";
        const reportWarningsEscaped = monthlyText.includes("Missing cost test") &&
          monthlyText.includes("Data quality test flag") &&
          !document.querySelector("#copilotAnswer script, #copilotAnswer img");
        let navigationTarget = null;
        const originalOpenModule = window.openModule;
        window.openModule = async moduleName => { navigationTarget = moduleName; };
        await askBusinessCopilot("open 19l delivery");
        window.openModule = originalOpenModule;
        const beforeCustomerAttempt = calls.filter(call => call.type === "function").length;
        myCustomer = { id: 7 };
        await askBusinessCopilot("موجودہ تیار مال کا اسٹاک");
        const afterCustomerAttempt = calls.filter(call => call.type === "function").length;
        clearCopilotConversation();
        const welcomeRestoredAfterClear = !document.querySelector("#copilotWelcome")?.classList.contains("is-dismissed");
        return {
          formVisible,
          referenceHeader,
          cleanAiWorkspace,
          actionPreviewRendered,
          liveBusinessBridge,
          welcomeState,
          welcomeHiddenAfterFirstMessage,
          welcomeRestoredAfterClear,
          generalChatRendered,
          generalChatHistorySaved,
          stockRendered: stockText.includes("500ml") && stockText.includes("2"),
          monthlyRendered: monthlyText.includes("خالص مالی حرکت (تمام ذرائع)") && monthlyText.includes("تمام ذرائع") && monthlyText.includes("Rs 1,234") && !monthlyText.includes("نقد اخراجات") && !monthlyText.includes("نقدی کی خالص حرکت"),
          reportWarningsEscaped,
          navigationTarget,
          callsOnlyExpectedEndpoint: calls.filter(call => call.type === "function").every(call => call.name === "business-copilot-read"),
          customerAttemptBlocked: afterCustomerAttempt === beforeCustomerAttempt,
          membershipChecks: calls.filter(call => call.type === "rpc" && call.name === "is_assistant_admin").length
        };
      } finally {
        window.db = originalDb;
        user = originalUser;
        myCustomer = originalCustomer;
        if (app) app.dataset.portal = originalPortal;
      }
    });
    if (!copilotUi.formVisible || !copilotUi.referenceHeader || !copilotUi.cleanAiWorkspace || !copilotUi.actionPreviewRendered || !copilotUi.liveBusinessBridge || !copilotUi.welcomeState ||
        !copilotUi.welcomeHiddenAfterFirstMessage || !copilotUi.welcomeRestoredAfterClear ||
        !copilotUi.generalChatRendered || !copilotUi.generalChatHistorySaved ||
        !copilotUi.stockRendered || !copilotUi.monthlyRendered || !copilotUi.reportWarningsEscaped ||
        copilotUi.navigationTarget !== "delivery" || !copilotUi.callsOnlyExpectedEndpoint || !copilotUi.customerAttemptBlocked ||
        copilotUi.membershipChecks < 2) {
      failures.push("Admin-only Copilot UI did not render its read-only stock/monthly answers or block a customer call: " + JSON.stringify(copilotUi));
    }

    const deliveryMath = await page.evaluate(() => {
      const fixture = document.createElement("div");
      fixture.innerHTML = `
        <select id="dWorker">
          <option value="">No worker</option>
          <option value="2" data-owner="false" selected>Worker</option>
          <option value="1" data-owner="true">Owner</option>
        </select>
        <input id="dOut"><input id="dOwn"><input id="dBack"><input id="dCaps">
        <b id="dSuccess"></b><b id="dDiff"></b><b id="dLabor"></b>
        <b id="dOwnerSaving"></b><b id="dCapAmount"></b><div id="dWarn"></div>
      `;
      document.body.appendChild(fixture);
      document.querySelector("#dOut").value = "12";
      document.querySelector("#dBack").value = "10";
      document.querySelector("#dCaps").value = "2";
      const worker = window.calcDelivery();
      document.querySelector("#dWorker").value = "1";
      const owner = window.calcDelivery();
      document.querySelector("#dBack").value = "13";
      const returnedPrevious = window.calcDelivery();
      document.querySelector("#dOwn").value = "13";
      const invalid = window.calcDelivery();
      fixture.remove();
      return { worker, owner, returnedPrevious, invalid };
    });
    if (deliveryMath.worker.success !== 12 || deliveryMath.worker.diff !== 2 ||
        deliveryMath.worker.labor !== 240 || deliveryMath.worker.capAmount !== 20) {
      failures.push("19L worker delivery calculation is incorrect");
    }
    if (deliveryMath.owner.labor !== 0 || deliveryMath.owner.ownerSaving !== 240) {
      failures.push("19L owner labor saving calculation is incorrect");
    }
    if (deliveryMath.returnedPrevious.invalid || deliveryMath.returnedPrevious.diff !== 0 || !deliveryMath.invalid.invalid) failures.push("19L bottle ownership / previous-empty return validation is incorrect");

    const deliveryConfirmation = await page.evaluate(() => ({
      warning: window.deliveryConfirmationSummary({ out: 120, diff: 2, caps: 3, capAmount: 30 }),
      normal: window.deliveryConfirmationSummary({ out: 10, diff: 0, caps: 0, capAmount: 0 })
    }));
    if (!deliveryConfirmation.warning.includes("بوتلوں کا فرق: 2") ||
        !deliveryConfirmation.warning.includes("خراب ڈھکن: 3") ||
        !deliveryConfirmation.warning.includes("ڈلیوری کی بڑی مقدار: 120")) {
      failures.push("19L delivery confirmation summary is missing important checks");
    }
    if (deliveryConfirmation.normal !== "") {
      failures.push("Normal 19L delivery should not trigger an extra confirmation");
    }

    const settingsResult = await page.evaluate(async () => {
      const mockData = {
        product_settings: [
          { id: 1, product_type: "500ml", unit_type: "carton", units_per_pack: 24, default_rate: 280, labor_per_unit: 10, is_active: true },
          { id: 2, product_type: "1.5L", unit_type: "carton", units_per_pack: 12, default_rate: 280, labor_per_unit: 10, is_active: true },
          { id: 3, product_type: "6L", unit_type: "bottle", units_per_pack: 1, default_rate: 0, labor_per_unit: 0, is_active: true }
        ],
        profiles: [{ id: "admin-test", full_name: "Admin Test", role: "admin" }],
        workers: [{ id: 1, full_name: "Owner", is_active: true, is_owner: true }]
      };
      const updates = [];
      let saleRpcCalls = 0;
      let stockSummaryCalls = 0;
      let saleRpcArguments = [];
      window.db = {
        rpc(name,args) {
          if (name === "get_finished_stock_summary") {
            stockSummaryCalls += 1;
            return Promise.resolve({ data: [
              { product_type: "500ml", unit: "carton", available_quantity: 2 },
              { product_type: "1.5L", unit: "carton", available_quantity: 0 },
              { product_type: "6L", unit: "bottle", available_quantity: stockSummaryCalls === 1 ? 0 : 100 }
            ], error: null });
          }
          if (name === "record_product_sale_for_store") {
            saleRpcCalls += 1; saleRpcArguments.push({name,args});
            return Promise.resolve({ data: { sale_id: 1, total_amount: 60 }, error: null });
          }
          return Promise.resolve({ data: [], error: null });
        },
        from(table) {
          const chain = {
            select() { return chain; },
            eq() { return chain; },
            order() { return chain; },
            limit() { return chain; },
            contains() { return chain; },
            update(values) { updates.push({ table, values }); return chain; },
            then(resolve, reject) { return Promise.resolve({ data: mockData[table] || [], error: null }).then(resolve, reject); }
          };
          return chain;
        }
      };
      window.confirm = () => true;
      await window.settingsModule();
      const rendered = Boolean(document.querySelector("#psDefault_1") && !document.querySelector("#psSpecial_1"));
      const sixLiterSettingsNoFloor = document.querySelector("#settingsStatus")?.textContent.includes("6L کی فی بوتل اصل قیمت ہر فروخت کے وقت ایڈمن خود درج کرے گا؛ کوئی مقررہ کم از کم حد نہیں");
      const nativeSettingsLayout = Boolean(document.querySelector(".settings-page .settings-product-grid") && document.querySelector(".settings-page .settings-details"));
      const settingsTileRemoved = ![...document.querySelectorAll("#homeTiles .tile")].some(tile => tile.textContent.includes("ترتیبات"));
      document.querySelector("#psDefault_1").value = "279";
      await window.saveProductSettings(1, "500ml");
      const belowFloorBlocked = updates.length === 0;
      document.querySelector("#psDefault_1").value = "300";
      await window.saveProductSettings(1, "500ml");
      const standardPriceSaved = updates.length === 1 && updates[0].values.default_rate === 300 &&
        !Object.prototype.hasOwnProperty.call(updates[0].values, "special_100_rate");
      mockData.product_settings[0].default_rate = 300;
      await window.salesModule();

      const initialPrice = document.querySelector("#saleUnitPrice").value;
      document.querySelector("#saleQty").value = "100";
      document.querySelector("#saleUnitPrice").value = "290";
      window.salePricePreview(false);
      const enteredPrice = document.querySelector("#saleUnitPrice").value;
      document.querySelector("#saleQty").value = "99";
      window.salePricePreview(false);
      const retainedPriceAfterQuantityChange = document.querySelector("#saleUnitPrice").value;

      document.querySelector("#saleType").value = "6L";
      window.salePricePreview(true);
      const sixLiterPriceStartsBlank = document.querySelector("#saleUnitPrice").value === "";
      const sixLiterDisabled = document.querySelector("#saleUnitPrice").disabled;
      const sixLiterMinAttribute = document.querySelector("#saleUnitPrice").min;
      document.querySelector("#saleQty").value = "1";
      document.querySelector("#saleUnitPrice").value = "54.99";
      window.salePricePreview(false);
      await window.saveSale();
      const initialZeroStockSummary = document.querySelector("#saleStockSummary")?.textContent || "";
      const sixLiterZeroStockBlocked = saleRpcCalls === 0 &&
        (document.querySelector("#moduleMsg")?.textContent || "").includes("پہلے پیداوار درج کریں");
      await window.refreshSaleStockSummary();
      await window.saveSale();
      const sixLiterFlexiblePriceAccepted = saleRpcCalls === 1 &&
        saleRpcArguments[0]?.name === "record_product_sale_for_store" &&
        saleRpcArguments[0]?.args?.p_unit_price === 54.99 &&
        saleRpcArguments[0]?.args?.p_price_reason === null;
      document.querySelector("#saleQty").value = "1";
      document.querySelector("#saleUnitPrice").value = "55";
      await window.saveSale();
      const sixLiterOtherPriceAccepted = saleRpcCalls >= 2;
      document.querySelector("#saleUnitPrice").value = "60";
      window.salePricePreview(false);
      const sixLiterCustomPrice = document.querySelector("#saleUnitPrice").value;
      return {
        rendered,
        nativeSettingsLayout,
        settingsTileRemoved,
        sixLiterSettingsNoFloor,
        belowFloorBlocked,
        specialControlAbsent: !document.querySelector("#psSpecial_1"),
        standardPriceSaved,
        saved: updates.length === 1 && updates[0].table === "product_settings",
        savedDefault: updates[0]?.values?.default_rate,
        initialPrice,
        enteredPrice,
        retainedPriceAfterQuantityChange,
        sixLiterPriceStartsBlank,
        sixLiterDisabled,
        sixLiterMinAttribute,
        initialZeroStockSummary,
        sixLiterZeroStockBlocked,
        sixLiterFlexiblePriceAccepted,
        sixLiterOtherPriceAccepted,
        saleStockSummary: document.querySelector("#saleStockSummary")?.textContent || "",
        saleSelectedStock: document.querySelector("#saleSelectedStock")?.textContent || "",
        sixLiterSaleMessage: document.querySelector("#moduleMsg")?.textContent || "",
        sixLiterSaleDate: document.querySelector("#saleDate")?.value || "",
        sixLiterCustomPrice
      };
    });
    console.log("6L flexible-price diagnostics:", JSON.stringify(settingsResult));
    if (!settingsResult.rendered) failures.push("Admin settings price controls did not render");
    if (!settingsResult.nativeSettingsLayout || !settingsResult.settingsTileRemoved) failures.push("Settings must use one native app destination with grouped sections and no duplicate module tile");
    if (!settingsResult.sixLiterSettingsNoFloor) failures.push("6L settings must state that the admin enters the actual per-bottle price without a fixed minimum");
    if (!settingsResult.belowFloorBlocked) failures.push("Admin settings allowed a carton price below Rs.280");
    if (!settingsResult.specialControlAbsent || !settingsResult.standardPriceSaved) {
      failures.push("Admin settings must not expose or save a 100-carton special price");
    }
    if (!settingsResult.saved || settingsResult.savedDefault !== 300) {
      failures.push("Admin settings did not save the standard price correctly");
    }
    if (settingsResult.initialPrice !== "") failures.push("Sale price must start blank so the admin enters the actual transaction price");
    if (settingsResult.enteredPrice !== "290" || settingsResult.retainedPriceAfterQuantityChange !== "290") {
      failures.push("Changing carton quantity must not overwrite the manually entered sale price");
    }
    if (!settingsResult.sixLiterPriceStartsBlank || settingsResult.sixLiterDisabled ||
        settingsResult.sixLiterMinAttribute !== "1" ||
        !settingsResult.initialZeroStockSummary.includes("6L: 0") ||
        !settingsResult.sixLiterZeroStockBlocked ||
        !settingsResult.sixLiterFlexiblePriceAccepted ||
        !settingsResult.sixLiterOtherPriceAccepted ||
        !settingsResult.sixLiterSaleMessage.includes("سیل محفوظ ہوگئی") || settingsResult.sixLiterCustomPrice !== "60" ||
        !settingsResult.saleStockSummary.includes("6L: 100") ||
        !settingsResult.saleSelectedStock.includes("100 بوتل")) {
      failures.push("6L admin-entered prices below Rs.55 must save without a reason while stock validation and carton pricing remain intact");
    }

    const monthlyAccountResult = await page.evaluate(async () => {
      const originalDb = window.db, originalConfirm = window.confirm;
      const originalLoadTodaySummary = window.loadTodaySummary, originalRunReport = window.runReport;
      const originalMonthlySelectedMonth = monthlyUnregisteredSelectedMonth;
      const tables = {
        unregistered_monthly_customers: [
          { id: 5, name: "Monthly Account Test", mobile: "03001234567", address: "Test address", start_date: "2026-11-01", is_active: true, created_at: "2026-11-01T00:00:00Z" }
        ],
        unassigned_19l_deliveries: [
          { id: 11, monthly_customer_id: 5, customer_classification: "monthly", delivery_date: "2026-11-20", bottles_delivered: 20, empty_bottles_returned: 20, damaged_caps: 0, performed_by_owner: true, worker_id: null, details: "Smoke test monthly delivery" },
          { id: 12, monthly_customer_id: null, customer_classification: "one_time", delivery_date: "2026-11-21", bottles_delivered: 2, empty_bottles_returned: 0, damaged_caps: 0, performed_by_owner: true, worker_id: null, details: "Temporary Only" },
          { id: 13, monthly_customer_id: null, customer_classification: "monthly_pending_review", delivery_date: "2026-11-22", bottles_delivered: 1, empty_bottles_returned: 0, damaged_caps: 0, performed_by_owner: true, worker_id: null, details: "Pending Review" },
          { id: 14, monthly_customer_id: null, customer_classification: "one_time", delivery_date: "2026-11-23", bottles_delivered: 1, empty_bottles_returned: 0, damaged_caps: 0, performed_by_owner: true, worker_id: null, details: "Pending Temporary" }
        ],
        unassigned_19l_delivery_collections: [
          { id: 1, delivery_id: 12, amount: 200, received_date: "2026-11-21", payment_method: "cash" }
        ],
        unregistered_monthly_bills: []
      };
      const rpcCalls = [], queryLog = [], receiptRows = [];
      window.db = {
        from(table) {
          const chain = {
            rangeValues: null, filters: [],
            select() { return chain; }, eq(key, value) { chain.filters.push([key, value]); return chain; }, order() { return chain; },
            contains() { return chain; }, range(from, to) { chain.rangeValues = [from, to]; return chain; },
            in(key, values) { chain.inFilter = [key, values]; return chain; }, is(key, value) { chain.filters.push([key, value]); return chain; }, limit() { return chain; }, update() { return chain; },
            then(resolve, reject) {
              queryLog.push({ table, filters: chain.filters.slice(), inFilter: chain.inFilter ? [chain.inFilter[0], chain.inFilter[1].slice()] : null });
              let data = tables[table] || [];
              if (chain.filters.length) data = data.filter(row => chain.filters.every(([key, value]) => row[key] === value));
              if (chain.inFilter) data = data.filter(row => chain.inFilter[1].includes(row[chain.inFilter[0]]));
              if (chain.rangeValues) data = data.slice(chain.rangeValues[0], chain.rangeValues[1] + 1);
              return Promise.resolve({ data, error: null }).then(resolve, reject);
            }
          };
          return chain;
        },
        async rpc(name, args) {
          rpcCalls.push({ name, args });
          if (name === "create_unregistered_monthly_customer") {
            tables.unregistered_monthly_customers.push({ id: 6, name: args.p_name, mobile: args.p_mobile,
              address: args.p_address, start_date: args.p_start_date, is_active: true, created_at: "2026-11-22T00:00:00Z" });
            return { data: { id: 6, already_saved: false }, error: null };
          }
          if (name === "record_unregistered_monthly_customer_collection") {
            receiptRows.push({ id: 1, received_date: args.p_received_date, amount: args.p_amount,
              payment_method: args.p_payment_method, receipt_label: "رسید نمبر: #1", receipt_type: "monthly" });
            return { data: { id: 1, receipt_amount: args.p_amount, remaining_due: 500, already_saved: false }, error: null };
          }
          if (name === "list_unregistered_monthly_customer_receipts") {
            return { data: args.p_customer_id === 5 ? receiptRows.slice() : [], error: null };
          }
          return { data: null, error: { message: "Unexpected RPC: " + name } };
        }
      };
      window.confirm = () => true; window.loadTodaySummary = async () => {}; window.runReport = async () => {};
      try {
        monthlyUnregisteredSelectedMonth = "2026-11";
        document.querySelector("#moduleBody").insertAdjacentHTML("beforeend",
          '<select id="customerAccountType"><option value="registered">رجسٹرڈ</option><option value="monthly">ماہانہ</option></select>' +
          '<div id="registeredAccountInfo"></div><div id="monthlyAccountCreateFields" class="hidden">' +
          '<input id="newMonthlyName"><input id="newMonthlyMobile"><input id="newMonthlyAddress"><input id="newMonthlyStartDate" type="date"><button id="newMonthlyCreateButton"></button></div>');
        window.handleCustomerAccountTypeChange();
        const registeredSignupExplained = !document.querySelector("#registeredAccountInfo").classList.contains("hidden") &&
          document.querySelector("#monthlyAccountCreateFields").classList.contains("hidden");
        document.querySelector("#customerAccountType").value = "monthly"; window.handleCustomerAccountTypeChange();
        const monthlyFieldsShown = !document.querySelector("#monthlyAccountCreateFields").classList.contains("hidden") &&
          document.querySelector("#registeredAccountInfo").classList.contains("hidden");
        document.querySelector("#newMonthlyName").value = "Second Monthly Account";
        document.querySelector("#newMonthlyMobile").value = "03001234568";
        document.querySelector("#newMonthlyAddress").value = "Second address";
        document.querySelector("#newMonthlyStartDate").value = "2026-11-01";
        await window.createMonthlyCustomerFromCustomerModule();
        const customerCreated = rpcCalls.some(call => call.name === "create_unregistered_monthly_customer" &&
          call.args.p_name === "Second Monthly Account" && call.args.p_start_date === "2026-11-01");
        await window.monthlyUnregisteredModule();
        const initialAccountHidden = !document.querySelector("#umLedger").textContent.includes("Monthly Account Test") &&
          document.querySelector("#umCollectionCard").classList.contains("hidden") &&
          document.querySelector("#umStatementCard").classList.contains("hidden");
        const newAccountCreationRedirect = document.querySelector("#umCustomerEditCard")?.classList.contains("hidden") &&
          document.querySelector("#moduleBody").textContent.includes("گاہکوں کے مرکزی صفحے");
        document.querySelector("#umCustomerSelect").value = "5";
        monthlyUnregisteredSelectedCustomerId = 5;
        await window.loadMonthlyUnregisteredLedger();
        const selectedAccountVisible = document.querySelector("#umLedger").textContent.includes("Monthly Account Test");
        const selectedCustomerIsolation = !document.querySelector("#umLedger").textContent.includes("Second Monthly Account");
        const monthlyDeliveryQueries = queryLog.filter(q => q.table === "unassigned_19l_deliveries" && q.filters.some(([key,value]) => key === "customer_classification" && value === "monthly"));
        const monthlyBillQueries = queryLog.filter(q => q.table === "unregistered_monthly_bills");
        const noPerDeliveryCollectionQuery = !queryLog.some(q => q.table === "unassigned_19l_delivery_collections");
        const selectedCustomerDataScoped = monthlyDeliveryQueries.length > 0 && monthlyDeliveryQueries.every(q => q.filters.some(([key,value]) => key === "monthly_customer_id" && value === 5)) &&
          monthlyBillQueries.length > 0 && monthlyBillQueries.every(q => q.filters.some(([key,value]) => key === "customer_id" && value === 5)) &&
          noPerDeliveryCollectionQuery &&
          rpcCalls.some(call => call.name === "list_unregistered_monthly_customer_receipts" && call.args.p_customer_id === 5);
        const collectionCardVisible = !document.querySelector("#umCollectionCard").classList.contains("hidden") &&
          document.querySelector("#umCollectionAmount") !== null && document.querySelector("#umCollectionBottles") === null;
        const monthlyBillVisible = document.querySelector("#umLedger").textContent.includes("کل قابل ادائیگی") &&
          document.querySelector("#umLedger").textContent.includes("اختتامی بقایا") &&
          document.querySelector("#umStatementMonth")?.value === "2026-11";
        const monthlyAccountActionVisible = document.querySelector("#umActive-5") !== null;
        document.querySelector("#moduleBody").insertAdjacentHTML("beforeend", '<div id="u19History"></div>');
        await window.loadUnassigned19lHistory();
        const unifiedHistoryText = document.querySelector("#u19History")?.textContent || "";
        const unifiedHistoryTemporaryOnly = unifiedHistoryText.includes("Temporary Only") &&
          unifiedHistoryText.includes("مکمل وصول") &&
          unifiedHistoryText.includes("Pending Temporary") &&
          unifiedHistoryText.includes("بقایا") &&
          !unifiedHistoryText.includes("Monthly Account Test") && !unifiedHistoryText.includes("Pending Review");
        window.fillMonthlyUnregisteredFullDue();
        const fullDuePrefilled = document.querySelector("#umCollectionAmount").value === "2000.00";
        document.querySelector("#umCollectionAmount").value = "1500";
        const partialTotalAmountEntered = document.querySelector("#umCollectionAmount").value === "1500";
        document.querySelector("#umCollectionDate").value = "2026-11-22";
        document.querySelector("#umCollectionMethod").value = "cash";
        await window.saveMonthlyUnregisteredCollection();
        const collectionCall = rpcCalls.find(call => call.name === "record_unregistered_monthly_customer_collection");
        const remainingBalanceShown = document.querySelector("#umLedger").textContent.includes("500");
        const oneTotalReceiptShown = document.querySelector("#umLedger").textContent.includes("Rs. 1,500") &&
          document.querySelector("#umLedger").textContent.includes("رسید نمبر: #1") &&
          !document.querySelector("#umLedger").textContent.includes("متعلقہ سپلائی") &&
          !document.querySelector("#umLedger").textContent.includes("وصول: Rs.");
        return {
          initialAccountHidden, newAccountCreationRedirect, registeredSignupExplained, monthlyFieldsShown, customerCreated,
          selectedAccountVisible, selectedCustomerIsolation, selectedCustomerDataScoped, collectionCardVisible, monthlyBillVisible, monthlyAccountActionVisible,
          unifiedHistoryTemporaryOnly,
          fullDuePrefilled, partialTotalAmountEntered,
          collectionUsesCustomerAndActualDate: collectionCall?.args?.p_customer_id === 5 &&
            collectionCall?.args?.p_received_date === "2026-11-22" && collectionCall?.args?.p_amount === 1500 &&
            collectionCall?.args?.p_payment_method === "cash",
          remainingBalanceShown, oneTotalReceiptShown, noPerDeliveryCollectionQuery,
          monthlyCollectionsStayInSelectedAccount: document.querySelector("#umLedger").textContent.includes("Monthly Account Test") &&
            !document.querySelector("#umLedger").textContent.includes("Second Monthly Account")
        };
      } finally {
        window.db = originalDb; window.confirm = originalConfirm;
        window.loadTodaySummary = originalLoadTodaySummary; window.runReport = originalRunReport;
        monthlyUnregisteredSelectedMonth = originalMonthlySelectedMonth;
      }
    });
    console.log("Monthly total-receipt test details: " + JSON.stringify(monthlyAccountResult));
    if (!monthlyAccountResult.initialAccountHidden || !monthlyAccountResult.newAccountCreationRedirect ||
        !monthlyAccountResult.registeredSignupExplained || !monthlyAccountResult.monthlyFieldsShown ||
        !monthlyAccountResult.customerCreated || !monthlyAccountResult.selectedAccountVisible ||
        !monthlyAccountResult.selectedCustomerIsolation || !monthlyAccountResult.selectedCustomerDataScoped || !monthlyAccountResult.collectionCardVisible ||
        !monthlyAccountResult.monthlyBillVisible || !monthlyAccountResult.monthlyAccountActionVisible ||
        !monthlyAccountResult.fullDuePrefilled || !monthlyAccountResult.partialTotalAmountEntered ||
        !monthlyAccountResult.collectionUsesCustomerAndActualDate || !monthlyAccountResult.remainingBalanceShown || !monthlyAccountResult.oneTotalReceiptShown || !monthlyAccountResult.noPerDeliveryCollectionQuery ||
        !monthlyAccountResult.monthlyCollectionsStayInSelectedAccount || !monthlyAccountResult.unifiedHistoryTemporaryOnly) {
      failures.push("Monthly customer-first statement or total-amount partial receipt workflow is not functioning correctly");
    }
    const ownerWithdrawalResult = await page.evaluate(async () => {
      const originalDb = window.db;
      const originalConfirm = window.confirm;
      const rows = [
        { id: 1, entry_date: "2026-11-15", counterparty: "M. Muzamil Mughal", amount: 50, category: "ذاتی", payment_method: "cash", withdrawal_source: "counter_cash" },
        { id: 2, entry_date: "2026-11-17", counterparty: "M. Rafi Mughal", amount: 50, category: "پرانا", payment_method: "cash", withdrawal_source: "counter_cash" },
        { id: 3, entry_date: "2026-11-17", counterparty: "M.Taqi Mughal", amount: 1040, category: "ذاتی", payment_method: "cash", withdrawal_source: "counter_cash" },
        { id: 4, entry_date: "2026-11-15", counterparty: "M.Usama Mughal", amount: 200, category: "ذاتی", payment_method: "cash", withdrawal_source: null }
      ];
      window.db = {
        from(table) {
          const chain = {
            select() { return chain; },
            eq() { return chain; },
            gte() { return chain; },
            lte() { return chain; },
            order() { return chain; },
            then(resolve, reject) {
              return Promise.resolve({ data: table === "business_finance_ledger" ? rows : [], error: null }).then(resolve, reject);
            }
          };
          return chain;
        }
      };
      window.confirm = () => true;
      try {
        await window.ownerWithdrawalsModule();
        const summary = document.querySelector("#ownerWithdrawalSummary")?.textContent || "";
        const history = document.querySelector("#ownerWithdrawalHistory")?.textContent || "";
        return {
          ownerCards: document.querySelectorAll("#ownerWithdrawalSummary .owner-recipient-card").length,
          legacyTotalShown: summary.includes("چار مقررہ وصول کنندگان کے علاوہ پرانا ریکارڈ"),
          legacyNamePreservedInHistory: history.includes("M. Rafi Mughal"),
          rafiIncludedAsRecipientCard: summary.includes("M. Rafi Mughal"),
          unclassifiedSourceShown: summary.includes("ماخذ درج نہیں")
        };
      } finally {
        window.db = originalDb;
        window.confirm = originalConfirm;
      }
    });
    if (ownerWithdrawalResult.ownerCards !== 4 || !ownerWithdrawalResult.legacyTotalShown ||
        !ownerWithdrawalResult.legacyNamePreservedInHistory ||
        !ownerWithdrawalResult.rafiIncludedAsRecipientCard ||
        !ownerWithdrawalResult.unclassifiedSourceShown) {
      failures.push("Owner withdrawal summary must show only three permanent owners while preserving legacy records and unknown sources");
    }

    const labelResult = await page.evaluate(() => {
      const body = document.querySelector("#moduleBody");
      body.innerHTML = '<div><input id="rawPurchaseQty" type="number" placeholder="مقدار"></div>' +
        '<div><select id="tankEntryKind"><option>خریداری</option></select></div>' +
        '<div><input id="psDefault_3" type="number"></div>' +
        '<label><input id="labelTestCheckbox" type="checkbox"> چیک باکس</label>';
      if (typeof window.enhanceModuleControls !== "function") return { helper: false };
      window.enhanceModuleControls(body);
      window.enhanceModuleControls(body);
      const getLabel = id => body.querySelector('label[for="' + id + '"]')?.textContent?.trim() || "";
      return {
        helper: true,
        raw: getLabel("rawPurchaseQty"),
        tank: getLabel("tankEntryKind"),
        price: getLabel("psDefault_3"),
        rawLabelCount: body.querySelectorAll('label[for="rawPurchaseQty"]').length,
        tankLabelCount: body.querySelectorAll('label[for="tankEntryKind"]').length,
        checkboxWrapped: Boolean(body.querySelector("#labelTestCheckbox")?.closest("label"))
      };
    });
    if (!labelResult.helper) failures.push("Admin field-label helper is unavailable");
    if (!labelResult.raw.includes("مقدار")) failures.push("Raw-material quantity field label is missing");
    if (!labelResult.tank.includes("اندراج کی قسم")) failures.push("Tanker entry type label is missing");
    if (!labelResult.price.includes("معمول کی فی یونٹ قیمت")) failures.push("Dynamic product price label is missing");
    if (labelResult.rawLabelCount !== 1 || labelResult.tankLabelCount !== 1) failures.push("Admin field labels are duplicated");
    if (!labelResult.checkboxWrapped) failures.push("Existing checkbox label was changed unexpectedly");

    const feedbackResult = await page.evaluate(async () => {
      let nativeAlertCount = 0;
      const originalAlert = window.alert;
      window.alert = () => { nativeAlertCount++; };
      window.shareCustomerMessage("invalid", "test", "sms");
      const testOnlyContactActionsRemoved =
        typeof window.shareCustomerTestWhatsApp === "undefined" &&
        typeof window.shareCustomerTestSMS === "undefined" &&
        !document.querySelector("#customerFullAccount button[onclick*='shareCustomerTest']");
      window.shareCurrentBill("sms");
      window.shareCurrentDelivery("sms");
      await window.installMughalApp();
      const result = {
        nativeAlertCount,
        testOnlyContactActionsRemoved,
        moduleMessage: document.querySelector("#moduleMsg")?.textContent || "",
        toast: document.querySelector("#appToast")?.textContent || "",
        toastAccessible: document.querySelector("#appToast")?.getAttribute("aria-live") === "polite"
      };
      window.alert = originalAlert;
      return result;
    });
    if (feedbackResult.nativeAlertCount !== 0) failures.push("Business feedback still opens blocking native alerts");
    if (!feedbackResult.testOnlyContactActionsRemoved) failures.push("Test-only customer contact actions are still exposed");
    if (!feedbackResult.moduleMessage.includes("پہلے ڈلیوری محفوظ کریں")) failures.push("Delivery validation feedback is not shown in the app");
    if (!feedbackResult.toast.includes("Chrome مینو") && !feedbackResult.toast.includes("انسٹال")) failures.push("PWA install guidance toast is missing");
    if (!feedbackResult.toastAccessible) failures.push("PWA install toast is not announced accessibly");

    const customerStatusResult = await page.evaluate(() => {
      const body = document.querySelector("#moduleBody");
      body.innerHTML = '<input id="customerSearch"><div id="moduleTable"></div><div id="pendingCustomers"></div>';
      const previousCustomers = customerList;
      customerList = [
        { id: 901, name: "Pending Example", customer_code: "C901", mobile: "03000000001", is_active: false, approved_at: null },
        { id: 902, name: "Disabled Example", customer_code: "C902", mobile: "03000000002", is_active: false, approved_at: "2026-11-01T10:00:00Z" },
        { id: 903, name: "Active Example", customer_code: "C903", mobile: "03000000003", is_active: true, approved_at: "2026-11-02T10:00:00Z" }
      ];
      renderPendingCustomers();
      renderCustomers();
      const pendingRows = document.querySelectorAll("#pendingCustomers tr").length;
      const tableText = document.querySelector("#moduleTable")?.textContent || "";
      const pendingText = document.querySelector("#pendingCustomers")?.textContent || "";
      const result = {
        pendingRows,
        pendingOnly: pendingText.includes("Pending Example") && !pendingText.includes("Disabled Example"),
        pendingLabel: customerStatusLabel(customerList[0]),
        disabledLabel: customerStatusLabel(customerList[1]),
        activeLabel: customerStatusLabel(customerList[2]),
        approvalAction: tableText.includes("منظوری دیں"),
        reactivateAction: tableText.includes("دوبارہ فعال کریں"),
        deactivateAction: tableText.includes("غیر فعال کریں")
      };
      customerList = previousCustomers;
      return result;
    });
    if (customerStatusResult.pendingRows !== 2 || !customerStatusResult.pendingOnly) failures.push("Deactivated customers are incorrectly shown in the pending-approval list");
    if (customerStatusResult.pendingLabel !== "منظوری کے منتظر" ||
        customerStatusResult.disabledLabel !== "غیر فعال" ||
        customerStatusResult.activeLabel !== "فعال") {
      failures.push("Customer account status labels do not distinguish pending, disabled and active states");
    }
    if (!customerStatusResult.approvalAction || !customerStatusResult.reactivateAction || !customerStatusResult.deactivateAction) {
      failures.push("Customer access actions do not match the account approval state");
    }

    const capBalanceResult = await page.evaluate(async () => {
      const root = document.querySelector("#moduleBody");
      root.innerHTML = '<div id="rawStockBalance"></div><div id="moduleTable"></div>';
      const originalFetchAll = window.financeFetchAll;
      window.financeFetchAll = async (table) => {
        if (table === "raw_material_purchases") return [
          { record_type: "opening_stock", material_type: "cap_19l", purchase_date: "2026-11-10", quantity: 11, unit: "piece", total_amount: 11, supplier: null }
        ];
        if (table === "production") return [];
        if (table === "customer_19l_deliveries") return [
          { delivery_date: "2026-11-10", bottles_delivered: 10, successful_bottles: 8, damaged_caps: 1 }
        ];
        if (table === "unassigned_19l_deliveries") return [
          { delivery_date: "2026-11-10", bottles_delivered: 5, damaged_caps: 2 }
        ];
        return [];
      };
      await loadRawMaterialPurchases();
      const text = document.querySelector("#rawStockBalance")?.textContent || "";
      window.financeFetchAll = originalFetchAll;
      return { text, hasEightCapsRemaining: /19L ڈھکن[\s\S]*?باقی:\s*8 عدد/.test(text) };
    });
    if (!capBalanceResult.hasEightCapsRemaining) failures.push("19L cap stock must deduct only damaged caps from customer and unassigned deliveries, never delivered bottle count");

    const inactiveBillingResult = await page.evaluate(() => {
      const active = { is_active: true, approved_at: "2026-11-01T00:00:00Z" };
      const inactiveApproved = { is_active: false, approved_at: "2026-11-01T00:00:00Z" };
      const pending = { is_active: false, approved_at: null };
      return {
        activeBillable: isBillableCustomer(active),
        inactiveBillable: isBillableCustomer(inactiveApproved),
        pendingBillable: isBillableCustomer(pending),
        activeCanReceiveNotice: customerCanReceiveAppNotice(active),
        inactiveCanReceiveNotice: customerCanReceiveAppNotice(inactiveApproved),
        inactiveOptionLabel: customerOptions([inactiveApproved]).includes("غیر فعال (سابقہ حساب)")
      };
    });
    if (!inactiveBillingResult.activeBillable || !inactiveBillingResult.inactiveBillable || inactiveBillingResult.pendingBillable) {
      failures.push("Billing eligibility does not include active and previously approved customers while excluding pending signups");
    }
    if (!inactiveBillingResult.activeCanReceiveNotice || inactiveBillingResult.inactiveCanReceiveNotice) {
      failures.push("Inactive customers are not correctly excluded from automatic app notifications");
    }
    if (!inactiveBillingResult.inactiveOptionLabel) failures.push("Inactive customer billing option is not clearly labeled");

    const finishedOpeningResult = await page.evaluate(() => ({
      firstEntry: canUpdateFinishedOpeningStock(null, "2026-11-11"),
      sameDateCorrection: canUpdateFinishedOpeningStock({ id: 1, entry_date: "2026-11-11" }, "2026-11-11"),
      differentDateRejected: !canUpdateFinishedOpeningStock({ id: 1, entry_date: "2026-11-10" }, "2026-11-11")
    }));
    if (!finishedOpeningResult.firstEntry || !finishedOpeningResult.sameDateCorrection || !finishedOpeningResult.differentDateRejected) {
      failures.push("Finished-goods opening stock can be duplicated across different dates");
    }

    const workerStatusResult = await page.evaluate(() => {
      const active = { is_active: true };
      const inactive = { is_active: false };
      return {
        activeLabel: workerStatusLabel(active),
        inactiveLabel: workerStatusLabel(inactive),
        deactivateAction: workerStatusActionLabel(active),
        reactivateAction: workerStatusActionLabel(inactive),
        statusToggleAvailable: typeof toggleWorkerStatus === "function"
      };
    });
    if (workerStatusResult.activeLabel !== "فعال" ||
        workerStatusResult.inactiveLabel !== "غیر فعال" ||
        workerStatusResult.deactivateAction !== "غیر فعال کریں" ||
        workerStatusResult.reactivateAction !== "دوبارہ فعال کریں" ||
        !workerStatusResult.statusToggleAvailable) {
      failures.push("Worker active/inactive status controls are not wired correctly");
    }

    const financePaymentValidation = await page.evaluate(() => ({
      capitalRequiresMethod: !isValidFinanceEntryPaymentMethod("capital_in", ""),
      capitalAcceptsCash: isValidFinanceEntryPaymentMethod("capital_in", "نقد"),
      inventoryLossCanOmitMethod: isValidFinanceEntryPaymentMethod("inventory_loss", ""),
      ownerWithdrawalAcceptsCash: isValidFinanceEntryPaymentMethod("owner_withdrawal", "cash"),
      loanTypesBlocked: !ALLOWED_FINANCE_ENTRY_TYPES.has("loan_given") && !ALLOWED_FINANCE_ENTRY_TYPES.has("loan_received"),
      interestTypesBlocked: !ALLOWED_FINANCE_ENTRY_TYPES.has("interest_income") && !ALLOWED_FINANCE_ENTRY_TYPES.has("interest_expense")
    }));
    if (!financePaymentValidation.capitalRequiresMethod ||
        !financePaymentValidation.capitalAcceptsCash ||
        !financePaymentValidation.inventoryLossCanOmitMethod ||
        !financePaymentValidation.ownerWithdrawalAcceptsCash ||
        !financePaymentValidation.loanTypesBlocked ||
        !financePaymentValidation.interestTypesBlocked) {
      failures.push("Finance entries do not enforce the approved capital-only and inventory-loss rules");
    }

    const serviceWorkerCacheResult = await page.evaluate(async () => {
      const response = await fetch("./SW.js", { cache: "no-store" });
      const source = await response.text();
      return {
        fetchAvailable: response.ok,
        shellOnly: source.includes("APP_SHELL_PATHS.has(url.pathname)"),
        queryExcluded: source.includes("isShellAsset && !url.search"),
        cacheCleanupScoped: source.includes('key.startsWith("mughals-pure-water-")'),
        notificationUsesAppBase: source.includes('new URL("./", self.location.href)'),
        notificationScopeChecked: source.includes("clientUrl.pathname.startsWith(appBase.pathname)"),
        oldBroadCacheRemoved: !source.includes("cache.put(request,copy)")
      };
    });
    if (!serviceWorkerCacheResult.fetchAvailable ||
        !serviceWorkerCacheResult.shellOnly ||
        !serviceWorkerCacheResult.queryExcluded ||
        !serviceWorkerCacheResult.cacheCleanupScoped ||
        !serviceWorkerCacheResult.notificationUsesAppBase ||
        !serviceWorkerCacheResult.notificationScopeChecked ||
        !serviceWorkerCacheResult.oldBroadCacheRemoved) {
      failures.push("Service worker cache is not restricted to static shell assets and this app's own cache namespace");
    }

    const ownerMonthDateRange = await page.evaluate(() => {
      const source = document.documentElement.innerHTML;
      const start = source.indexOf("async function loadOwnerWithdrawals()");
      const end = source.indexOf("\n}", start);
      const body = source.slice(start, end > start ? end : start + 1800);
      return {
        usesLocalMonthRange: body.includes("monthDateRange(month).end"),
        avoidsUtcDayShift: !body.includes("toISOString().slice(0,10)")
      };
    });
    if (!ownerMonthDateRange.usesLocalMonthRange || !ownerMonthDateRange.avoidsUtcDayShift) {
      failures.push("Owner withdrawal monthly history must use the app's local month range, not UTC ISO date conversion");
    }

    await page.close();
  }

  // Exercise the actual admin shell at narrow phones, tablets and desktop widths.
  for (const viewport of [
    { width: 320, height: 720 },
    { width: 360, height: 800 },
    { width: 430, height: 932 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 }
  ]) {
    const auditPage = await browser.newPage({ viewport });
    auditPage.on("pageerror", error => failures.push(`admin ${viewport.width}px page error: ${error.message}`));
    await auditPage.route("https://cdn.jsdelivr.net/**", route =>
      route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: "window.supabase = { createClient: () => ({}) };"
      })
    );
    await auditPage.goto("http://localhost:4173/index.html", { waitUntil: "load" });
    await auditPage.evaluate(() => {
      user = { id: "responsive-audit-admin", email: "audit@example.test" };
      myCustomer = null;
      document.querySelector("#app").classList.remove("hidden");
      setPortalMode("admin");
      document.querySelector("#adminPanel").classList.remove("hidden");
      document.querySelector("#dashboard").classList.remove("hidden");
      document.querySelector("#module").classList.add("hidden");
      setAdminView("home");
    });
    const homeLayout = await auditPage.evaluate(() => {
      const rect = element => {
        const r = element.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      const nav = document.querySelector("#adminBottomNav");
      const home = nav?.querySelector('[data-admin-tab="home"]');
      const modules = nav?.querySelector('[data-admin-tab="modules"]');
      const quick = [...document.querySelectorAll(".mpw-home-actions button")];
      return {
        viewport: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        dashboard: rect(document.querySelector("#dashboard")),
        navVisible: !!nav && getComputedStyle(nav).display !== "none",
        homeButton: home ? rect(home) : null,
        modulesButton: modules ? rect(modules) : null,
        navTargetsAtLeast48: [...(nav?.querySelectorAll("button") || [])].every(button => rect(button).height >= 48),
        quickActionsAtLeast48: quick.length === 6 && quick.every(button => rect(button).height >= 48),
        quickActionsInsideViewport: quick.every(button => rect(button).left >= -1 && rect(button).right <= innerWidth + 1)
      };
    });
    if (homeLayout.documentWidth > viewport.width + 1) failures.push(`Admin Home has horizontal overflow at ${viewport.width}px: ${JSON.stringify(homeLayout)}`);
    if (!homeLayout.navVisible || !homeLayout.navTargetsAtLeast48) failures.push(`Admin bottom navigation is missing or has undersized touch targets at ${viewport.width}px`);
    if (!homeLayout.homeButton || !homeLayout.modulesButton || homeLayout.homeButton.left <= homeLayout.modulesButton.left) failures.push(`Home is not the right-most bottom navigation item at ${viewport.width}px`);
    if (!homeLayout.quickActionsAtLeast48 || !homeLayout.quickActionsInsideViewport) failures.push(`Dashboard quick actions are too small or clipped at ${viewport.width}px`);

    await auditPage.evaluate(() => {
      setAdminView("modules");
      document.querySelector("#dashboard").classList.add("hidden");
      document.querySelector("#module").classList.add("hidden");
      document.querySelector("#homeTiles").classList.remove("hidden");
      filterAdminModules("all");
      window.scrollTo(0, 650);
    });
    await auditPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const moduleLayout = await auditPage.evaluate(() => {
      const tiles = [...document.querySelectorAll("#homeTiles .tile")];
      const rect = element => {
        const r = element.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      const search = document.querySelector("#homeTiles .admin-command-search");
      const filters = document.querySelector("#homeTiles .admin-module-filter");
      const icons = tiles.map(tile => getComputedStyle(tile, "::before").content);
      return {
        viewport: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        visibleTiles: tiles.filter(tile => !tile.hidden && tile.style.display !== "none").length,
        tileCount: tiles.length,
        tilesInsideViewport: tiles.every(tile => rect(tile).left >= -1 && rect(tile).right <= innerWidth + 1),
        allTilesHaveIcons: icons.length === 23 && icons.every(icon => icon && icon !== "none" && icon !== '""'),
        filterTargetsAtLeast48: [...(filters?.querySelectorAll("button") || [])].every(button => rect(button).height >= 48),
        searchRect: search ? rect(search) : null,
        filterRect: filters ? rect(filters) : null,
        stickyRowsDoNotOverlap: !!search && !!filters && rect(filters).top >= rect(search).bottom - 1
      };
    });
    if (moduleLayout.documentWidth > viewport.width + 1) failures.push(`Admin Modules has horizontal overflow at ${viewport.width}px: ${JSON.stringify(moduleLayout)}`);
    if (moduleLayout.tileCount !== 23 || moduleLayout.visibleTiles !== 23 || !moduleLayout.tilesInsideViewport) failures.push(`Admin module tiles are missing or clipped at ${viewport.width}px: ${JSON.stringify(moduleLayout)}`);
    if (!moduleLayout.allTilesHaveIcons) failures.push(`One or more admin module tiles have no route-specific icon at ${viewport.width}px`);
    if (!moduleLayout.filterTargetsAtLeast48) failures.push(`Admin module filter touch targets are below 48px at ${viewport.width}px`);
    if (!moduleLayout.stickyRowsDoNotOverlap) failures.push(`Admin module search and category filters overlap while scrolling at ${viewport.width}px: ${JSON.stringify(moduleLayout)}`);
    await auditPage.close();
  }

  // Render every admin tile against an empty, deterministic database response.
  // This catches module startup exceptions without reading or changing production data.
  const moduleAuditPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  moduleAuditPage.on("pageerror", error => failures.push(`module-render page error: ${error.message}`));
  await moduleAuditPage.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { configurable: true, get: () => false });
  });
  await moduleAuditPage.route("https://cdn.jsdelivr.net/**", route =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "window.supabase = { createClient: () => ({}) };"
    })
  );
  await moduleAuditPage.goto("http://localhost:4173/index.html", { waitUntil: "load" });
  const moduleRenderAudit = await moduleAuditPage.evaluate(async () => {
    const originalDb = db;
    const queriedTables = [];
    const calledRpcs = [];
    const makeQuery = table => {
      let query;
      query = new Proxy({}, {
        get(_target, property) {
          if (property === "then") {
            return (resolve, reject) => Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject);
          }
          if (property === "maybeSingle" || property === "single") {
            return async () => ({ data: null, error: null, count: 0 });
          }
          if (property === "select" || property === "insert" || property === "update" ||
              property === "delete" || property === "upsert" || property === "throwOnError") {
            return () => query;
          }
          if (property === "csv") return async () => "";
          return () => query;
        }
      });
      return query;
    };
    db = {
      from(table) {
        queriedTables.push(table);
        return makeQuery(table);
      },
      async rpc(name) {
        calledRpcs.push(name);
        return { data: name === "is_admin" || name === "is_assistant_admin", error: null };
      },
      auth: {
        async getUser() { return { data: { user: { id: "module-audit-admin", email: "audit@example.test" } }, error: null }; },
        async getSession() { return { data: { session: { user: { id: "module-audit-admin" } } }, error: null }; }
      },
      functions: { async invoke() { return { data: {}, error: null }; } }
    };
    user = { id: "module-audit-admin", email: "audit@example.test" };
    myCustomer = null;
    document.querySelector("#app").classList.remove("hidden");
    setPortalMode("admin");
    const routes = [...document.querySelectorAll("#homeTiles .tile")]
      .map(tile => (tile.getAttribute("onclick") || "").match(/openModule\('([^']+)'\)/)?.[1])
      .filter(Boolean);
    const results = [];
    for (const route of routes) {
      try {
        await openModule(route);
        const title = document.querySelector("#moduleTitle")?.textContent?.trim() || "";
        const bodyLength = (document.querySelector("#moduleBody")?.innerHTML || "").length +
          (document.querySelector("#moduleTable")?.innerHTML || "").length;
        const undersizedButtons=[...document.querySelectorAll("#moduleBody button,#moduleTable button")].filter(button=>button.getClientRects().length&&button.getBoundingClientRect().height<48).map(button=>button.textContent.trim().slice(0,60));
        results.push({ route, title, bodyLength, undersizedButtons, error: null });
      } catch (error) {
        results.push({ route, title: document.querySelector("#moduleTitle")?.textContent?.trim() || "",
          bodyLength: 0, undersizedButtons: [], error: error?.message || String(error) });
      }
    }
    const touchRoot=document.createElement("div");
    touchRoot.innerHTML='<div class="admin-command-search"><input></div>'+
      '<div class="admin-quick-results"><button>Quick result</button></div>'+
      '<div class="password-field"><input type="password"><button class="password-toggle">Eye</button></div>'+
      '<div class="copilot-composer"><textarea></textarea><button class="copilot-icon-button">Voice</button><button class="copilot-send-button">Send</button></div>'+
      '<button class="copilot-new-chat">New</button><button class="copilot-menu-button">Menu</button>'+
      '<div class="copilot-drawer-heading"><button>Close</button></div><button class="copilot-back-link">Back</button>'+
      '<div class="copilot-suggestions"><button>Suggestion</button></div><div class="copilot-draft-actions"><button>Draft</button></div>'+
      '<div class="customer-details-card"><details open><summary>Customer details</summary></details></div>'+
      '<div class="customer-hero"><button id="customerLogoutButton">Logout</button></div>'+
      '<div class="admin-module-filter"><button>Filter</button></div>';
    document.querySelector("#app").appendChild(touchRoot);
    const touchTargets=[...touchRoot.querySelectorAll("button,input,textarea,summary")].map(element=>({
      selector:element.className||element.id||element.tagName.toLowerCase(),
      height:element.getBoundingClientRect().height
    }));
    touchRoot.remove();
    db = originalDb;
    return { results, queriedTables: [...new Set(queriedTables)], calledRpcs: [...new Set(calledRpcs)], touchTargets };
  });
  const moduleFailures = moduleRenderAudit.results.filter(result => result.error || !result.title || result.bodyLength === 0);
const undersizedModuleButtons = moduleRenderAudit.results.filter(result => result.undersizedButtons?.length);
  if (moduleRenderAudit.results.length !== 23 || moduleFailures.length || undersizedModuleButtons.length || moduleRenderAudit.touchTargets.some(target => target.height < 48)) {
    failures.push("One or more admin modules failed to render with an empty database response: " +
      JSON.stringify({ total: moduleRenderAudit.results.length, failures: moduleFailures, undersizedModuleButtons,
        touchTargets: moduleRenderAudit.touchTargets, tables: moduleRenderAudit.queriedTables, rpcs: moduleRenderAudit.calledRpcs }));
  }
  // Re-open all 23 operational modules at phone and tablet widths. Earlier
  // responsive checks covered the dashboard and module catalogue; this extends
  // the same viewport checks to every actual module form and table.
  const responsiveModuleRoutes = await moduleAuditPage.evaluate(() => {
    const originalDb = db;
    const makeQuery = () => {
      let query;
      query = new Proxy({}, {
        get(_target, property) {
          if (property === "then") return (resolve, reject) =>
            Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject);
          if (property === "maybeSingle" || property === "single") return async () => ({ data: null, error: null });
          if (property === "csv") return async () => "";
          return () => query;
        }
      });
      return query;
    };
    db = {
      from() { return makeQuery(); },
      async rpc(name) { return { data: name === "is_admin" || name === "is_assistant_admin", error: null }; },
      auth: {
        async getUser() { return { data: { user: { id: "responsive-module-admin", email: "audit@example.test" } }, error: null }; },
        async getSession() { return { data: { session: { user: { id: "responsive-module-admin" } } }, error: null }; }
      },
      functions: { async invoke() { return { data: {}, error: null }; } }
    };
    user = { id: "responsive-module-admin", email: "audit@example.test" };
    myCustomer = null;
    document.querySelector("#app").classList.remove("hidden");
    setPortalMode("admin");
    window.__mpwResponsiveModuleRestore = () => { db = originalDb; delete window.__mpwResponsiveModuleRestore; delete window.__mpwResponsiveModuleOpen; };
    window.__mpwResponsiveModuleOpen = async route => {
      await openModule(route);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const root = document.querySelector("#module");
      const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
      const remainingUrdu = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const text = (node.nodeValue || "").trim();
        if (text && /[\u0600-\u06FF]/u.test(text) && node.parentElement?.getClientRects().length) remainingUrdu.push(text.slice(0, 300));
      }
      const visibleEnglishLabels = [];
      const allowedLatin = /MUGHAL'S PURE WATER|API|PWA|PDF|QR|UTC|PKT|CSV|JSON|SQL|URL|UUID|RLS|RTL|LTR|UI|UX|DB/giu;
      const inspectEnglish = (value, source) => {
        const stripped = String(value || "").replace(allowedLatin, " ").replace(/[0-9.,:/#()%+_-]+/gu, " ").trim();
        if (/\b[A-Za-z]{2,}\b/u.test(stripped)) visibleEnglishLabels.push({ source, text: String(value).trim().slice(0, 180) });
      };
      for (const element of root?.querySelectorAll("button,label,h1,h2,h3,h4,th,summary,input,select,textarea,[aria-label],[title]") || []) {
        if (!element.getClientRects().length || getComputedStyle(element).visibility === "hidden") continue;
        inspectEnglish(element.matches("input,select,textarea") ? "" : element.innerText || element.textContent, element.tagName.toLowerCase());
        for (const attr of ["placeholder","aria-label","title"]) if (element.getAttribute(attr)) inspectEnglish(element.getAttribute(attr), attr);
      }
      const controls = [...(root?.querySelectorAll('button,input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),select,textarea,summary') || [])]
        .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
      const smallTargets = controls.filter(element => element.getBoundingClientRect().height < 47.5)
        .map(element => ({ tag: element.tagName, id: element.id || "", text: (element.innerText || element.getAttribute("aria-label") || "").trim().slice(0, 45), height: Math.round(element.getBoundingClientRect().height) }));
      const clippedControls = controls.filter(element => !element.closest(".tablewrap")).filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.left < -1 || rect.right > innerWidth + 1;
      }).map(element => ({ tag: element.tagName, id: element.id || "", text: (element.innerText || element.getAttribute("aria-label") || "").trim().slice(0, 45) }));
      const horizontalOverflowSources = [...(root?.querySelectorAll("*") || [])]
        .map(element => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            tag: element.tagName.toLowerCase(),
            id: element.id || "",
            className: typeof element.className === "string" ? element.className.slice(0, 100) : "",
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            width: Math.round(rect.width),
            minWidth: style.minWidth,
            overflowX: style.overflowX,
            text: (element.innerText || "").trim().slice(0, 70)
          };
        })
        .filter(item => item.width > 0 && (item.left < -1 || item.right > innerWidth + 1))
        .sort((a, b) => b.right - a.right)
        .slice(0, 12);
      return {
        title: document.querySelector("#moduleTitle")?.textContent?.trim() || "",
        bodyLength: (document.querySelector("#moduleBody")?.innerHTML || "").length + (document.querySelector("#moduleTable")?.innerHTML || "").length,
        viewport: innerWidth,
        documentWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
        moduleWidth: Math.round(root?.getBoundingClientRect().width || 0),
        horizontalOverflowSources,
        smallTargets,
        clippedControls,
        remainingUrdu: [...new Set(remainingUrdu)].slice(0, 12),
        visibleEnglishLabels: visibleEnglishLabels.slice(0, 15)
      };
    };
    return [...document.querySelectorAll("#homeTiles .tile")]
      .map(tile => (tile.getAttribute("onclick") || "").match(/openModule\('([^']+)'\)/)?.[1])
      .filter(Boolean);
  });
  const moduleViewportFailures = [];
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1366, 1440, 1920]) {
    await moduleAuditPage.setViewportSize({ width, height: 844 });
    for (const route of responsiveModuleRoutes) {
      try {
        const result = await moduleAuditPage.evaluate(route => window.__mpwResponsiveModuleOpen(route), route);
        if (!result.title || !result.bodyLength) moduleViewportFailures.push({ width, route, issue: "module did not render", title: result.title });
        if (result.documentWidth > width + 1) moduleViewportFailures.push({ width, route, issue: "horizontal page overflow", documentWidth: result.documentWidth, sources: result.horizontalOverflowSources });
        if (result.moduleWidth > width + 1) moduleViewportFailures.push({ width, route, issue: "module panel wider than viewport", moduleWidth: result.moduleWidth });
        if (result.smallTargets.length) moduleViewportFailures.push({ width, route, issue: "interactive controls below 48px", controls: result.smallTargets });
        if (result.clippedControls.length) moduleViewportFailures.push({ width, route, issue: "interactive controls clipped outside viewport", controls: result.clippedControls });
        if (!result.remainingUrdu.length) moduleViewportFailures.push({ width, route, issue: "module has no visible Urdu interface text" });
        if (result.visibleEnglishLabels.length) moduleViewportFailures.push({ width, route, issue: "visible English interface labels remain", labels: result.visibleEnglishLabels });
      } catch (error) {
        moduleViewportFailures.push({ width, route, issue: "module threw during responsive render", error: error?.message || String(error) });
      }
    }
  }
  await moduleAuditPage.evaluate(() => window.__mpwResponsiveModuleRestore?.());
  if (responsiveModuleRoutes.length !== 23 || moduleViewportFailures.length) {
    failures.push("One or more admin modules fail the 320/360/390/430/768/1024/1280/1366/1440/1920px responsive audit: " +
      JSON.stringify({ moduleCount: responsiveModuleRoutes.length, viewportCount: 6, checkedRenders: responsiveModuleRoutes.length * 6, failures: moduleViewportFailures }));
  }

  // Exercise the customer-facing portal at the same phone/tablet widths.
  // This uses an isolated mock customer and never signs in or reads live records.
  const customerResponsivePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  customerResponsivePage.on("pageerror", error => failures.push(`customer portal page error: ${error.message}`));
  await customerResponsivePage.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { configurable: true, get: () => false });
  });
  await customerResponsivePage.route("https://cdn.jsdelivr.net/**", route =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "window.supabase = { createClient: () => ({}) };" })
  );
  await customerResponsivePage.goto("http://localhost:4173/index.html", { waitUntil: "load" });
  await customerResponsivePage.evaluate(() => {
    const originalDb = db;
    const originalUser = user;
    const originalCustomer = myCustomer;
    const originalPushStatus = window.updateCustomerPushStatus;
    const originalNotifications = window.loadCustomerNotifications;
    const originalComplaints = window.loadCustomerComplaints;
    window.__customerPortalRows = {};
    const makeQuery = table => {
      let query;
      query = new Proxy({}, {
        get(_target, property) {
          if (property === "then") {
            const rows = window.__customerPortalRows[table] || [];
            return (resolve, reject) => Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve, reject);
          }
          if (property === "maybeSingle" || property === "single") return async () => ({ data: null, error: null });
          if (property === "csv") return async () => "";
          return () => query;
        }
      });
      return query;
    };
    db = { from(table) { return makeQuery(table); } };
    user = { id: "responsive-customer", email: "customer@example.test" };
    myCustomer = { id: 7, name: "Responsive Test Customer", customer_code: "C-TEST", mobile: "03001234567", address: "Test Address" };
    window.updateCustomerPushStatus = async () => {};
    document.querySelector("#app").classList.remove("hidden");
    setPortalMode("customer");
    window.__mpwRestoreCustomerAudit = () => {
      db = originalDb; user = originalUser; myCustomer = originalCustomer;
      window.updateCustomerPushStatus = originalPushStatus;
      window.loadCustomerNotifications = originalNotifications;
      window.loadCustomerComplaints = originalComplaints;
      delete window.__mpwRestoreCustomerAudit;
    };
  });
  const customerPortalFailures = [];
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1366, 1440, 1920]) {
    await customerResponsivePage.setViewportSize({ width, height: 844 });
    try {
      const result = await customerResponsivePage.evaluate(async () => {
        const root = document.querySelector("#customerPanel");
        const collectPortalState = () => {
          const controls = [...(root?.querySelectorAll('button,input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),select,textarea,summary') || [])]
            .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
          const smallTargets = controls.filter(element => element.getBoundingClientRect().height < 47.5)
            .map(element => ({ tag: element.tagName, text: (element.innerText || element.getAttribute("aria-label") || "").trim().slice(0, 45), height: Math.round(element.getBoundingClientRect().height) }));
          const clippedControls = controls.filter(element => {
            const rect = element.getBoundingClientRect();
            return rect.left < -1 || rect.right > innerWidth + 1;
          }).map(element => ({ tag: element.tagName, text: (element.innerText || element.getAttribute("aria-label") || "").trim().slice(0, 45) }));
          const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
          const remainingUrdu = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const value = (node.nodeValue || "").trim();
            if (value && /[\u0600-\u06FF]/u.test(value) && node.parentElement?.getClientRects().length) remainingUrdu.push(value.slice(0, 220));
          }
          const visibleEnglishLabels = [];
          const allowedLatin = /MUGHAL'S PURE WATER|API|PWA|PDF|QR|UTC|PKT|CSV|JSON|SQL|URL|UUID|RLS|RTL|LTR|UI|UX|DB/giu;
          const inspectEnglish = (value, source) => {
            const stripped = String(value || "").replace(allowedLatin, " ").replace(/[0-9.,:/#()%+_-]+/gu, " ").trim();
            if (/\b[A-Za-z]{2,}\b/u.test(stripped)) visibleEnglishLabels.push({ source, text: String(value).trim().slice(0, 180) });
          };
          for (const element of root?.querySelectorAll("button,label,h1,h2,h3,h4,th,summary,input,select,textarea,[aria-label],[title]") || []) {
            if (element.id === "customerGreeting" || !element.getClientRects().length || getComputedStyle(element).visibility === "hidden") continue;
            inspectEnglish(element.matches("input,select,textarea") ? "" : element.innerText || element.textContent, element.tagName.toLowerCase());
            for (const attr of ["placeholder","aria-label","title"]) if (element.getAttribute(attr)) inspectEnglish(element.getAttribute(attr), attr);
          }
          const attributeUrdu = [...(root?.querySelectorAll("input,textarea,select,button,[aria-label],[title]") || [])]
            .filter(element => element.getClientRects().length)
            .flatMap(element => ["placeholder","aria-label","title"].map(name => element.getAttribute(name)).filter(Boolean))
            .filter(value => /[\u0600-\u06FF]/u.test(value));
          return {
            title: document.querySelector("#customerGreeting")?.textContent || "",
            bodyLength: root?.innerHTML.length || 0,
            documentWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
            panelWidth: Math.round(root?.getBoundingClientRect().width || 0),
            smallTargets, clippedControls,
            remainingUrdu: [...new Set([...remainingUrdu, ...attributeUrdu])].slice(0, 100),
            visibleEnglishLabels: visibleEnglishLabels.slice(0, 15)
          };
        };
        await loadCustomerPanel();
        const emptyState = collectPortalState();
        window.__customerPortalRows = {
          customer_monthly_bills: [{
            bill_month: "2026-11", bottles_19l: 4, bottle_amount: 400, damaged_caps: 1, cap_amount: 10,
            previous_balance: 50, payments: 100, advance_used: 0, closing_advance: 0, current_due: 360
          }],
          customer_payments: [{
            payment_date: "2026-12-01", amount: 200, payment_type: "bill_payment",
            payment_method: "cash", created_at: "2026-12-01T10:00:00Z"
          }],
          customer_19l_deliveries: [{
            delivery_date: "2026-12-02", bottles_delivered: 3, customer_owned_bottles: 1,
            company_bottles_delivered: 2, empty_bottles_returned: 1, successful_bottles: 2,
            bottle_difference: 0, damaged_caps: 0
          }],
          customer_notifications: [{
            id: 11, title: "Delivery Update", message: "Your next delivery has been scheduled.",
            is_read: false, created_at: "2026-12-02T09:00:00Z"
          }],
          customer_complaints: [{
            category: "Bottle Issue", details: "A bottle cap was damaged.", status: "in_progress",
            created_at: "2026-12-02T09:00:00Z", admin_note: "We are reviewing your report."
          }]
        };
        await loadCustomerPanel();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const populatedState = collectPortalState();
        return {
          ...populatedState,
          emptyStateUrdu: emptyState.remainingUrdu,
          remainingUrdu: [...new Set([...emptyState.remainingUrdu, ...populatedState.remainingUrdu])]
        };
      });
      if (!result.title.includes("Responsive Test Customer") || !result.bodyLength) customerPortalFailures.push({ width, issue: "customer portal did not render" });
      if (result.documentWidth > width + 1 || result.panelWidth > width + 1) customerPortalFailures.push({ width, issue: "customer portal horizontal overflow", documentWidth: result.documentWidth, panelWidth: result.panelWidth });
      if (result.smallTargets.length) customerPortalFailures.push({ width, issue: "customer controls below 48px", controls: result.smallTargets });
      if (result.clippedControls.length) customerPortalFailures.push({ width, issue: "customer controls clipped", controls: result.clippedControls });
      if (!result.remainingUrdu.length) customerPortalFailures.push({ width, issue: "customer portal has no visible Urdu interface text" });
      if (result.visibleEnglishLabels.length) customerPortalFailures.push({ width, issue: "visible English customer interface labels remain", labels: result.visibleEnglishLabels });
    } catch (error) {
      customerPortalFailures.push({ width, issue: "customer portal render exception", error: error?.message || String(error) });
    }
  }
  await customerResponsivePage.evaluate(() => window.__mpwRestoreCustomerAudit?.());
  await customerResponsivePage.close();
  if (customerPortalFailures.length) {
    failures.push("Customer portal fails the 320/360/390/430/768/1024px responsive audit: " + JSON.stringify(customerPortalFailures));
  }

  // Verify that historical single-channel counter rows are distinguished from
  // legacy mixed rows whose payment-channel allocation is genuinely unknown.
  const counterHistoryAudit = await moduleAuditPage.evaluate(async () => {
    const originalDb = db;
    const counterRows = [
      { id: 1, sale_date: "2026-12-10", payment_method: "cash", cash_received_amount: null,
        reported_total_amount: 1000, total_amount: 1000, total_litres: 0, counter_bottles_estimated: 0, counter_water_litres: 0 },
      { id: 2, sale_date: "2026-12-09", payment_method: "mixed", cash_received_amount: null,
        reported_total_amount: 1200, total_amount: 1200, total_litres: 0, counter_bottles_estimated: 0, counter_water_litres: 0 }
    ];
    const counts = new Map();
    const makeQuery = table => {
      let query, isHistoryQuery = false;
      query = new Proxy({}, {
        get(_target, property) {
          if (property === "then") {
            const result = table === "counter_water_sales" && isHistoryQuery ? counterRows : [];
            return (resolve, reject) => Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject);
          }
          if (property === "maybeSingle" || property === "single") return async () => ({ data: null, error: null });
          if (property === "order" || property === "limit") isHistoryQuery = true;
          return () => query;
        }
      });
      return query;
    };
    db = { from(table) { counts.set(table, (counts.get(table) || 0) + 1); return makeQuery(table); } };
    await counterWaterModule();
    const html = document.querySelector("#moduleTable")?.innerHTML || "";
    const result = {
      knownCashChannelShown: html.includes("کاؤنٹر رقم کا ذریعہ: نقد"),
      mixedLegacyMarkedUnallocated: html.includes("پرانا مشترکہ ریکارڈ") && html.includes("کلوزنگ میں غیر مختص"),
      approvalWarningShown: html.includes("روزانہ کیش کلوزنگ کی منظوری"),
      allocationPanelShown: html.includes("پرانے ادائیگی ذرائع کی تقسیم درست کریں"),
      allocationInputsShown: html.includes('id="legacyCounterCash_2"') && html.includes('id="legacyCounterOther_2"'),
      grossPreservationExplained: html.includes("اصل مجموعی وصولی تبدیل نہیں ہوگی") && html.includes("سرور منسلک ایک وقتی وصولیوں"),
      renderedHistoryHtml: html.slice(0, 4200)
    };
    db = originalDb;
    return result;
  });
  if (!counterHistoryAudit.knownCashChannelShown ||
      !counterHistoryAudit.mixedLegacyMarkedUnallocated ||
      !counterHistoryAudit.approvalWarningShown ||
      !counterHistoryAudit.allocationPanelShown ||
      !counterHistoryAudit.allocationInputsShown ||
      !counterHistoryAudit.grossPreservationExplained) {
    failures.push("Legacy counter history does not accurately distinguish known cash from unallocated mixed receipts: " +
      JSON.stringify(counterHistoryAudit));
  }
  await moduleAuditPage.close();
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("PASS: desktop/mobile page load, Urdu RTL layout, title, PWA manifest link, signup form, and login navigation.");
