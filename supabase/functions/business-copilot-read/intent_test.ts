import {
  resolveGreetingReply,
  isCounterSaleQuestion,
  isMonthlyReportQuestion,
  isStockQuestion,
  normalizeText,
  resolveRequestedDate,
  resolveRequestedMonth,
  resolveDailyRecordIntent,
  resolveEntityBalanceIntent,
  extractEntityLookupName,
  isRawMaterialPurchaseCommand,
} from "./intent.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertRange(
  actual: ReturnType<typeof resolveRequestedMonth>,
  start: string,
  end: string,
) {
  assert(actual !== null, `Expected range ${start} to ${end}`);
  assert(actual.start === start, `Expected start ${start}, received ${actual.start}`);
  assert(actual.end === end, `Expected end ${end}, received ${actual.end}`);
}

const december2026 = new Date("2026-12-11T08:00:00.000Z");

Deno.test("recognizes Urdu monthly profit request", () => {
  const text = normalizeText("اس مہینے کا منافع بتائیں");
  assert(isMonthlyReportQuestion(text), "Urdu profit request was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-12-01", "2026-12-31");
});

Deno.test("recognizes Urdu previous-month report request", () => {
  const text = normalizeText("پچھلے مہینے کی رپورٹ");
  assert(isMonthlyReportQuestion(text), "Urdu previous-month report was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-11-01", "2026-11-30");
});

Deno.test("recognizes Roman Urdu stock request", () => {
  assert(isStockQuestion(normalizeText("Maujooda tayyar maal kitna hai")), "Stock request was not recognized");
});

Deno.test("recognizes explicit YYYY-MM month", () => {
  assertRange(resolveRequestedMonth(normalizeText("2026-02 profit"), december2026), "2026-02-01", "2026-02-28");
});

Deno.test("recognizes named English month and year", () => {
  assertRange(resolveRequestedMonth(normalizeText("December 2026 profit"), december2026), "2026-12-01", "2026-12-31");
});

Deno.test("rejects future report month", () => {
  assert(resolveRequestedMonth(normalizeText("2027-01 profit"), december2026) === null, "Future month must not be accepted");
});

Deno.test("asks for clarification when the report period is ambiguous", () => {
  assert(resolveRequestedMonth(normalizeText("profit"), december2026) === null, "Missing period must remain ambiguous");
});

Deno.test("handles previous month across a year boundary", () => {
  const january2027 = new Date("2027-01-02T08:00:00.000Z");
  assertRange(resolveRequestedMonth(normalizeText("last month report"), january2027), "2026-12-01", "2026-12-31");
});

Deno.test("recognizes Urdu monthly collections and resolves previous month", () => {
  const text = normalizeText("پچھلے مہینے کی وصولیاں");
  assert(isMonthlyReportQuestion(text), "Urdu collections request was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-11-01", "2026-11-30");
});

Deno.test("recognizes Roman Urdu earnings questions", () => {
  assert(isMonthlyReportQuestion(normalizeText("meri kamai kitni hui")), "Roman Urdu earnings question was not recognized");
});

Deno.test("recognizes Roman Urdu cash movement and receivables", () => {
  const cashText = normalizeText("last month cash flow");
  const dueText = normalizeText("pichlay mahine ka baqaya");
  assert(isMonthlyReportQuestion(cashText), "Cash flow request was not recognized");
  assertRange(resolveRequestedMonth(cashText, december2026), "2026-11-01", "2026-11-30");
  assert(isMonthlyReportQuestion(dueText), "Roman Urdu receivables request was not recognized");
  assertRange(resolveRequestedMonth(dueText, december2026), "2026-11-01", "2026-11-30");
});

Deno.test("recognizes current-month Urdu withdrawals and liabilities", () => {
  const text = normalizeText("اس ماہ کی نکاسی اور واجبات");
  assert(isMonthlyReportQuestion(text), "Urdu withdrawals and liabilities request was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-12-01", "2026-12-31");
});

Deno.test("does not mistake raw material stock for finished goods stock", () => {
  assert(!isStockQuestion(normalizeText("خام مال کا اسٹاک")), "Raw material stock must not map to finished stock");
  assert(!isStockQuestion(normalizeText("raw material stock")), "English raw material stock must not map to finished stock");
  assert(isStockQuestion(normalizeText("finished goods stock")), "Finished goods stock request was not recognized");
  assert(isStockQuestion(normalizeText("stock kitna hai")), "Generic Roman Urdu stock request should use finished-stock summary");
  assert(isStockQuestion(normalizeText("تیار مال کا اسٹاک")), "Urdu finished stock request was not recognized");
});

Deno.test("recognizes Urdu data-quality and reconciliation questions", () => {
  const text = normalizeText("پچھلے مہینے کے ریکارڈ کی جانچ اور غلطیاں");
  assert(isMonthlyReportQuestion(text), "Urdu quality-check request was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-11-01", "2026-11-30");
});

Deno.test("recognizes Roman Urdu business issue and missing-cost questions", () => {
  const text = normalizeText("last month business issues and missing costs");
  assert(isMonthlyReportQuestion(text), "Business issues request was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-11-01", "2026-11-30");
});


Deno.test("detects counter sale questions and resolves supported date formats", () => {
  const now = new Date("2026-12-13T12:00:00+05:00");
  const roman = normalizeText("13 December 2026 counter sale kya thi");
  const urdu = normalizeText("کاؤنٹر سیل کیا تھی");
  assert(isCounterSaleQuestion(roman), "Roman Urdu counter sale should be detected");
  assert(isCounterSaleQuestion(urdu), "Urdu counter sale should be detected");
  assert(resolveRequestedDate(normalizeText("counter sale 2026-12-13"), now) === "2026-12-13", "ISO date should resolve");
  assert(resolveRequestedDate(normalizeText("counter sale 13/12/2026"), now) === "2026-12-13", "day/month/year date should resolve");
  assert(resolveRequestedDate(normalizeText("counter sale ۱۳/۱۲/۲۰۲۶"), now) === "2026-12-13", "Urdu digits should resolve");
  assert(resolveRequestedDate(normalizeText("counter sale 14 December 2026"), now) === null, "Future date should not resolve");
});

Deno.test("recognizes deterministic daily record report intents", () => {
  assert(resolveDailyRecordIntent(normalizeText("product sales 2026-12-13")) === "product_sales", "Product sales intent missing");
  assert(resolveDailyRecordIntent(normalizeText("آج کی پروڈکشن")) === "production", "Production intent missing");
  assert(resolveDailyRecordIntent(normalizeText("خام مال کی خریداری 2026-12-13")) === "raw_material_purchases", "Raw material intent missing");
  assert(resolveDailyRecordIntent(normalizeText("ٹینکر کی خریداری آج")) === "water_tanker_purchases", "Tanker intent missing");
  assert(resolveDailyRecordIntent(normalizeText("اس تاریخ کے اخراجات")) === "business_expenses", "Expenses intent missing");
  assert(resolveDailyRecordIntent(normalizeText("روزانہ آمدن")) === "business_income", "Income intent missing");
  assert(resolveDailyRecordIntent(normalizeText("19L delivery records")) === "deliveries", "Delivery intent missing");
  assert(resolveDailyRecordIntent(normalizeText("daily cash closing")) === "daily_cash_close", "Cash close intent missing");
  assert(resolveDailyRecordIntent(normalizeText("kitne paise bache")) === "daily_cash_close", "Roman Urdu remaining-cash question missing");
  assert(resolveDailyRecordIntent(normalizeText("cash kitna hai")) === "daily_cash_close", "Roman Urdu cash-balance question missing");
  assert(resolveDailyRecordIntent(normalizeText("kitni bottles bani")) === "production", "Roman Urdu bottle production question missing");
  assert(resolveDailyRecordIntent(normalizeText("500ml kitni bottles bechi")) === "product_sales", "Roman Urdu packaged bottle sales question missing");
  assert(resolveDailyRecordIntent(normalizeText("1.5L kitne cartons beche")) === "product_sales", "Roman Urdu carton sales question missing");
});

Deno.test("resolves today and yesterday in Karachi time", () => {
  const now = new Date("2026-12-13T20:30:00Z");
  assert(resolveRequestedDate(normalizeText("today sales"), now) === "2026-12-14", "Today must use Karachi date");
  assert(resolveRequestedDate(normalizeText("yesterday sales"), now) === "2026-12-13", "Yesterday must use Karachi date");
  assert(resolveRequestedDate(normalizeText("آج کی سیل"), now) === "2026-12-14", "Urdu today must resolve");
});

Deno.test("recognizes customer, worker, and store balance lookups", () => {
  const customer = normalizeText("registered customer Muhammad Taqi Mughal ka balance");
  const worker = normalizeText("worker Ahmed Raza ka hisab");
  const store = normalizeText("store Al Madina credit balance");
  assert(resolveEntityBalanceIntent(customer) === "customer_balance", "Customer balance intent missing");
  assert(resolveEntityBalanceIntent(worker) === "worker_balance", "Worker balance intent missing");
  assert(resolveEntityBalanceIntent(store) === "store_credit_balance", "Store credit intent missing");
  assert(extractEntityLookupName(customer, "customer_balance") === "muhammad taqi mughal", "Customer name extraction failed");
  assert(extractEntityLookupName(worker, "worker_balance") === "ahmed raza", "Worker name extraction failed");
  assert(extractEntityLookupName(store, "store_credit_balance") === "al madina", "Store name extraction failed");
  const romanWorker = normalizeText("worker Ahmed ko kitna dena hai");
  const romanCustomer = normalizeText("customer Ali ka khata");
  const romanStore = normalizeText("dokan ka udhar");
  assert(resolveEntityBalanceIntent(romanWorker) === "worker_balance", "Roman Urdu worker payable question missing");
  assert(resolveEntityBalanceIntent(romanCustomer) === "customer_balance", "Roman Urdu customer khata question missing");
  assert(resolveEntityBalanceIntent(romanStore) === "store_credit_balance", "Roman Urdu shop credit question missing");
  assert(extractEntityLookupName(romanWorker, "worker_balance") === "ahmed", "Roman Urdu worker name extraction failed");
  assert(extractEntityLookupName(romanCustomer, "customer_balance") === "ali", "Roman Urdu customer name extraction failed");
  assert(extractEntityLookupName(romanStore, "store_credit_balance") === "", "Generic shop credit question must not fabricate a name");
  const romanSupplier = normalizeText("supplier Ahmed ko kitna dena hai");
  assert(resolveEntityBalanceIntent(romanSupplier) === "supplier_history", "Roman Urdu supplier payable question should route to purchase history with a limitation note");
  assert(extractEntityLookupName(romanSupplier, "supplier_history") === "ahmed", "Roman Urdu supplier name extraction failed");
});

Deno.test("recognizes overall shop credit and overdue summaries", () => {
  assert(resolveEntityBalanceIntent(normalizeText("all shops total outstanding credit")) === "store_credit_overview", "English overall shop credit intent missing");
  assert(resolveEntityBalanceIntent(normalizeText("sab dukanon ka total udhar")) === "store_credit_overview", "Roman Urdu overall shop credit intent missing");
  assert(resolveEntityBalanceIntent(normalizeText("تمام دکانوں کا کل بقایا")) === "store_credit_overview", "Urdu overall shop credit intent missing");
  assert(resolveEntityBalanceIntent(normalizeText("shop Al Madina credit balance")) === "store_credit_balance", "Named shop balance must remain a single-shop lookup");
});

Deno.test("recognizes shop credit statements and payment history", () => {
  const english = normalizeText("shop Al Madina payment history");
  const urdu = normalizeText("دکان المدینہ کی ادھار وصولیوں کی ہسٹری");
  assert(resolveEntityBalanceIntent(english) === "store_credit_history", "English shop payment history intent missing");
  assert(resolveEntityBalanceIntent(urdu) === "store_credit_history", "Urdu shop payment history intent missing");
  assert(extractEntityLookupName(english, "store_credit_history") === "al madina", "English shop history name extraction failed");
  assert(extractEntityLookupName(urdu, "store_credit_history") === "المدینہ", "Urdu shop history name extraction failed");
});

Deno.test("asks for a name when a balance lookup is generic", () => {
  const text = normalizeText("customer balance batao");
  assert(resolveEntityBalanceIntent(text) === "customer_balance", "Generic customer balance should be recognized");
  assert(extractEntityLookupName(text, "customer_balance") === "", "Generic request must not fabricate a name");
});

Deno.test("recognizes tank balance and owner withdrawal history questions", () => {
  assert(resolveDailyRecordIntent(normalizeText("ٹنکی میں کتنا پانی ہے")) === "tank_balance", "Tank balance intent missing");
  assert(resolveDailyRecordIntent(normalizeText("water tank balance")) === "tank_balance", "English tank balance intent missing");
  assert(resolveDailyRecordIntent(normalizeText("tanki mein kitna pani hai")) === "tank_balance", "Roman Urdu tank water question missing");
  assert(resolveDailyRecordIntent(normalizeText("tanki ka balance batao")) === "tank_balance", "Roman Urdu tank balance question missing");
  assert(resolveDailyRecordIntent(normalizeText("Tank A mein kitna paani hai")) === "tank_balance", "Roman Urdu named tank question missing");
  assert(resolveDailyRecordIntent(normalizeText("pani ki tanki ka balance")) === "tank_balance", "Roman Urdu water tank balance phrase missing");
  assert(resolveDailyRecordIntent(normalizeText("tanki mein pani bharna hai")) !== "tank_balance", "Tank filling action must not be mistaken for a balance lookup");
  assert(resolveDailyRecordIntent(normalizeText("مالک کی نکاسی کی ہسٹری")) === "owner_withdrawals", "Owner withdrawal intent missing");
  assert(resolveDailyRecordIntent(normalizeText("who withdrew money")) === "owner_withdrawals", "English withdrawal intent missing");
});

Deno.test("recognizes raw material stock without confusing it with finished stock", () => {
  assert(resolveDailyRecordIntent(normalizeText("خام مال کا اسٹاک")) === "raw_material_stock", "Urdu raw stock intent missing");
  assert(resolveDailyRecordIntent(normalizeText("raw material stock")) === "raw_material_stock", "English raw stock intent missing");
  assert(!isStockQuestion(normalizeText("خام مال کا اسٹاک")), "Raw stock must not be treated as finished stock");
});

Deno.test("distinguishes raw material purchase commands from workflow questions", () => {
  assert(isRawMaterialPurchaseCommand(normalizeText("آج 500ml بوتل 1000 عدد 5000 روپے نقد خریداری درج کرو")), "Urdu purchase command missing");
  assert(isRawMaterialPurchaseCommand(normalizeText("record raw material purchase of 1000 bottles")), "English purchase command missing");
  assert(isRawMaterialPurchaseCommand(normalizeText("500ml botal 1000 pieces 5000 cash khareedari darj kar do")), "Roman Urdu purchase command missing");
  assert(!isRawMaterialPurchaseCommand(normalizeText("how do I record a raw material purchase")), "How-to question must not create a draft");
  assert(!isRawMaterialPurchaseCommand(normalizeText("خام مال کی خریداری کا طریقہ سمجھائیں")), "Urdu how-to question must not create a draft");
});

Deno.test("recognizes named registered and unregistered customer account history", () => {
  const text = normalizeText("registered customer Muhammad Taqi Mughal account history");
  assert(resolveEntityBalanceIntent(text) === "customer_history", "Customer history intent missing");
  assert(extractEntityLookupName(text, "customer_history") === "muhammad taqi mughal", "Customer history name extraction failed");
  assert(resolveEntityBalanceIntent(normalizeText("گاہک محمد طقی مغل کا مکمل کھاتہ دکھائیں")) === "customer_history", "Urdu customer history intent missing");
});

Deno.test("recognizes named supplier purchase history without claiming supplier payable balance", () => {
  const text = normalizeText("supplier Ahmed Raza purchase history");
  assert(resolveEntityBalanceIntent(text) === "supplier_history", "Supplier history intent missing");
  assert(extractEntityLookupName(text, "supplier_history") === "ahmed raza", "Supplier name extraction failed");
  assert(resolveEntityBalanceIntent(normalizeText("سپلائر احمد کی خریداری کا ریکارڈ")) === "supplier_history", "Urdu supplier history intent missing");
});


Deno.test("recognizes daily cash closing history in Urdu, Roman Urdu, and English", () => {
  assert(resolveDailyRecordIntent(normalizeText("روزانہ کیش کلوزنگ کی ہسٹری")) === "daily_cash_close_history", "Urdu daily cash close history missing");
  assert(resolveDailyRecordIntent(normalizeText("daily cash closing history")) === "daily_cash_close_history", "English daily cash close history missing");
  assert(resolveDailyRecordIntent(normalizeText("cash close history")) === "daily_cash_close_history", "Short cash close history missing");
});

Deno.test("recognizes monthly closing history in Urdu, Roman Urdu, and English", () => {
  assert(resolveDailyRecordIntent(normalizeText("ماہانہ بندش کی ہسٹری")) === "monthly_closing", "Urdu monthly close history missing");
  assert(resolveDailyRecordIntent(normalizeText("pichlay mahine ki monthly closing history")) === "monthly_closing", "Roman Urdu monthly close history missing");
  assert(resolveDailyRecordIntent(normalizeText("monthly close history")) === "monthly_closing", "English monthly close history missing");
});

Deno.test("recognizes Urdu and English product return history requests", () => {
  assert(resolveDailyRecordIntent(normalizeText("آج پروڈکٹ ریٹرن کا ریکارڈ دکھاؤ")) === "product_returns", "Urdu product return intent missing");
  assert(resolveDailyRecordIntent(normalizeText("show product returns")) === "product_returns", "English product return intent missing");
});


Deno.test("recognizes Urdu and English finished stock adjustment history requests", () => {
  assert(resolveDailyRecordIntent(normalizeText("آج اسٹاک کی ایڈجسٹمنٹ دکھاؤ")) === "stock_adjustments", "Urdu stock adjustment intent missing");
  assert(resolveDailyRecordIntent(normalizeText("show stock adjustments")) === "stock_adjustments", "English stock adjustment intent missing");
});

Deno.test("returns deterministic replies to standalone greetings only", () => {
  assert(resolveGreetingReply("السلام علیکم") === "وعلیکم السلام! فرمائیے، میں کس کام میں مدد کروں؟", "Urdu salam greeting failed");
  assert(resolveGreetingReply("سلام")?.startsWith("وعلیکم السلام") === true, "Short Urdu salam greeting failed");
  assert(resolveGreetingReply("Assalam o Alaikum")?.startsWith("Wa Alaikum Assalam") === true, "Roman Urdu salam greeting failed");
  assert(resolveGreetingReply("AOA")?.startsWith("Wa Alaikum Assalam") === true, "AOA greeting failed");
  assert(resolveGreetingReply("Hello") === "Hello! How can I help?", "English greeting failed");
  assert(resolveGreetingReply("salam aaj ki counter sale batao") === null, "Greeting plus business question must continue to report routing");
  assert(resolveGreetingReply("hi, show stock") === null, "Greeting plus stock question must continue to report routing");
});
