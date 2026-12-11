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

export function isStockQuestion(text: string): boolean {
  return /\b(finished stock|finished goods|finished product stock|ready stock|tayyar stock|tayyar maal|tayyar maal ka stock|maujooda tayyar maal)\b/.test(text) ||
    /(تیار مال|تیار شدہ مال|موجودہ تیار مال|تیار اسٹاک|تیار مال کا اسٹاک)/.test(text);
}

export function isMonthlyReportQuestion(text: string): boolean {
  return /\b(profit|p&l|monthly review|monthly report|business review|business summary|report|account|accounts|cash flow|cash movement|cash outflow|collections|receivables|payables|withdrawals|income|expenses|alerts|issues|warnings|data quality|data check|reconciliation|missing costs|last month|previous month|this month|current month|is mahine|iss mahine|is mahiny|iss mahiny|is mahina|current mahina|pichlay mahine|pichle mahine|guzishta mahine|wasooli|wusooli|baqaya|wajibat|nikasi|aamdani|kharcha|kharchay|hisab|hisab kitab|mahine ka hisab|munafa|munafah|masail|ghalti|ghaltiyan|jaanch|khami|khamiyaan)\b/.test(text) ||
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
