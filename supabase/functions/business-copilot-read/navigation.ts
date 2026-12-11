export type NavigationTarget = { module: string; title: string };
export type NavigationResolution =
  | { kind: "target"; target: NavigationTarget }
  | { kind: "ambiguous" }
  | { kind: "not_found" }
  | null;

const TARGETS: Array<NavigationTarget & { pattern: RegExp }> = [
  { module: "customers", title: "گاہکوں کا ریکارڈ", pattern: /\b(customers?|customer records?)\b|گاہک|کسٹمر/ },
  { module: "stores", title: "دکانوں کا رجسٹر", pattern: /\b(stores?|store register)\b|دکان/ },
  { module: "delivery", title: "19L ڈلیوری", pattern: /\b(delivery|19l delivery)\b|ڈلیوری|ڈیلیوری/ },
  { module: "sales", title: "سیل", pattern: /\b(sales?|selling)\b|فروخت|سیل/ },
  { module: "finished", title: "تیار مال", pattern: /\b(finished stock|finished goods|finished goods stock)\b|تیار مال|تیار اسٹاک/ },
  { module: "finance", title: "منافع / نقصان", pattern: /\b(profit and loss|p&l|finance|financial report|reports?)\b|منافع نقصان|مالیاتی رپورٹ|رپورٹس/ },
  { module: "expenses", title: "اخراجات", pattern: /\b(expenses?|expense records?)\b|اخراجات|کاروباری خرچ/ },
  { module: "income", title: "آمدن", pattern: /\b(income|other income)\b|آمدن|آمدنی/ },
  { module: "raw", title: "خام مال", pattern: /\b(raw materials?|raw material stock|materials)\b|خام مال|بوتل|ڈھکن|اسٹیکر/ },
  { module: "tanker", title: "پانی اسٹاک", pattern: /\b(tanker|water purchase|water stock)\b|ٹینکر|پانی کی خریداری|پانی اسٹاک/ },
  { module: "returns", title: "خراب مال واپسی", pattern: /\b(returns?|damaged stock return)\b|واپسی|خراب مال/ },
  { module: "workers", title: "ورکر لیجر", pattern: /\b(workers?|worker ledger|labor ledger)\b|ورکر|مزدور|مزدوری/ },
  { module: "dailyCashClose", title: "روزانہ کلوزنگ", pattern: /\b(daily cash close|cash closing|daily closing)\b|روزانہ کلوزنگ|روزانہ نقدی کلوزنگ/ },
  { module: "monthClose", title: "ماہانہ کلوزنگ", pattern: /\b(month close|monthly close|month closing)\b|ماہانہ کلوزنگ|مہینہ بند/ },
  { module: "ownerWithdrawals", title: "نکاسی کا ریکارڈ", pattern: /\b(owner withdrawals|withdrawals)\b|نکاسی|مالک کی نکاسی/ },
  { module: "lowStock", title: "کم اسٹاک وارننگ", pattern: /\b(low stock|stock alert)\b|کم اسٹاک|اسٹاک وارننگ/ },
  { module: "billing", title: "ماہانہ بل", pattern: /\b(billing|monthly bills?|bills?)\b|بلنگ|ماہانہ بل/ },
  { module: "complaints", title: "گاہک شکایات", pattern: /\b(complaints?|customer complaints)\b|شکایت|شکایات/ },
  { module: "settings", title: "ترتیبات", pattern: /\b(settings|control center)\b|ترتیبات|کنٹرول سینٹر/ },
];

export function resolveNavigation(text: string): NavigationResolution {
  const asksToOpen =
    /\b(open|go to|navigate to|open module|show module)\b/.test(text) ||
    /(کھولیں|کھولو|ماڈیول پر جائیں|لے جائیں|کھول کر دکھائیں)/.test(text);

  if (!asksToOpen) return null;

  const matches = TARGETS.filter(target => target.pattern.test(text));
  if (matches.length === 1) {
    return {
      kind: "target",
      target: { module: matches[0].module, title: matches[0].title },
    };
  }
  if (matches.length > 1) return { kind: "ambiguous" };
  return { kind: "not_found" };
}
