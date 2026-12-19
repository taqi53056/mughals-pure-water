export const TIME_ZONE = "Asia/Karachi";

export function karachiDateParts(date = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function monthRange(year: number, month: number, now: Date) {
  if (!Number.isInteger(year) || year < 2020 ||
      !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  const today = karachiDateParts(now);
  if (year > today.year || (year === today.year && month > today.month)) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(lastDay)}`,
  };
}

export function normalizeText(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("ur-PK")
    .replace(/[؟?!،,؛;۔]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveGreetingReply(value: string): string | null {
  const text = normalizeText(value);
  if (/^(السلام علیکم|اسلام علیکم|سلام علیکم|سلام|assalamu alaikum|assalam o alaikum|assalamualaikum|salam alaikum|salaam alaikum|salam|aoa)$/.test(text)) {
    return /^(assalamu alaikum|assalam o alaikum|assalamualaikum|salam alaikum|salaam alaikum|salam|aoa)$/.test(text)
      ? "Wa Alaikum Assalam! Batayein, main kis kaam mein madad karoon?"
      : "وعلیکم السلام! فرمائیے، میں کس کام میں مدد کروں؟";
  }
  if (/^(وعلیکم السلام|وعلیکم السلام ورحمۃ اللہ|wa alaikum assalam|walaikum assalam)$/.test(text)) {
    return /^(wa alaikum assalam|walaikum assalam)$/.test(text)
      ? "Ji, batayein. Main aap ki kya madad kar sakta hoon?"
      : "جی، فرمائیے۔ میں کیا مدد کر سکتا ہوں؟";
  }
  if (/^(hi|hello|hey|good morning|good afternoon|good evening)$/.test(text)) {
    return "Hello! How can I help?";
  }
  return null;
}

export function isRawMaterialPurchaseCommand(text: string): boolean {
  const hasMaterial = /\b(raw material|bottle|cap|carton|tape|sticker|botal|dhakkan|kacha maal)\b/.test(text) ||
    /(خام مال|بوتل|ڈھکن|کارٹن|ٹیپ|اسٹیکر)/.test(text);
  const hasPurchase = /\b(purchase|purchased|buy|bought|khareedari|khareed|kharidi)\b/.test(text) ||
    /(خریداری|خرید|خریدا)/.test(text);
  const hasAction = /\b(add|record|save|enter|log|darj karo|darj kar do|likh do|kar do|shamil karo)\b/.test(text) ||
    /(درج کرو|درج کریں|محفوظ کرو|محفوظ کریں|اندراج کرو|اندراج کریں|لکھ دو|شامل کرو)/.test(text);
  const isHowTo = /\b(how to|how do i|how can i|kaise|kis tarah|tareeqa|samjhao|bataye)\b/.test(text) ||
    /(کیسے|کس طرح|طریقہ|سمجھائیں|بتائیں)/.test(text);
  return hasMaterial && hasPurchase && hasAction && !isHowTo;
}

export type EntityBalanceIntent = "customer_balance" | "worker_balance" | "store_credit_balance" | "store_credit_history" | "store_credit_overview" | "customer_history" | "supplier_history";

export function resolveEntityBalanceIntent(text: string): EntityBalanceIntent | null {
  if (/(all shops|all stores|total shops|total stores|overall shop|overall store|shop credit total|total shop credit|total store credit|sab dukan|tamam dukan|kul dukan|sab shops|tamam shops|تمام دکانوں|سب دکانوں|تمام دکان|سب دکان|دکانوں کا کل|دکانوں کے کل|مجموعی دکان|کل دکانوں کا ادھار|مجموعی ادھار|کل ادھار)/.test(text)) return "store_credit_overview";
  if (/(store|shop|dokan|dukan|دکان|اسٹور).*(history|statement|invoice|invoices|receipt|receipts|payment history|payments|sales|ledger|record|hisab|khata|khate|histry|وصولی|وصولیوں|رسید|رسیدیں|فروخت|سیل|ہسٹری|ریکارڈ|کھاتہ|حساب)|(history|statement|invoice|invoices|receipt|receipts|payment history|payments|sales|ledger|record|hisab|khata|khate|وصولی|وصولیوں|رسید|رسیدیں|فروخت|سیل|ہسٹری|ریکارڈ|کھاتہ|حساب).*(store|shop|dokan|dukan|دکان|اسٹور)/.test(text)) return "store_credit_history";
  if (/(store|shop|dokan|dukan|دکان).*(credit|balance|due|outstanding|udhar|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|بقایا|بیلنس)|(credit|udhar|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|بقایا|بیلنس).*(store|shop|dokan|dukan|دکان)/.test(text)) return "store_credit_balance";
  if (/(worker|staff|labou?r|wage|salary|mazdoor|mazdoori|اجرت|مزدوری|ورکر|مزدور).*(balance|due|outstanding|ledger|hisab|khata|khate|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|baqaya|بقایا|بیلنس|حساب)|(balance|due|outstanding|ledger|hisab|khata|khate|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|baqaya|بقایا|بیلنس|حساب).*(worker|staff|labou?r|wage|salary|mazdoor|mazdoori|ورکر|مزدور)/.test(text)) return "worker_balance";
  if (/(supplier|vendor|سپلائر|فراہم کنندہ).*(history|purchase|purchases|record|balance|due|outstanding|ledger|hisab|khata|khate|kitna dena|kitni deni|dena hai|خریداری|خرید|ریکارڈ|ہسٹری)|(history|purchase history|purchases|balance|due|outstanding|ledger|hisab|khata|khate|kitna dena|kitni deni|dena hai|خریداری|خرید|ریکارڈ|ہسٹری).*(supplier|vendor|سپلائر|فراہم کنندہ)/.test(text)) return "supplier_history";
  if (/(customer|registered customer|unregistered customer|account|گاہک|کسٹمر).*(history|statement|monthly bills?|payment history|delivery history|receipts|complete account|مکمل کھاتہ|کھاتے کی ہسٹری|اکاؤنٹ ہسٹری|بلوں کی تفصیل|وصولیوں کی تفصیل|سپلائی کی ہسٹری)|(history|statement|monthly bills?|payment history|delivery history|receipts|complete account|مکمل کھاتہ|کھاتے کی ہسٹری|اکاؤنٹ ہسٹری|بلوں کی تفصیل|وصولیوں کی تفصیل|سپلائی کی ہسٹری).*(customer|registered customer|unregistered customer|account|گاہک|کسٹمر)/.test(text)) return "customer_history";
  if (/(customer|registered customer|unregistered customer|account|گاہک|کسٹمر).*(balance|due|outstanding|ledger|hisab|khata|khate|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|baqaya|wasooli|بقایا|بیلنس|کھاتہ|حساب|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|وصولی)|(balance|due|outstanding|ledger|hisab|khata|khate|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|baqaya|wasooli|بقایا|بیلنس|کھاتہ|حساب|kitna dena|kitni deni|kitna lena|kitni leni|dena hai|lena hai|وصولی).*(customer|registered customer|unregistered customer|account|گاہک|کسٹمر)/.test(text)) return "customer_balance";
  return null;
}

export function extractEntityLookupName(text: string, intent: EntityBalanceIntent): string {
  let value = text;
  const common = "what|is|the|of|for|please|show|tell|me|how|much|current|registered|unregistered|monthly|customer|account|balance|due|outstanding|ledger|history|statement|bill|bills|payment|payments|receipt|receipts|delivery|deliveries|supply|complete|full|supplier|vendor|purchase|purchases|raw|material|materials|tanker|water|worker|staff|labor|labour|wage|salary|store|shop|credit|udhar|batao|btao|bataye|kitna|kitni|dena|deni|lena|leni|dokan|dukan|mazdoor|mazdoori|ko|se|hai|ka|ki|ke|hisab|khata|baqaya|wusooli|wasooli";
  value = value.replace(new RegExp(`\\b(${common})\\b`, "gi"), " ");
  value = value.replace(/گاہک|کسٹمر|رجسٹرڈ|غیر رجسٹرڈ|ماہانہ|اکاؤنٹ|کھاتوں|کھاتہ|بیلنس|بقایا|واجبات|حساب|وصولیوں|وصولی|ادائیگیوں|ادائیگیاں|ہسٹری|تاریخ وار|مکمل|تفصیل|بل|بلوں|رسیدوں|رسیدیں|رسید|ڈلیوری|سپلائی|سپلائر|فراہم کنندہ|خریداری|خرید|خام مال|ٹینکر|پانی|ریکارڈ|ورکر|مزدور|مزدوری|اجرت|تنخواہ|دکانوں|دکان|اسٹور|ادھار|کریڈٹ|بتائیں|بتاؤ|بتا|کتنا|کتنی|ہے|کا|کی|کے|مجھے|ذرا|دکھائیں|دکھاؤ|کیا/g, " ");
  if (intent === "store_credit_balance" || intent === "store_credit_history") value = value.replace(/business|mpw/g, " ");
  return value.replace(/[؟?!،,؛;۔:]/g, " ").replace(/\s+/g, " ").trim();
}

export type DailyRecordIntent =
  | "product_sales"
  | "production"
  | "raw_material_purchases"
  | "water_tanker_purchases"
  | "business_expenses"
  | "business_income"
  | "deliveries"
  | "monthly_closing"
  | "daily_cash_close"
  | "daily_cash_close_history"
  | "tank_balance"
  | "owner_withdrawals"
  | "product_returns"
  | "stock_adjustments"
  | "raw_material_stock";

export function resolveDailyRecordIntent(text: string): DailyRecordIntent | null {
  if (/\b(raw material stock|raw materials stock|current raw stock)\b/.test(text) ||
      /(خام مال کا اسٹاک|خام مال کا باقی اسٹاک|موجودہ خام مال|خام مال کتنے باقی)/.test(text)) return "raw_material_stock";

  if (/\b(tank balance|water tank balance|how much water in tank)\b/.test(text) ||
      /\b(?:tank|tanki|tankay)\b.{0,40}\b(?:balance|level|kitna|kitni|kitne|remaining|left|bacha|baqi)\b|\b(?:water|pani|paani)\b.{0,40}\b(?:tank|tanki|tankay|kitna|kitni|kitne|balance|level|remaining|left|bacha|baqi)\b/i.test(text) ||
      /(ٹنکی کا بیلنس|ٹنکی میں کتنا پانی|دکان والی ٹنکی|پروڈکشن والی ٹنکی|پانی کی ٹنکی کا حساب)/.test(text)) return "tank_balance";
  if (/\b(stock adjustments?|inventory adjustments?|stock corrections?)\b/.test(text) ||
      /(اسٹاک کی ایڈجسٹمنٹ|اسٹاک میں کمی بیشی|اسٹاک کی درستگی|اسٹاک کا فرق|مال کی کمی بیشی|اسٹاک ایڈجسٹمنٹ)/.test(text)) return "stock_adjustments";
  if (/\b(product returns?|returned products?|customer returns?)\b/.test(text) ||
      /(پروڈکٹ ریٹرن|مصنوعات کی واپسی|واپس آنے والی بوتلیں|واپس شدہ مال|واپسی کا ریکارڈ|ریٹرن کا ریکارڈ)/.test(text)) return "product_returns";
  if (/\b(owner withdrawals?|withdrawal history|who withdrew)\b/.test(text) ||
      /(مالک کی نکاسی|مالکان کی نکاسی|نکاسی کی ہسٹری|کس نے کتنی رقم نکالی|رقم کس نے نکالی)/.test(text)) return "owner_withdrawals";

  if (/\b(product sales?|packaged sales?|bottled product sales?)\b/.test(text) ||
      (!/\b19\s*l\b/.test(text) && /\b(?:500ml|1\.5l|6l|cartons?|packs?)\b.{0,35}\b(?:sold|sell|sale|bechi|beche|becha|bechay|bikri|bikay)\b|\b(?:sold|sell|sale|bechi|bechay|bikri|bikay)\b.{0,35}\b(?:500ml|1\.5l|6l|cartons?|packs?)\b/i.test(text)) ||
      /(مصنوعات کی سیل|پیک شدہ مصنوعات کی فروخت|پروڈکٹ سیل|بوتلوں کی سیل)/.test(text)) return "product_sales";
  if (/\b(production|manufacturing|made today)\b/.test(text) ||
      /\b(?:bottles?|botal|botalen|botalain)\b.{0,30}\b(?:bani|banayi|bana|tayyar|tayyar hui)\b|\b(?:bani|banayi|bana|tayyar hui)\b.{0,30}\b(?:bottles?|botal|botalen|botalain)\b/i.test(text) ||
      /(پروڈکشن|پیداوار|تیار کیا)/.test(text)) return "production";
  if (/\b(raw material purchases?|material purchases?)\b/.test(text) ||
      /(خام مال).*(خرید|خریدار|اندراج|ریکارڈ)|(خرید|خریدار|اندراج|ریکارڈ).*(خام مال)/.test(text)) return "raw_material_purchases";
  if (/\b(water tanker purchases?|tanker purchase|water purchase)\b/.test(text) ||
      /(ٹینکر|ٹنکر).*(خرید|خریدار|اندراج|ریکارڈ)|(پانی کی خرید|پانی خریدا)/.test(text)) return "water_tanker_purchases";
  if (/\b(daily expenses?|expense entries)\b/.test(text) ||
      /(روزانہ اخراجات|اس تاریخ کے اخراجات|اس دن کے اخراجات|خرچوں کا ریکارڈ|اخراجات کی تفصیل)/.test(text)) return "business_expenses";
  if (/\b(other income|daily income|income entries)\b/.test(text) ||
      /(دیگر آمدن|روزانہ آمدن|آمدن کا ریکارڈ|آمدن کی تفصیل)/.test(text)) return "business_income";
  if (/\b(19l deliveries|delivery records|daily deliveries)\b/.test(text) ||
      /(19 ?لیٹر ڈلیوری|19 ?ایل ڈلیوری|ڈلیوری کا ریکارڈ|ڈلیوری کی تفصیل|سپلائی کا ریکارڈ)/.test(text)) return "deliveries";
  if (/\b(monthly close|month closing|monthly closing|month close history|monthly closing history|closed months)\b/.test(text) ||
      /(ماہانہ بندش|ماہانہ کلوزنگ|مہینے کی بندش|مہینے کی کلوزنگ|بند شدہ مہینے|ماہانہ بندش کی ہسٹری|ماہانہ کلوزنگ کی ہسٹری)/.test(text)) return "monthly_closing";
  if (/\b(daily cash close|cash closing|cash close)\b.{0,30}\b(history|records|log|list)\b|\b(history|records|log|list)\b.{0,30}\b(daily cash close|cash closing|cash close)\b/.test(text) ||
      /(روزانہ کیش کلوزنگ کی ہسٹری|کیش کلوزنگ کی ہسٹری|روزانہ کیش بندش کی ہسٹری|کیش بندش کا ریکارڈ|کیش کلوزنگ کے ریکارڈ)/.test(text)) return "daily_cash_close_history";
  if (/\b(daily cash close|cash closing|cash close record|cash balance|cash left|kitna cash|cash kitna|kitne paise|paisa kitna|paise kitne|kitna paisa bacha|kitne paise bache|paisa baqi|paise baqi)\b/.test(text) ||
      /(کتنے پیسے باقی|پیسے کتنے|کتنا نقد|نقدی کتنی|کیش کتنا|کتنی رقم باقی|کتنا پیسہ بچا|روزانہ کیش کلوزنگ|روزانہ کیش بندش|کیش کلوزنگ کا ریکارڈ|روزانہ نقد بندش)/.test(text)) return "daily_cash_close";
  return null;
}

export function isStockQuestion(text: string): boolean {
  if (/\b(raw material stock|raw materials stock|current raw stock|raw stock|kacha maal)\b|خام مال/.test(text)) return false;
  return /\b(finished stock|finished goods|finished product stock|ready stock|tayyar stock|tayyar maal|tayyar maal ka stock|maujooda tayyar maal|stock kitna|kitna stock|stock balance|inventory|stock)\b/.test(text) ||
    /(تیار مال|تیار شدہ مال|موجودہ تیار مال|تیار اسٹاک|تیار مال کا اسٹاک|اسٹاک کتنا|کتنا اسٹاک)/.test(text);
}

const URDU_DIGITS: Record<string, string> = { "۰":"0", "۱":"1", "۲":"2", "۳":"3", "۴":"4", "۵":"5", "۶":"6", "۷":"7", "۸":"8", "۹":"9" };

export function isCounterSaleQuestion(text: string): boolean {
  return /\b(counter sales?|counter receipts?|daily counter|counter collection)\b/.test(text) ||
    /(کاؤنٹر|کاؤنٹر).*(سیل|فروخت|وصولی|آمدن)|(سیل|فروخت|وصولی).*(کاؤنٹر|کاؤنٹر)/.test(text);
}

export function resolveRequestedDate(text: string, now = new Date()): string | null {
  const normalized = text.replace(/[۰-۹]/g, digit => URDU_DIGITS[digit]);
  const today = karachiDateParts(now);
  if (/\b(today|aaj)\b/.test(normalized) || /آج/.test(normalized)) {
    return `${today.year}-${pad2(today.month)}-${pad2(today.day)}`;
  }
  if (/\b(yesterday)\b/.test(normalized) || /گزشتہ روز/.test(normalized)) {
    const previous = new Date(Date.UTC(today.year, today.month - 1, today.day - 1));
    return `${previous.getUTCFullYear()}-${pad2(previous.getUTCMonth() + 1)}-${pad2(previous.getUTCDate())}`;
  }
  const monthNames: Record<string, string> = {
    january:"01", jan:"01", february:"02", feb:"02", march:"03", mar:"03",
    april:"04", apr:"04", may:"05", june:"06", jun:"06", july:"07", jul:"07",
    august:"08", aug:"08", september:"09", sep:"09", october:"10", oct:"10",
    november:"11", nov:"11", december:"12", dec:"12",
  };
  let match = normalized.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  let year:number, month:number, day:number;
  if (match) {
    year=Number(match[1]); month=Number(match[2]); day=Number(match[3]);
  } else {
    match = normalized.match(/\b(0?[1-9]|[12]\d|3[01])[-/](0?[1-9]|1[0-2])[-/](20\d{2})\b/);
    if (match) {
      day=Number(match[1]); month=Number(match[2]); year=Number(match[3]);
    } else {
      match = normalized.match(/\b(0?[1-9]|[12]\d|3[01])\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|october|oct|november|nov|december|dec)\s+(20\d{2})\b/);
      if (!match) return null;
      day=Number(match[1]); month=Number(monthNames[match[2]]); year=Number(match[3]);
    }
  }
  const candidate = new Date(Date.UTC(year, month-1, day));
  if (candidate.getUTCFullYear()!==year || candidate.getUTCMonth()!==month-1 || candidate.getUTCDate()!==day) return null;
  if (year>today.year || (year===today.year && (month>today.month || (month===today.month && day>today.day)))) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function isMonthlyReportQuestion(text: string): boolean {
  return /\b(profit|p&l|monthly review|monthly report|business review|business summary|report|account|accounts|cash flow|cash movement|cash outflow|collections|receivables|payables|withdrawals|income|expenses|alerts|issues|warnings|data quality|data check|reconciliation|missing costs|last month|previous month|this month|current month|is mahine|iss mahine|is mahiny|iss mahiny|is mahina|current mahina|pichlay mahine|pichle mahine|guzishta mahine|wasooli|wusooli|baqaya|wajibat|nikasi|kamai|kamayi|kamaya|aamdani|kharcha|kharchay|hisab|hisab kitab|mahine ka hisab|munafa|munafah|masail|ghalti|ghaltiyan|jaanch|khami|khamiyaan)\b/.test(text) ||
    /(منافع|ماہانہ رپورٹ|ماہانہ جائزہ|کاروباری رپورٹ|کاروباری حساب|اس ماہ کی رپورٹ|اس مہینے کی رپورٹ|اس مہینے کا حساب|پچھلے مہینے کی رپورٹ|پچھلے ماہ کی رپورٹ|گزشتہ ماہ کی رپورٹ|گزشتہ مہینے کی رپورٹ|وصولی|وصولیاں|بقایا|واجبات|نکاسی|نقدی|نقدی کی حرکت|کیش فلو|آمدن|اخراجات|حساب کتاب|مالیاتی|مالی رپورٹ|الرٹ|الرٹس|مسائل|غلطیاں|جانچ|تضاد|خرابیاں|کوالٹی|ڈیٹا کی جانچ|ریکارڈ کی جانچ|غائب لاگتیں)/.test(text);
}

export function resolveRequestedMonth(text: string, now = new Date()) {
  const explicit = text.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])\b/);
  if (explicit) return monthRange(Number(explicit[1]), Number(explicit[2]), now);

  const monthNames: Record<string, number> = {
    january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
    april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
    august: 8, aug: 8, september: 9, sep: 9, october: 10, oct: 10,
    november: 11, nov: 11, december: 12, dec: 12,
  };
  const namedMonth = text.match(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|october|oct|november|nov|december|dec)\s+(20\d{2})\b/);
  if (namedMonth) return monthRange(Number(namedMonth[2]), monthNames[namedMonth[1]], now);

  const today = karachiDateParts(now);
  const currentMonth = monthRange(today.year, today.month, now);
  if (/\b(this month|current month|is mahine|iss mahine|is mahiny|iss mahiny|is mahina|current mahina)\b/.test(text) ||
      /(اس ماہ|اس مہینے|موجودہ ماہ|اسی مہینے)/.test(text)) {
    return currentMonth;
  }

  if (/\b(last month|previous month|pichlay mahine|pichle mahine|guzishta mahine|pichlay mahiny|pichle mahiny)\b/.test(text) ||
      /(گزشتہ ماہ|پچھلے ماہ|پچھلے مہینے|گزشتہ مہینے)/.test(text)) {
    const previous = new Date(Date.UTC(today.year, today.month - 2, 1));
    return monthRange(previous.getUTCFullYear(), previous.getUTCMonth() + 1, now);
  }

  return null;
}

export function isCustomerOrderRequestsQuestion(value: string): boolean {
  const text = normalizeText(value);
  const hasCustomer = /(customer|customers|گاہک|کسٹمر)/.test(text);
  const hasRequest = /(requests?|request queue|order requests?|delivery requests?|pending orders?|darkhwast|darkhwastein|آرڈر کی درخواست|آرڈر درخواست|ڈلیوری کی درخواست|ڈلیوری درخواست|کسٹمر کی درخواست|گاہک کی درخواست|درخواستیں|درخواستوں)/.test(text);
  const hasExplicitOrderRequest = /\b(order|delivery)\b.{0,25}\brequests?\b|آرڈر.{0,25}درخواست|ڈلیوری.{0,25}درخواست|19l.{0,20}درخواست/.test(text);
  return (hasCustomer && hasRequest) || hasExplicitOrderRequest;
}
