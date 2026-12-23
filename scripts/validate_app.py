#!/usr/bin/env python3
"""Static release checks for MUGHAL'S PURE WATER."""
from html.parser import HTMLParser
from pathlib import Path
import json
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / "index.html"
MANIFEST = ROOT / "manifest.webmanifest"
SW = ROOT / "SW.js"
LOGO = ROOT / "logo.svg"
DELIVERY_MIGRATION = ROOT / "supabase/migrations/20261110170207_one_customer_delivery_per_day.sql"
MONTHLY_ACCOUNT_MIGRATION = ROOT / "supabase/migrations/20261122211931_add_unregistered_monthly_customer_ledger.sql"
MONTHLY_BILL_MIGRATION = ROOT / "supabase/migrations/20261123051000_add_monthly_statements_for_unregistered_accounts.sql"
MONTHLY_HISTORY_MIGRATION = ROOT / "supabase/migrations/20261123052000_include_inactive_monthly_accounts_with_history.sql"
MONTHLY_CREATOR_INDEX_MIGRATION = ROOT / "supabase/migrations/20261123050000_index_unregistered_monthly_customer_creator.sql"
MONTHLY_BILL_AUDIT_MIGRATION = ROOT / "supabase/migrations/20261123053000_audit_unregistered_monthly_bills.sql"
MONTHLY_LINK_SECURITY_MIGRATION = ROOT / "supabase/migrations/20261123181628_scope_monthly_link_rpc_security.sql"
MONTHLY_RECEIPT_HISTORY_MIGRATION = ROOT / "supabase/migrations/20261123182959_expose_admin_monthly_receipt_history.sql"
MONTHLY_TOTAL_RECEIPT_MIGRATION = ROOT / "supabase/migrations/20261123183502_customer_level_monthly_receipts_without_delivery_allocations.sql"
MONTHLY_RECEIPT_RECALC_MIGRATION = ROOT / "supabase/migrations/20261123183742_recalculate_monthly_bills_and_audit_customer_receipts.sql"
IDEMPOTENCY_MIGRATION = ROOT / "supabase/migrations/20261124170906_require_idempotency_tokens_on_core_entries.sql"
SHOP_TANK_RECONCILIATION_MIGRATION = ROOT / "supabase/migrations/20261124175000_reconcile_shop_tank_by_effective_transaction_date.sql"
MONTHLY_REPORT_FIX_MIGRATION = ROOT / "supabase/migrations/20261125221500_fix_monthly_receipt_reporting.sql"
SHARED_STICKER_YIELD_MIGRATION = ROOT / "supabase/migrations/20261223042006_align_shared_sticker_yield_23_per_gram.sql"
REGISTERED_RECEIVABLE_REPORT_MIGRATION = ROOT / "supabase/migrations/20261125222000_complete_registered_customer_receivable_reporting.sql"
CUSTOMER_NOTIFICATION_REALTIME_MIGRATION = ROOT / "supabase/migrations/20261129133352_enable_customer_notifications_realtime.sql"
CASHFLOW_MIGRATION = ROOT / "supabase/migrations/20261211132525_include_unassigned_collections_in_cashflow.sql"
PRODUCT_RULES_MIGRATION = ROOT / "supabase/migrations/20261211132549_remove_special_100_carton_price_and_store_credit.sql"
STORE_LINK_MIGRATION = ROOT / "supabase/migrations/20261211132608_add_store_linked_sales_and_returns.sql"
SIX_LITRE_SPECIAL_PRICE_TRIGGER_MIGRATION = ROOT / "supabase/migrations/20261211165131_fix_reasoned_6l_sale_price_trigger.sql"
SIX_LITRE_PRICE_FLEX_MIGRATION = ROOT / "supabase/migrations/20261212100000_allow_admin_entered_6l_sale_prices.sql"
COPILOT_MEMBERSHIP_MIGRATION = ROOT / "supabase/migrations/20261211132707_add_assistant_admin_membership.sql"
ADMIN_WORKFLOW_INDEX_MIGRATION = ROOT / "supabase/migrations/20261211132833_index_new_admin_workflow_foreign_keys.sql"
ADMIN_WORKFLOW_SECURITY_MIGRATION = ROOT / "supabase/migrations/20261211133019_move_admin_workflow_definers_to_private.sql"
STORE_CREDIT_PARTIAL_MIGRATION = ROOT / "supabase/migrations/20261214220000_atomic_store_credit_sale_with_partial_payment.sql"
STORE_CREDIT_VIEW_SECURITY_MIGRATION = ROOT / "supabase/migrations/20261214220104_secure_store_credit_views_for_admin_only.sql"
STORE_CREDIT_LIMITS_MIGRATION = ROOT / "supabase/migrations/20261214220424_add_store_credit_limits_and_due_dates.sql"
STORE_CREDIT_KARACHI_DATE_MIGRATION = ROOT / "supabase/migrations/20261214220500_use_karachi_local_date_for_credit_overdue.sql"
STORE_CREDIT_ACTUAL_RECEIPT_MIGRATION = ROOT / "supabase/migrations/20261214223000_record_initial_shop_credit_receipt_on_actual_date.sql"
STORE_CREDIT_SIMPLIFICATION_MIGRATION = ROOT / "supabase/migrations/20261216193000_remove_store_credit_preapproval_limits.sql"
FINISHED_STOCK_NULL_GUARD_MIGRATION = ROOT / "supabase/migrations/20261217101500_harden_finished_stock_adjustment_null_validation.sql"
ATOMIC_NEW_STORE_SALE_MIGRATION = ROOT / "supabase/migrations/20261217103000_atomic_new_store_and_product_sale.sql"
ATOMIC_STOCK_STORE_WRITE_GUARD_MIGRATION = ROOT / "supabase/migrations/20261217110000_harden_atomic_stock_and_store_writes.sql"
DAILY_CASH_CLOSE_VALIDATION_MIGRATION = ROOT / "supabase/migrations/20261216212609_fix_daily_cash_close_amount_validation.sql"
LEGACY_SHOP_DIRECTORY_MIGRATION = ROOT / "supabase/migrations/20261217160537_retire_legacy_zero_balance_shop_directory.sql"
INLINE_SHOP_ACCOUNT_MIGRATION = ROOT / "supabase/migrations/20261217160807_unify_inline_store_sales_and_credit_ledger.sql"
NORMALIZE_SHOP_IDENTITY_MIGRATION = ROOT / "supabase/migrations/20261217161322_normalize_inline_shop_identity_matching.sql"
GENERIC_RETURN_LINK_MIGRATION = ROOT / "supabase/migrations/20261217161545_allow_linking_generic_sale_returns.sql"
COPILOT_SOURCE = ROOT / "supabase/functions/business-copilot-read/index.ts"
COPILOT_INTENT_SOURCE = ROOT / "supabase/functions/business-copilot-read/intent.ts"
COPILOT_LIVE_SOURCE = ROOT / "supabase/functions/business-copilot-live-token/index.ts"
CUSTOMER_ORDER_JS = ROOT / "customer-orders.js"
CUSTOMER_ORDER_BASE_MIGRATION = ROOT / "supabase/migrations/20261219074648_create_customer_order_requests_mvp.sql"
CUSTOMER_ORDER_HISTORY_MARKER_MIGRATION = ROOT / "supabase/migrations/20261219074704_require_delivery_link_for_fulfilled_customer_order_request.sql"
CUSTOMER_ORDER_HARDENING_MIGRATION = ROOT / "supabase/migrations/20261219075437_harden_customer_order_request_transitions_and_columns.sql"
CUSTOMER_ORDER_COPILOT_MIGRATION = ROOT / "supabase/migrations/20261219075817_allow_copilot_read_customer_order_requests.sql"
CUSTOMER_ORDER_CANCEL_MIGRATION = ROOT / "supabase/migrations/20261219121500_allow_customers_to_cancel_own_order_requests.sql"
CUSTOMER_ORDER_INSERT_PRIVILEGES_MIGRATION = ROOT / "supabase/migrations/20261219150000_restrict_customer_order_request_insert_columns.sql"
CUSTOMER_ORDER_REALTIME_MIGRATION = ROOT / "supabase/migrations/20261219160000_enable_admin_customer_order_realtime.sql"
OWNER_WITHDRAWAL_RECIPIENT_MIGRATION = ROOT / "supabase/migrations/20261219193500_fix_owner_withdrawal_recipient_name_allowlist.sql"
CUSTOMER_ORDER_REVIEWER_INDEX_MIGRATION = ROOT / "supabase/migrations/20261220040500_index_customer_order_request_reviewer.sql"

class AppParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.inline_scripts = []
        self.current_script = None
        self.local_refs = []
        self.onclick = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        for attr in ("src", "href"):
            value = attrs.get(attr, "")
            if value and not re.match(r"^(?:[a-z]+:|//|#|data:)", value, re.I):
                self.local_refs.append(value.split("?")[0].split("#")[0])
        if "onclick" in attrs:
            self.onclick.append(attrs["onclick"])
        if tag.lower() == "script" and not attrs.get("src"):
            self.current_script = []
    def handle_data(self, data):
        if self.current_script is not None:
            self.current_script.append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.current_script is not None:
            self.inline_scripts.append("".join(self.current_script))
            self.current_script = None

def fail(message):
    raise SystemExit("FAIL: " + message)

if not all(path.exists() for path in (HTML, MANIFEST, SW, LOGO, DELIVERY_MIGRATION, MONTHLY_ACCOUNT_MIGRATION, MONTHLY_BILL_MIGRATION, MONTHLY_HISTORY_MIGRATION, MONTHLY_CREATOR_INDEX_MIGRATION, MONTHLY_BILL_AUDIT_MIGRATION, MONTHLY_LINK_SECURITY_MIGRATION, MONTHLY_RECEIPT_HISTORY_MIGRATION, MONTHLY_TOTAL_RECEIPT_MIGRATION, MONTHLY_RECEIPT_RECALC_MIGRATION, IDEMPOTENCY_MIGRATION, SHOP_TANK_RECONCILIATION_MIGRATION, MONTHLY_REPORT_FIX_MIGRATION, SHARED_STICKER_YIELD_MIGRATION, REGISTERED_RECEIVABLE_REPORT_MIGRATION, CUSTOMER_NOTIFICATION_REALTIME_MIGRATION, STORE_LINK_MIGRATION, SIX_LITRE_PRICE_FLEX_MIGRATION, COPILOT_MEMBERSHIP_MIGRATION, ADMIN_WORKFLOW_INDEX_MIGRATION, ADMIN_WORKFLOW_SECURITY_MIGRATION, STORE_CREDIT_PARTIAL_MIGRATION, STORE_CREDIT_VIEW_SECURITY_MIGRATION, STORE_CREDIT_LIMITS_MIGRATION, STORE_CREDIT_KARACHI_DATE_MIGRATION, STORE_CREDIT_ACTUAL_RECEIPT_MIGRATION, STORE_CREDIT_SIMPLIFICATION_MIGRATION, FINISHED_STOCK_NULL_GUARD_MIGRATION, ATOMIC_NEW_STORE_SALE_MIGRATION, ATOMIC_STOCK_STORE_WRITE_GUARD_MIGRATION, DAILY_CASH_CLOSE_VALIDATION_MIGRATION, LEGACY_SHOP_DIRECTORY_MIGRATION, INLINE_SHOP_ACCOUNT_MIGRATION, NORMALIZE_SHOP_IDENTITY_MIGRATION, GENERIC_RETURN_LINK_MIGRATION, COPILOT_SOURCE, COPILOT_INTENT_SOURCE, COPILOT_LIVE_SOURCE, CUSTOMER_ORDER_JS, CUSTOMER_ORDER_BASE_MIGRATION, CUSTOMER_ORDER_HISTORY_MARKER_MIGRATION, CUSTOMER_ORDER_HARDENING_MIGRATION, CUSTOMER_ORDER_COPILOT_MIGRATION, CUSTOMER_ORDER_CANCEL_MIGRATION, CUSTOMER_ORDER_INSERT_PRIVILEGES_MIGRATION, CUSTOMER_ORDER_REALTIME_MIGRATION, OWNER_WITHDRAWAL_RECIPIENT_MIGRATION, CUSTOMER_ORDER_REVIEWER_INDEX_MIGRATION)):
    fail("required app shell file is missing")

source = HTML.read_text(encoding="utf-8")

# Stock must be readable immediately on phones; long forms and histories stay collapsed.
stock_start = source.index("async function stockModule(type){")
stock_end = source.index("async function saveFinishedAdjustment", stock_start)
stock_ui = source[stock_start:stock_end]
raw_start = source.index("async function rawMaterialsModule(){")
raw_end = source.index("function updateRawStickerPurchaseUI", raw_start)
raw_ui = source[raw_start:raw_end]
for required in (
    'id="finishedStockOverview"',
    'class="mpw-stock-cards"',
    'class="mpw-stock-action"',
    'class="mpw-stock-history"',
    "ابتدائی اسٹاک",
    "پروڈکشن",
    "فروخت",
    "درستگی",
):
    if required not in source:
        fail("Mobile finished-stock overview is incomplete: " + required)
if not (stock_ui.index('id="finishedStockOverview"') < stock_ui.index('class="mpw-stock-action"')):
    fail("Finished stock balances must appear before adjustment entry forms.")
for required in ('id="rawStockBalance"', 'id="rawStockValuation"', 'class="mpw-stock-action"', 'class="mpw-stock-history"'):
    if required not in raw_ui:
        fail("Mobile raw-stock overview is incomplete: " + required)
if not (raw_ui.index('id="rawStockBalance"') < raw_ui.index('id="rawPurchaseSaveButton"')):
    fail("Raw material balances must appear before purchase entry forms.")
for required in (".mpw-stock-cards", ".mpw-stock-available", "@media(max-width:699px)", ".mpw-raw-stock-grid"):
    if required not in source:
        fail("Responsive mobile stock styling is missing: " + required)
order_js_source = CUSTOMER_ORDER_JS.read_text(encoding="utf-8")
vip_style = '<style id="mpw-vip-black-gold-20261219">'
if vip_style not in source:
    fail("VIP black-and-gold admin theme is missing.")
for required in (
    "#adminBottomNav{background:rgba(22,22,22,.97)!important",
    "#adminPanel[data-view=\"modules\"] #homeTiles .tile{",
    "#adminPanel[data-view=\"home\"] .mpw-dash-kpi strong",
    "border-top:3px solid #b99a5e",
):
    if required not in source:
        fail("VIP black-and-gold theme is incomplete: " + required)

copilot_source = COPILOT_SOURCE.read_text(encoding="utf-8")
copilot_live_source = COPILOT_LIVE_SOURCE.read_text(encoding="utf-8")
copilot_intent_source = COPILOT_INTENT_SOURCE.read_text(encoding="utf-8")
customer_order_base_sql = CUSTOMER_ORDER_BASE_MIGRATION.read_text(encoding="utf-8")
customer_order_history_marker_sql = CUSTOMER_ORDER_HISTORY_MARKER_MIGRATION.read_text(encoding="utf-8")
customer_order_hardening_sql = CUSTOMER_ORDER_HARDENING_MIGRATION.read_text(encoding="utf-8")
customer_order_copilot_sql = CUSTOMER_ORDER_COPILOT_MIGRATION.read_text(encoding="utf-8")
customer_order_cancel_sql = CUSTOMER_ORDER_CANCEL_MIGRATION.read_text(encoding="utf-8")
customer_order_insert_privileges_sql = CUSTOMER_ORDER_INSERT_PRIVILEGES_MIGRATION.read_text(encoding="utf-8")
customer_order_realtime_sql = CUSTOMER_ORDER_REALTIME_MIGRATION.read_text(encoding="utf-8")
owner_withdrawal_recipient_sql = OWNER_WITHDRAWAL_RECIPIENT_MIGRATION.read_text(encoding="utf-8")
customer_order_reviewer_index_sql = CUSTOMER_ORDER_REVIEWER_INDEX_MIGRATION.read_text(encoding="utf-8")
if "create index if not exists customer_order_requests_reviewed_by_idx" not in customer_order_reviewer_index_sql.lower() or "on public.customer_order_requests (reviewed_by)" not in customer_order_reviewer_index_sql.lower():
    fail("Customer order reviewer foreign-key index migration is incomplete")
for required in (
    "private.enforce_owner_withdrawal_recipient_allowlist()",
    "M. Taqi Mughal",
    "M. Usama Mughal",
    "M.Taqi Mughal",
    "M.Usama Mughal",
    "set search_path = ''",
    "new.counterparty := case",
):
    if required not in owner_withdrawal_recipient_sql:
        fail("Owner withdrawal recipient migration is incomplete: " + required)
for required in (
    "function canonicalOwnerWithdrawalRecipient(value)",
    'if(name==="M.Taqi Mughal")return "M. Taqi Mughal"',
    'if(name==="M.Usama Mughal")return "M. Usama Mughal"',
    'replace(/\\s+/g," ")',
    "canonicalOwnerWithdrawalRecipient(r.counterparty)",
):
    if required not in source:
        fail("Owner withdrawal names must be normalized consistently: " + required)

for required in (
    'id="customerOrderRequestForm"',
    'id="customerOrderRequests"',
    'id="customerOrderAdminQueue"',
    'src="./customer-orders.js"',
    "await loadCustomerOrderRequests();",
    "await loadCustomerOrderAdminQueue();",
):
    if required not in source:
        fail("Customer order request UI integration is incomplete: " + required)
for required in (
    'from("customer_order_requests")',
    'mpwPendingRequestId("customer-19l-order"',
    'mpwClearPendingRequestId("customer-19l-order")',
    "const sameRequest=",
    "پچھلی کوشش کی درخواست پہلے ہی محفوظ ہو چکی ہے",
    r"!/^\d{4}-\d{2}-\d{2}$/.test(date)",
    "customer_19l_deliveries",
    "delivery.successful_bottles",
    'from("customer_notifications")',
    "notifyCustomerPush(",
    "cancelCustomerOrderRequest(",
    "درخواست منسوخ کریں",
    "refreshCustomerOrderDeliveryOptions(",
    'onchange="refreshCustomerOrderDeliveryOptions(this)"',
    "duplicateSelection",
    "محفوظ ڈلیوری ریکارڈ لوڈ نہیں ہوئے",
):
    if required not in order_js_source:
        fail("Customer order request workflow is incomplete or not retry-safe: " + required)
if any(fragment in order_js_source for fragment in ('.from("product_sales")', '.from("stock")', '.from("customer_monthly_bills")')):
    fail("Customer order requests must not directly write sales, stock, or bills.")
for required in (
    "isCustomerOrderRequestsQuestion",
    'from("customer_order_requests")',
    "status_counts",
    "requested_delivery_date_filter",
    "countForStatus(\"cancelled\")",
    "cancelled: cancelledCount.count || 0",
    "limit(50)",
    "truncated: Number(totalCount.count ?? rows.length) > rows.length",
    "resolveRequestedDate(text)",
    "delivery_address",
    "customer_order_requests",
):
    if required not in copilot_source and required not in copilot_intent_source:
        fail("Business Copilot customer order request read support is incomplete: " + required)

for required in (
    "const canonicalRecipient = (value: unknown) =>",
    r'replace(/\s+/g, " ")',
    'if (name === "M.Taqi Mughal") return "M. Taqi Mughal"',
    'if (name === "M.Usama Mughal") return "M. Usama Mughal"',
    "counterparty: canonicalRecipient(row.counterparty)",
    "const name = canonicalRecipient(row.counterparty)",
):
    if required not in copilot_source:
        fail("Owner withdrawal history recipient normalization is incomplete: " + required)
if "revoke insert on table public.customer_order_requests from authenticated" not in customer_order_insert_privileges_sql.lower():
    fail("Customer order request table-wide INSERT must be revoked.")
insert_grant_match = re.search(
    r"grant insert\s*\((.*?)\)\s*on table public\.customer_order_requests",
    customer_order_insert_privileges_sql,
    re.I | re.S,
)
if not insert_grant_match:
    fail("Customer order request column-level INSERT grant is missing.")
insert_columns = set(re.findall(r"[a-z_]+", insert_grant_match.group(1).lower()))
required_insert_columns = {
    "id", "customer_id", "product_code", "bottles_requested",
    "empty_bottles_expected", "requested_delivery_date", "delivery_address",
    "customer_note", "status",
}
forbidden_insert_columns = {
    "admin_note", "reviewed_by", "reviewed_at", "fulfilled_delivery_id",
    "created_at", "updated_at",
}
if not required_insert_columns.issubset(insert_columns) or forbidden_insert_columns.intersection(insert_columns):
    fail("Customer order request INSERT grant exposes invalid or missing columns.")

for required in (
    "pg_publication_tables",
    "supabase_realtime",
    "customer_order_requests",
    "alter publication supabase_realtime",
):
    if required.lower() not in customer_order_realtime_sql.lower():
        fail("Admin customer-order realtime migration is incomplete: " + required)
for required in (
    "let admincustomerorderrealtimechannel=null;",
    'table:"customer_order_requests"',
    'event:"*"',
    'if(currentmodule==="customers")void loadcustomerorderadminqueue();',
    "await db.removechannel(admincustomerorderrealtimechannel)",
):
    if required not in source.lower():
        fail("Admin customer-order realtime UI is incomplete: " + required)

for required in (
    'Customers cancel own order requests',
    "status in ('pending', 'approved')",
    "status = 'cancelled'",
    "new.status <> 'cancelled'",
    "Customer cancellation cannot edit admin notes",
):
    if required.lower() not in customer_order_cancel_sql.lower():
        fail("Customer order cancellation security is incomplete: " + required)
if "customer_order_request_fulfilled_delivery_check" not in customer_order_base_sql.lower() or "status <> 'fulfilled' or fulfilled_delivery_id is not null" not in customer_order_base_sql.lower():
    fail("Canonical customer order migration must require a linked delivery before fulfilment.")
for required in (
    "This migration version is part of the production migration history.",
    "20261219074648_create_customer_order_requests_mvp.sql",
    "20261219075437_harden_customer_order_request_transitions_and_columns.sql",
):
    if required not in customer_order_history_marker_sql:
        fail("Customer order migration history marker is incomplete: " + required)

for required in (
    "revoke update on table public.customer_order_requests from authenticated",
    "grant update (status, admin_note, fulfilled_delivery_id)",
    "customer_order_requests_unique_fulfilled_delivery",
    "Invalid customer order request transition from pending",
    "Fulfilment delivery must belong to the requesting customer",
    "Fulfilment delivery date or quantity does not satisfy the request",
):
    if required.lower() not in customer_order_hardening_sql.lower():
        fail("Customer order request database hardening is incomplete: " + required)
if "hasExplicitOrderRequest" not in copilot_intent_source:
    fail("Copilot intent detection must recognize explicit delivery requests even without the word customer.")
if "renderCopilotCustomerOrderRequests" not in source or "customerOrderRequestQuestion" not in source:
    fail("Text and voice Copilot must recognize and render customer order request reports.")
if "Customer 19L order requests are intent-only" not in copilot_source or "Customer 19L order requests are intent-only" not in copilot_live_source:
    fail("Text and voice Copilot must distinguish requests from actual sales and deliveries.")
if 'public.is_assistant_admin()' not in customer_order_copilot_sql or 'Copilot admins read customer order requests' not in customer_order_copilot_sql:
    fail("Copilot must use the dedicated assistant-admin RLS policy for customer order requests.")
if 'Copilot admins read customer order requests' not in customer_order_base_sql or 'customer_order_requests_unique_fulfilled_delivery' not in customer_order_base_sql:
    fail("Canonical customer order migration must preserve the final read policy and hardening.")

copilot_source = COPILOT_SOURCE.read_text(encoding="utf-8")
if "its minimum price is Rs55 per bottle" in copilot_source:
    fail("Business Copilot must not restore the removed Rs55 minimum for 6L sales.")
for required in (
    "A 6L pack contains 18 bottles.",
    "Any positive per-bottle price is accepted; there is no Rs55 minimum.",
    "Total sale amount equals bottle quantity multiplied by the entered per-bottle price.",
):
    if required not in copilot_source:
        fail("Business Copilot 6L pricing guidance is incomplete: " + required)
notification_realtime_migration = CUSTOMER_NOTIFICATION_REALTIME_MIGRATION.read_text(encoding="utf-8").lower()
if "alter publication supabase_realtime add table public.customer_notifications;" not in notification_realtime_migration:
    fail("Customer notifications must be enabled in the Supabase Realtime publication.")
for required in (
    "let customernotificationrealtimechannel=null;",
    "async function startcustomernotificationrealtime()",
    "async function stopcustomernotificationrealtime()",
    'table:"customer_notifications"',
    'filter:"customer_id=eq."+customerid',
    "await startcustomernotificationrealtime();",
    "await stopcustomernotificationrealtime();",
):
    if required not in source.lower():
        fail("Customer notification realtime refresh is incomplete: " + required)

parser = AppParser()
parser.feed(source)

if len(parser.ids) != len(set(parser.ids)):
    duplicates = sorted({x for x in parser.ids if parser.ids.count(x) > 1})
    fail("duplicate HTML IDs: " + ", ".join(duplicates))

function_names = re.findall(r"\bfunction\s+([A-Za-z_$][\w$]*)\s*\(", source)
function_names.extend(re.findall(r"\bfunction\s+([A-Za-z_$][\w$]*)\s*\(", order_js_source))
function_counts = {name: function_names.count(name) for name in set(function_names)}
duplicate_functions = sorted(name for name, count in function_counts.items() if count > 1)
if duplicate_functions:
    fail("duplicate JavaScript function declarations: " + ", ".join(duplicate_functions))

declared = set(function_names)
for handler in parser.onclick:
    match = re.match(r"\s*([A-Za-z_$][\w$]*)\s*\(", handler)
    if match and match.group(1) not in declared and match.group(1) not in {"alert", "confirm", "prompt"}:
        fail("onclick handler has no declared function: " + match.group(1))

for ref in parser.local_refs:
    if ref and not (ROOT / ref).resolve().exists():
        fail("missing local HTML asset: " + ref)

try:
    manifest_data = json.loads(MANIFEST.read_text(encoding="utf-8"))
except Exception as exc:
    fail("manifest JSON is invalid: " + str(exc))

try:
    ET.parse(LOGO)
except Exception as exc:
    fail("MPW logo SVG is invalid: " + str(exc))

if not any(icon.get("src") == "./logo.svg" for icon in manifest_data.get("icons", [])):
    fail("PWA manifest does not use the unified MPW logo")
icons_by_size = {(icon.get("sizes"), icon.get("type")): icon for icon in manifest_data.get("icons", [])}
for size, filename in (("192x192", "icon-192.png"), ("512x512", "icon-512.png")):
    icon = icons_by_size.get((size, "image/png"))
    if not icon or icon.get("src") != "./" + filename or not (ROOT / filename).is_file():
        fail("PWA manifest is missing the standard " + size + " PNG icon")
if not all(name in SW.read_text(encoding="utf-8") for name in ("icon-192.png", "icon-512.png")):
    fail("Service Worker does not precache both standard PWA icons")
if 'src="./logo.svg"' not in source or 'icon: "./logo.svg"' not in SW.read_text(encoding="utf-8"):
    fail("App header or push notification does not use the unified MPW logo")
if "CREATE UNIQUE INDEX IF NOT EXISTS customer_19l_deliveries_customer_date_uidx" not in DELIVERY_MIGRATION.read_text(encoding="utf-8"):
    fail("One-delivery-per-customer/date database guard is missing")

copilot_membership_migration = COPILOT_MEMBERSHIP_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "enable row level security",
    "force row level security",
    "public.is_assistant_admin",
    "claim_assistant_request_slot",
    "revoke all on private.assistant_admin_memberships from public, anon, authenticated",
):
    if required not in copilot_membership_migration:
        fail("Copilot membership security migration is incomplete: " + required)

admin_index_migration = ADMIN_WORKFLOW_INDEX_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "assistant_admin_membership_audit_actor_user_id_idx",
    "assistant_admin_membership_audit_user_id_idx",
    "daily_cash_closings_created_by_idx",
    "water_tank_measurement_requests_requested_by_idx",
):
    if required not in admin_index_migration:
        fail("Admin workflow foreign-key indexing is incomplete: " + required)

admin_security_migration = ADMIN_WORKFLOW_SECURITY_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "alter function public.approve_daily_cash_close(bigint,text) set schema private",
    "alter function public.is_assistant_admin() set schema private",
    "security invoker",
    "revoke all on function public.claim_assistant_request_slot() from public, anon",
):
    if required not in admin_security_migration:
        fail("Admin workflow SECURITY DEFINER isolation is incomplete: " + required)

monthly_migration = MONTHLY_ACCOUNT_MIGRATION.read_text(encoding="utf-8")
for required in (
    "unregistered_monthly_customers",
    "monthly_customer_id",
    "customer_classification='monthly'",
    "unregistered_monthly_customers_admin_all",
    "public.is_admin()",
    "private.record_monthly_unregistered_delivery",
    "public.record_unassigned_19l_delivery",
    "grant select, update on table public.unregistered_monthly_customers to authenticated",
):
    if required not in monthly_migration.lower():
        fail("Monthly unregistered account migration is incomplete: " + required)

monthly_bill_migration = MONTHLY_BILL_MIGRATION.read_text(encoding="utf-8")
for required in (
    "unregistered_monthly_bills",
    "private.generate_unregistered_monthly_bills",
    "public.generate_month_end_customer_bills()",
    "private.close_business_month(date,boolean)",
    "unregistered_monthly_bills_admin_read",
):
    if required not in monthly_bill_migration:
        fail("Monthly unregistered billing migration is incomplete: " + required)

monthly_history_migration = MONTHLY_HISTORY_MIGRATION.read_text(encoding="utf-8")
if "d.delivery_date<v_next" not in monthly_history_migration:
    fail("Inactive monthly accounts with historical deliveries must remain in billing.")

bill_audit_migration = MONTHLY_BILL_AUDIT_MIGRATION.read_text(encoding="utf-8")
if "unregistered_monthly_bills_audit_trigger" not in bill_audit_migration or "public.log_changes()" not in bill_audit_migration:
    fail("Monthly statement audit trigger is missing.")

monthly_link_security = MONTHLY_LINK_SECURITY_MIGRATION.read_text(encoding="utf-8")
for required in (
    "private.link_pending_unassigned_19l_delivery_to_monthly_customer",
    "auth.uid() is null or not public.is_admin()",
    "revoke all on function private.link_pending_unassigned_19l_delivery_to_monthly_customer",
    "security invoker",
    "grant execute on function public.link_pending_unassigned_19l_delivery_to_monthly_customer",
):
    if required not in monthly_link_security.lower():
        fail("Monthly pending-delivery link RPC security migration is incomplete: " + required)

monthly_receipt_history = MONTHLY_RECEIPT_HISTORY_MIGRATION.read_text(encoding="utf-8")
for required in (
    "private.list_unregistered_monthly_customer_receipts",
    "auth.uid() is null or not public.is_admin()",
    "revoke all on function private.list_unregistered_monthly_customer_receipts",
    "security invoker",
    "grant execute on function public.list_unregistered_monthly_customer_receipts",
):
    if required not in monthly_receipt_history.lower():
        fail("Monthly receipt history security migration is incomplete: " + required)

monthly_total_receipt_migration = MONTHLY_TOTAL_RECEIPT_MIGRATION.read_text(encoding="utf-8")
for required in (
    "private.unregistered_monthly_customer_paid_before",
    "private.record_unregistered_monthly_customer_collection",
    "private.list_unregistered_monthly_customer_receipts",
    "private.generate_unregistered_monthly_bills",
    "auth.uid() is null or not public.is_admin()",
    "allocations",
    "entered_by",
    "'[]'::jsonb",
):
    if required not in monthly_total_receipt_migration.lower():
        fail("Customer-level monthly receipt migration is incomplete: " + required)
if "private.record_unassigned_19l_collection" in monthly_total_receipt_migration:
    fail("Monthly customer receipts must not be allocated into individual delivery collection rows.")

monthly_receipt_recalc = MONTHLY_RECEIPT_RECALC_MIGRATION.read_text(encoding="utf-8")
for required in (
    "private.recalculate_unregistered_monthly_bills_after_receipt",
    "after insert on private.unregistered_monthly_customer_receipts",
    "public.log_changes()",
):
    if required not in monthly_receipt_recalc.lower():
        fail("Monthly receipt recalculation or audit trigger migration is incomplete: " + required)

idempotency_migration = IDEMPOTENCY_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "alter table public.production alter column request_id set not null",
    "alter table public.product_sales alter column request_id set not null",
    "alter table public.customer_19l_deliveries alter column request_id set not null",
    "p_request_id is null",
    "ہر پروڈکشن اندراج کے لیے منفرد درخواست شناخت لازمی ہے",
):
    if required not in idempotency_migration:
        fail("Core entry idempotency protection is incomplete: " + required)

shop_tank_reconciliation_migration = SHOP_TANK_RECONCILIATION_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "with (security_invoker=true)",
    "t.purchase_date>(l.measured_at at time zone 'asia/karachi')::date",
    "d.delivery_date>(l.measured_at at time zone 'asia/karachi')::date",
    "c.sale_date>(l.measured_at at time zone 'asia/karachi')::date",
    "p.production_date>(l.measured_at at time zone 'asia/karachi')::date",
):
    if required not in shop_tank_reconciliation_migration:
        fail("Physical shop-tank balance must reconcile using effective transaction dates: " + required)

creator_index_migration = MONTHLY_CREATOR_INDEX_MIGRATION.read_text(encoding="utf-8")
if "unregistered_monthly_customers_entered_by_idx" not in creator_index_migration:
    fail("Monthly customer creator foreign key index is missing.")

for required in (
    'id="customerAccountType"',
    "function handleCustomerAccountTypeChange()",
    "async function createMonthlyCustomerFromCustomerModule()",
    'id="monthlyAccountCreateFields"',
    'id="registeredAccountInfo"',
    'id="umCustomerEditCard" class="card hidden"',
    "نیا ماہانہ کھاتہ بنانے کے لیے گاہکوں کے مرکزی صفحے",
    "openModule('monthlyAccounts')",
    "async function monthlyUnregisteredModule()",
    "async function saveMonthlyUnregisteredCustomer()",
    "async function saveMonthlyUnregisteredDelivery()",
    "async function saveMonthlyUnregisteredCollection()",
    'db.from("unregistered_monthly_bills")',
    "ماہانہ مکمل حساب",
    "umStatementMonth",
    "اختتامی بقایا",
    "حالیہ وصولیاں",
    "received_date",
    "customer_classification",
):
    if required not in source:
        fail("Monthly unregistered account UI is incomplete: " + required)

js_files = [(SW.name, SW.read_text(encoding="utf-8"))]
js_files += [(f"inline-script-{i}.js", code) for i, code in enumerate(parser.inline_scripts) if code.strip()]
for name, code in js_files:
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tmp:
        tmp.write(code)
        temp_path = Path(tmp.name)
    result = subprocess.run(["node", "--check", str(temp_path)], capture_output=True, text=True)
    temp_path.unlink(missing_ok=True)
    if result.returncode:
        fail(f"JavaScript syntax error in {name}: " + (result.stderr or result.stdout).strip())

for path in (HTML, MANIFEST, SW):
    if "kiswa" in path.read_text(encoding="utf-8").lower():
        fail("legacy Kiswa branding remains in " + path.name)

if "ایک ہی دن میں ایک گاہک کی متعدد ڈلیوریاں" in source:
    fail("delivery UI still permits multiple daily entries for one customer")
if "async function loadSelectedDelivery()" not in source or "window.currentDeliveryRecordId" not in source:
    fail("delivery edit-in-place guard is missing")

tile_routes = re.findall(r"""<div class="tile\b[^>]*onclick="openModule\('([A-Za-z]+)'\)""", source)
if not tile_routes or len(tile_routes) != len(set(tile_routes)):
    fail("Admin home tiles contain missing or duplicate module routes.")
open_module_start = source.find("function openModule(name)")
open_module_end = source.find("\n}", open_module_start)
open_module_body = source[open_module_start:open_module_end if open_module_end > open_module_start else open_module_start + 5000]
for route in tile_routes:
    if f'name==="{route}"' not in open_module_body:
        fail("Admin home tile points to an unregistered module: " + route)
if "async function readBillSummary(" not in source:
    fail("read-only bill summary helper is missing")

monthly_ledger_start = source.find("async function loadMonthlyUnregisteredLedger")
monthly_ledger_end = source.find("\nconst monthlyCustomerProfileSaveInFlight", monthly_ledger_start)
monthly_ledger_body = source[monthly_ledger_start:monthly_ledger_end if monthly_ledger_end > monthly_ledger_start else monthly_ledger_start + 12000]
if 'db.from("unassigned_19l_delivery_collections")' in monthly_ledger_body or "paidByDelivery" in monthly_ledger_body:
    fail("Monthly account UI must show customer-level receipts, not delivery-level collection allocation.")
if "receipt_label" not in monthly_ledger_body:
    fail("Monthly account receipt history must show a customer-level receipt label.")

for field_id in ("dRecipient", "dDate", "dOut", "dBack", "dCaps"):
    if f'<label for="{field_id}">' not in source:
        fail("19L delivery field is missing its visible label: " + field_id)
if "function deliveryConfirmationSummary(c)" not in source:
    fail("19L combined confirmation summary helper is missing")
monthly_report_fix = MONTHLY_REPORT_FIX_MIGRATION.read_text(encoding="utf-8")
for required in (
    "private.unregistered_monthly_customer_paid_before",
    "pending_review_delivery_cash_collected",
    "v_pending_review_receipts",
):
    if required not in monthly_report_fix:
        fail("Monthly receipt reporting fix is incomplete: " + required)
if "water.monthly_account_cash_collected" not in source or "water.pending_review_delivery_cash_collected" not in source:
    fail("Executive dashboard must show monthly account and pending-review collections.")
shared_sticker_migration = SHARED_STICKER_YIELD_MIGRATION.read_text(encoding="utf-8")
for required in ("23000::numeric", "quantity*23000", "mpw_guard_production_packaging_stock", "mpw_guard_raw_material_opening_stock", "record_production_with_workers", "build_business_monthly_report_legacy"):
    if required not in shared_sticker_migration:
        fail("Shared 1.5L/6L sticker yield migration is incomplete: " + required)
if "sticker_1_5l_6l:23000" not in source:
    fail("Raw-material UI sticker yield must match the database stock guards.")
if "مشترکہ 1.5L/6L کے 23,000 اسٹیکر فی کلو" not in source or "مشترکہ 1.5L/6L کے 1,100 اسٹیکر فی کلو" in source or "30 گرام میں 33 اسٹیکر" in source:
    fail("Raw-material sticker yield instructions must match the confirmed database yield.")
registered_receivable_migration = REGISTERED_RECEIVABLE_REPORT_MIGRATION.read_text(encoding="utf-8")
for required in ("registered_customer_receivable", "registered_customer_cash_collected", "total_19l_receivable", "total_19l_cash_collected"):
    if required not in registered_receivable_migration:
        fail("Registered customer receivable reporting is incomplete: " + required)
for required in ("data.registered_customer_receivables", "water.registered_customer_cash_collected", "water.total_19l_receivable", "water.total_19l_cash_collected"):
    if required not in source:
        fail("Executive dashboard receivable breakdown is incomplete: " + required)
one_time_history_start = source.find("async function loadUnassigned19lHistory(){")
one_time_history_end = source.find("\nasync function loadUnassigned19lCollectionOptions", one_time_history_start)
one_time_history_body = source[one_time_history_start:one_time_history_end if one_time_history_end > one_time_history_start else one_time_history_start + 8000]
if "mpwFetchAllPages" not in one_time_history_body or ".limit(50)" in one_time_history_body:
    fail("One-time receivables history must not hide older unpaid deliveries behind a fixed row limit.")
for required in (
    "function handleUnifiedRecipientChange()",
    "async function saveUnifiedMonthlyDelivery(",
    "async function saveUnifiedTemporaryDelivery(",
    'p_details:details',
    'esc(x.d.details||"وقتی سپلائی")',
    "async function loadUnassigned19lHistory(){",
    "عارضی ادھار — زیرِ وصولی",
    "مکمل وصول شدہ ہسٹری",
):
    if required not in source:
        fail("Unified 19L delivery path is incomplete: " + required)
if "نئی روزانہ ڈلیوری مشترکہ 19L ڈلیوری سینٹر سے درج کریں" not in source or "نئی ڈلیوری روزانہ کے مشترکہ 19L ڈلیوری سینٹر سے درج کریں" not in source:
    fail("Legacy 19L account pages must explain that new deliveries use the unified center")
if 'onclick="deliveryModule()">روزانہ 19L ڈلیوری سینٹر کھولیں' in source:
    fail("Redundant delivery-center navigation buttons should not be repeated on legacy account pages")
if 'id="customerAccountType"' not in source or 'id="newMonthlyCreateButton"' not in source:
    fail("Customer creation must offer registered vs monthly account classification.")
if "const customerId=Number(monthlyUnregisteredCustomerEditingId);" not in source or 'msg("نیا ماہانہ کھاتہ گاہکوں کے مرکزی صفحے سے بنائیں۔")' not in source:
    fail("Monthly account creation must remain centralized in the customer module.")
if 'onclick="archiveCustomer(' in source or 'آرکائیو / مستقل حذف</button>' in source:
    fail("Permanent customer archive must remain disabled until explicit data-retention approval.")
if 'آرکائیو / مستقل حذف (فی الحال بند)</button>' in source:
    fail("Disabled permanent customer archive control must not clutter the customer list.")
if "shareCustomerTestWhatsApp" in source or "shareCustomerTestSMS" in source or "رابطہ ٹیسٹ کریں" in source:
    fail("Test-only customer contact buttons must not appear in the production interface.")
if 'async function archiveCustomer(id){\n msg("مستقل کسٹمر آرکائیو فی الحال بند ہے' not in source:
    fail("Permanent customer archive handler must fail closed before any destructive request.")
if "const customerStatusInFlight=new Set();" not in source or "customerStatusInFlight.delete(customerId)" not in source:
    fail("Registered customer status changes must prevent overlapping requests.")
if "const workerStatusInFlight=new Set();" not in source or "workerStatusInFlight.delete(id)" not in source:
    fail("Worker status changes must prevent overlapping requests.")
if '.select("id,is_active").maybeSingle()' not in source:
    fail("Account status updates must confirm the affected row.")
if "const moneyRecordDeleteInFlight=new Set();" not in source or "moneyRecordDeleteInFlight.delete(key)" not in source:
    fail("General financial record deletion must prevent overlapping requests and release its guard.")
if 'deleteMoneyRecord(\\\""+type+"\\\","+r.id+",this)' not in source or '.select("id").maybeSingle()' not in source:
    fail("General financial record deletion must pass the clicked control and confirm the deleted row.")
if "counterCapsSold" in source or "caps_sold:" in source:
    fail("Counter cap sales must not require a daily count or manual entry")
if "const capsUsed=customerCapsUsed+unassignedCapsUsed;" not in source:
    fail("19L raw-cap stock must use damaged caps from delivery records only")
if 'if(c.diff>0&&!confirm(' in source or 'if(c.caps>0&&!confirm(' in source:
    fail("19L delivery still has separate repeated confirmation dialogs")

product_rules_migration = PRODUCT_RULES_MIGRATION.read_text(encoding="utf-8")
for required in (
    "NEW.unit_price<55",
    "NEW.unit_price<280",
    "NEW.special_100_rate := NULL",
    "REVOKE EXECUTE ON FUNCTION public.record_store_credit_payment",
):
    if required not in product_rules_migration:
        fail("Product pricing and retailer-credit database guards are incomplete: " + required)
if '$("saleUnitPrice").min=is6?"1":"280";' not in source or 'c.price<55' in source or 'p_price_reason:priceReason' in source or 'id="salePriceReason"' in source or 'کوئی مقررہ کم از کم حد نہیں' not in source:
    fail("6L sales must use admin-entered positive prices without a minimum or reason field; carton minimum remains Rs.280.")
if 'saleDate===today()&&currentStock&&c.qty>Number(currentStock.available_quantity)' not in source:
    fail("Same-day sales must be blocked when the selected finished stock is insufficient.")

six_litre_special_price_trigger_migration = SIX_LITRE_SPECIAL_PRICE_TRIGGER_MIGRATION.read_text(encoding="utf-8").lower()
if "create or replace function public.enforce_product_sale_price_floor()" not in six_litre_special_price_trigger_migration:
    fail("The 6L special-price fix must update the existing public product-sale trigger function.")
trigger_body = six_litre_special_price_trigger_migration.split("create or replace function public.enforce_product_sale_price_floor()", 1)[1]
if "or new.unit_price < 55" in trigger_body or "or new.unit_price<55" in trigger_body:
    fail("The public product-sale trigger must not reapply an unconditional Rs.55 floor.")
if "if new.unit_price < 55 then" not in trigger_body or "current_setting('mpw.special_6l_price_reason',true)" not in trigger_body:
    fail("The public product-sale trigger must require the transaction-local reason for 6L discounts below Rs.55.")
for required in (
    "new.unit_price <= 0",
    "new.unit_price < 280",
    "new.total_amount := new.quantity * new.unit_price",
    "private.enforce_product_sale_minimum_price()",
    "special prices below rs.55",
):
    if required not in six_litre_special_price_trigger_migration:
        fail("The 6L special-price trigger fix is incomplete: " + required)


six_litre_price_flex_migration = SIX_LITRE_PRICE_FLEX_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "create or replace function private.enforce_product_sale_minimum_price()",
    "create or replace function public.enforce_product_sale_price_floor()",
    "create or replace function private.record_product_sale_for_store(",
    "p_price_reason text",
    "new.unit_price<=0",
    "new.unit_price<280",
    "security definer",
    "set search_path to ''",
):
    if required not in six_litre_price_flex_migration:
        fail("6L flexible-price migration is incomplete: " + required)
if "new.unit_price<55" in six_litre_price_flex_migration or "current_setting('mpw.special_6l_price_reason'" in six_litre_price_flex_migration:
    fail("6L flexible-price migration must remove all Rs.55 and transaction-local reason checks.")
record_store_body = six_litre_price_flex_migration.split("create or replace function private.record_product_sale_for_store(", 1)[1]
record_store_body = record_store_body.split("$function$;", 1)[0].split("as $function$", 1)[1]
if "p_price_reason" in record_store_body or "mpw.special_6l_price_reason" in six_litre_price_flex_migration:
    fail("The store-linked sale RPC must not validate or store a special-price reason.")


store_credit_partial_migration = STORE_CREDIT_PARTIAL_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "private.record_product_sale_with_store_credit",
    "private.record_store_credit_payment",
    "auth.uid() is null or not public.is_admin()",
    "p_initial_paid",
    "revoke all on function public.record_product_sale_with_initial_store_payment",
    "grant execute on function public.record_product_sale_with_initial_store_payment",
):
    if required not in store_credit_partial_migration:
        fail("Atomic store credit / initial partial payment migration is incomplete: " + required)


store_credit_limits_migration = STORE_CREDIT_LIMITS_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "credit_limit numeric(14,2) not null default 0",
    "credit_due_days integer not null default 1",
    "business_stores_credit_limit_nonnegative",
    "business_stores_credit_due_days_range",
    "credit_due_date date",
    "mpw-store-credit-limit-",
    "v_current_due",
    "v_new_due",
    "business_store_credit_balances",
    "credit_due_date",
    "available_credit",
    "overdue_balance",
):
    if required not in store_credit_limits_migration:
        fail("Store credit limits and due-date controls are incomplete: " + required)

store_credit_karachi_date = STORE_CREDIT_KARACHI_DATE_MIGRATION.read_text(encoding="utf-8").lower()
store_credit_actual_receipt = STORE_CREDIT_ACTUAL_RECEIPT_MIGRATION.read_text(encoding="utf-8").lower()
if "now() at time zone 'asia/karachi'" not in store_credit_actual_receipt:
    fail("Initial shop credit receipts must use the actual Pakistan receipt date.")
if "now() at time zone 'asia/karachi'" not in store_credit_karachi_date:
    fail("Store credit overdue status must use the Pakistan local date.")

store_credit_view_security = STORE_CREDIT_VIEW_SECURITY_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "store_credit_sale_balances set (security_invoker = true)",
    "business_store_credit_balances set (security_invoker = true)",
):
    if required not in store_credit_view_security:
        fail("Store credit views must honor underlying admin RLS: " + required)

finished_stock_null_guard = FINISHED_STOCK_NULL_GUARD_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "p_product_type is null",
    "p_adjustment_type is null",
    "p_quantity is null or p_quantity<=0",
    "p_adjustment_date is null",
    "p_request_id is null",
    "auth.uid() is null or not public.is_admin()",
):
    if required not in finished_stock_null_guard:
        fail("Finished-stock adjustment RPC must reject null/invalid inputs and require an admin: " + required)

atomic_stock_store_guard = ATOMIC_STOCK_STORE_WRITE_GUARD_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "revoke insert, update on table public.finished_stock_adjustments from authenticated",
    "revoke insert on table public.business_stores from authenticated",
):
    if required not in atomic_stock_store_guard:
        fail("Direct stock-adjustment and shop creation writes must remain closed: " + required)
if 'db.from("finished_stock_adjustments").insert' in source or 'db.from("finished_stock_adjustments").upsert' in source:
    fail("Finished-stock adjustments must be recorded only through the admin-checked RPC.")
daily_cash_close_validation = DAILY_CASH_CLOSE_VALIDATION_MIGRATION.read_text(encoding="utf-8")
if daily_cash_close_validation.count("^[0-9]+([.][0-9]{1,2})?$") != 2 or r"\\d" in daily_cash_close_validation:
    fail("Daily cash close must validate both opening and closing amounts with the safe digit pattern.")

if "function salecreditstorechanged(" in source.lower():
    fail("Obsolete store credit selector logic must remain removed.")

atomic_new_store_sale = ATOMIC_NEW_STORE_SALE_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "create or replace function public.record_product_sale_with_new_store",
    "security definer",
    "auth.uid() is null or not public.is_admin()",
    "private.record_product_sale_for_store",
    "private.record_product_sale_with_store_credit",
    "private.record_store_credit_payment",
    "pg_advisory_xact_lock",
    "revoke all on function public.record_product_sale_with_new_store",
    "grant execute on function public.record_product_sale_with_new_store",
):
    if required not in atomic_new_store_sale:
        fail("Atomic inline new-store sale RPC is incomplete: " + required)
if 'db.from("business_stores").insert' in source:
    fail("New shops must only be created atomically with their first sale, not through a separate registration path.")
if "async function toggleStoreCreditApproval(" in source:
    fail("Obsolete per-store credit approval workflow must remain removed.")

store_credit_simplification = STORE_CREDIT_SIMPLIFICATION_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "create or replace function public.record_product_sale_with_initial_store_payment",
    "private.record_product_sale_with_store_credit",
    "credit_due_date = null",
    "update public.business_stores",
    "set credit_approved = true",
):
    if required not in store_credit_simplification:
        fail("Simplified store credit workflow migration is incomplete: " + required)

for required in (
    "async function storeCreditModule()",
    "async function saveStoreCreditPayment()",
    "record_store_credit_payment",
    'id="saleCustomerMode"',
    'id="saleStoreName"',
    'id="saleStoreField"',
    'id="saleInitialPaid"',
    "function saleCustomerModeChanged()",
    "record_product_sale_with_new_store",
    'id="copilotQuestion" dir="auto"',
    'body.dir="auto"',
    "navigator.language",
    "copilotSpeechLocales=[...new Set([preferred,fallback])]",
    'id="storeCreditPaymentHistory"',
    "store_credit_sale_balances",
    "business_store_credit_balances",
    '.gt("balance_due",0)',
):
    if required not in source:
        fail("Store credit and partial payment UI is incomplete: " + required)

if "copilotVoiceLanguage" in source or "copilot-voice-language" in source:
    fail("AI composer must not show a separate language selector.")

if source.count("window.speechSynthesis.speak(") != 1:
    fail("AI answers must never auto-play; speech output must have one manual playback implementation.")
if source.count('copilotSpeak(responseText())') != 1:
    fail("AI answer playback must be available only through its explicit listen action.")
live_speech_start = source.find("function speakCopilotLiveBusinessText(value,session){")
live_speech_end = source.find("}", live_speech_start)
live_speech_helper = source[live_speech_start:live_speech_end] if live_speech_start >= 0 and live_speech_end > live_speech_start else ""
if not live_speech_helper or "speechSynthesis" in live_speech_helper or "copilotSpeak(" in live_speech_helper:
    fail("Live AI response handling must remain silent; only the explicit answer-listen action may speak.")

for obsolete in ('id="storeCreditLimit"', 'id="storeCreditDays"', 'id="saleCreditStore"', 'id="saleStore"', 'id="returnStore"', 'async function saveBusinessStore()', 'async function loadBusinessStores()', 'async function linkExistingSaleToStore(', 'ادائیگی کی آخری تاریخ', 'ادھار کی زیادہ سے زیادہ حد', 'ادھار کی مدت (دن)'):
    if obsolete in source:
        fail("Store sales must not require credit caps, due days, or a separate credit-store selector: " + obsolete)

legacy_shop_directory = LEGACY_SHOP_DIRECTORY_MIGRATION.read_text(encoding="utf-8").lower()
for required in ("update public.business_stores", "set is_active = false", "balance_due", "payment_method='credit'"):
    if required not in legacy_shop_directory:
        fail("Legacy shop directory must be retired without deleting history or open balances: " + required)

inline_shop_account = INLINE_SHOP_ACCOUNT_MIGRATION.read_text(encoding="utf-8").lower()
for required in (
    "create or replace function public.record_product_sale_with_new_store",
    "mpw-shop-identity-",
    "private.record_product_sale_for_store",
    "private.record_product_sale_with_store_credit",
    "private.record_store_credit_payment",
    "create or replace function private.record_product_return_for_store",
    "coalesce(v_sale.store_id,v_sale.credit_store_id)",
    "create or replace function private.link_product_return_store",
):
    if required not in inline_shop_account:
        fail("Inline shop account and sale-linked return workflow is incomplete: " + required)

normalize_shop_identity = NORMALIZE_SHOP_IDENTITY_MIGRATION.read_text(encoding="utf-8").lower()
for required in ("mpw-shop-identity-", "translate(coalesce(s.mobile", "pg_get_functiondef", "execute v_definition"):
    if required not in normalize_shop_identity:
        fail("Shop identity matching must consolidate repeat sales without duplicate accounts: " + required)

generic_return_link = GENERIC_RETURN_LINK_MIGRATION.read_text(encoding="utf-8").lower()
if "v_store_id is null and p_original_sale_id is null" not in generic_return_link:
    fail("Return history must link to the original sale even when the sale was a counter sale.")

store_link_migration = STORE_LINK_MIGRATION.read_text(encoding="utf-8")
for required in (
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
    "grant execute on function public.record_product_return_for_store",
    "grant execute on function public.link_product_sale_store",
    "grant execute on function public.link_product_return_store",
):
    if required.lower() not in store_link_migration.lower():
        fail("Store-linked sale/return migration is incomplete: " + required)
for required in (
    "async function storesModule()",
    'if(name==="stores")return storesModule()',
    'id="saleStockSummary"',
    'get_finished_stock_summary',
    'function saleStockPreview()',
    'record_product_sale_for_store',
    'id="returnOriginalSale"',
    'record_product_return_for_store',
    'updateProductReturnDisposition',
    'update_product_return_disposition',
    'id="returnDisposition_',
    'زیرِ جانچ / الگ رکھا',
    'link_product_return_store',
    "اصل فروخت (اختیاری مگر بہتر)",
    "متبادل بوتلیں تیار اسٹاک سے منہا ہوں گی",
):
    if required not in source:
        fail("Store register / linked sale and return workflow is incomplete: " + required)

cashflow_migration = CASHFLOW_MIGRATION.read_text(encoding="utf-8")
for required in (
    "c.business_income_id=bi.id",
    "where bi.income_date between p_month_start and p_month_end",
    "d.customer_classification in ('one_time','monthly_pending_review')",
    "'recorded_net_cash_movement',v_collections-v_cash_out",
):
    if required not in cashflow_migration:
        fail("Cashflow migration must include unassigned 19L collections exactly once: " + required)
if "مالکان اور دیگر وصول کنندگان کی نکاسی بھی شامل ہے" not in source or "مالک کی نکاسی سے پہلے" in source:
    fail("Cashflow UI must accurately explain owner withdrawals are included in cash movement but are not profit expenses.")

if "Reconcile legacy payment allocations" not in source or "unallocatedLegacyRows" not in source:
    fail("Counter history must expose all unresolved historical payment allocations.")
legacy_allocation_fn = source[source.find("async function saveLegacyCounterPaymentSplit"):source.find("function updateCounterPaymentPreview")]
if not legacy_allocation_fn or '.is("cash_received_amount",null)' not in legacy_allocation_fn:
    fail("Legacy payment allocation must update only a still-unallocated counter receipt.")
for required in (
    "cash_received_amount:",
    "bank_received_amount:",
    "jazzcash_received_amount:",
    "easypaisa_received_amount:",
    "other_received_amount:",
    "The five channel amounts must equal the original gross receipt",
    "original gross receipt will not be edited",
    "server will revalidate linked collections and stock rules",
):
    if required not in legacy_allocation_fn:
        fail("Legacy payment allocation is missing a safety check or channel field: " + required)
if "reported_total_amount:" in legacy_allocation_fn or "total_amount:" in legacy_allocation_fn or "counter_water_litres:" in legacy_allocation_fn:
    fail("Legacy payment allocation must not rewrite the original gross receipt or stock calculations.")
if "original gross receipt is not edited" not in source or "server revalidates linked one-time collections and stock rules" not in source:
    fail("Legacy allocation guidance must explain gross preservation and server-side revalidation.")

if 'kpi("کاروباری نتیجہ",r.has_pnl_activity?(net<0?"نقصان: ":net>0?"منافع: ":"نہ منافع نہ نقصان: ")+fmt(Math.abs(net))+" روپے":"—",status)+' not in source:
    fail("P&L summary must explicitly distinguish profit from loss; an absolute amount alone is ambiguous.")
if '<label for="rStart">مدت شروع</label>' not in source or '<label for="rEnd">مدت اختتام</label>' not in source:
    fail("Management report date range must have visible Urdu labels.")

for field,label in [("finDate","تاریخ"),("finType","اندراج کی قسم"),("finAmount","رقم (روپے)"),("finCategory","مختصر تفصیل / وجہ"),("finItem","سامان کا نام (اختیاری)"),("finQty","مقدار (اختیاری)"),("finUnit","یونٹ"),("finParty","کس سے / کس کو (اختیاری)"),("finMethod","ادائیگی کا طریقہ"),("finDetails","اضافی تفصیل (اختیاری)")]:
    if f'<label for="{field}">{label}</label>' not in source:
        fail(f"Financial report entry field {field} must have a visible Urdu label.")

print("PASS: app shell files, unique IDs, local assets, onclick handlers, manifest JSON, inline JavaScript, Service Worker syntax, legacy branding, and 19L delivery UX guards.")

if "const customerProfileSaveInFlight=new Set();" not in source or "customerProfileSaveInFlight.delete(customerId)" not in source:
    fail("Registered customer profile edits must prevent overlapping requests and release their guard.")
if "const monthlyCustomerProfileSaveInFlight=new Set();" not in source or "monthlyCustomerProfileSaveInFlight.delete(customerId)" not in source:
    fail("Monthly customer profile edits must prevent overlapping requests and release their guard.")
if '.update(payload).eq("id",customerId).select("id").maybeSingle()' not in source or '.update({name,mobile:mobile?normalizePkMobile(mobile):null,address:address||null}).eq("id",customerId).select("id").maybeSingle()' not in source:
    fail("Customer profile edits must verify that the target row was updated.")

if 'id="customerSaveButton"' not in source:
    fail("Registered customer save button must be available for in-flight disabling.")

if 'id="newMonthlyStartDate" type="date" value="${today()}"' not in source:
    fail("Monthly unregistered customer creation must capture an effective start date.")
if "p_start_date:startDate" not in source or "address,startDate" not in source:
    fail("Monthly account creation request identity and RPC must include the effective start date.")
if 'select("id,name,mobile,address,start_date,is_active,created_at")' not in source:
    fail("Monthly account ledger must load the effective start date.")
if "آغاز: " not in source:
    fail("Monthly account statement must display the effective start date.")

bill_push_source = (ROOT / "supabase/functions/send-pending-customer-bill-push/index.ts").read_text(encoding="utf-8")
if 'replace(' not in bill_push_source or r'Rs\.' not in bill_push_source or 'روپے ' not in bill_push_source:
    fail("Scheduled customer bill push must localize legacy Rs. currency labels before sending.")

bill_currency_migration = ROOT / "supabase/migrations/20261212161632_urdu_monthly_bill_currency_format_20261212.sql"
if not bill_currency_migration.exists():
    fail("Urdu monthly bill currency migration is missing from the repository.")
bill_currency_sql = bill_currency_migration.read_text(encoding="utf-8")
if "روپے" not in bill_currency_sql or "Rs." in bill_currency_sql or "customer_notifications.created_at >=" not in bill_currency_sql:
    fail("Monthly bill notifications must use Urdu currency and preserve pre-existing notification rows.")

billing_cutoff_migration = ROOT / "supabase/migrations/20261212161918_fix_monthly_billing_after_local_midnight_20261212.sql"
if not billing_cutoff_migration.exists():
    fail("Monthly billing cutoff migration is missing from the repository.")
billing_cutoff_sql = billing_cutoff_migration.read_text(encoding="utf-8")
for required in (
    "v_month := (date_trunc('month', v_local_date::timestamp)",
    "interval '1 month')::date;",
    "schedule := '5 19 * * *'",
    "schedule := '15 19 * * *'",
):
    if required not in billing_cutoff_sql:
        fail("Month-end billing and report schedules must run after Pakistan local midnight: " + required)
