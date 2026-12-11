import { createClient } from "npm:@supabase/supabase-js@2";

const APP_ORIGIN = "https://taqi53056.github.io";
const MAX_BODY_BYTES = 4096;
const MAX_TEXT_LENGTH = 2000;
const TIME_ZONE = "Asia/Karachi";

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  });
  if (origin === APP_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", APP_ORIGIN);
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, x-client-info, content-type");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function karachiDateParts(date = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function monthRange(year: number, month: number) {
  if (!Number.isInteger(year) || year < 2020 ||
      !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  const today = karachiDateParts();
  if (year > today.year || (year === today.year && month > today.month)) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(lastDay)}`,
  };
}

function normalizeText(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("ur-PK")
    .replace(/[؟?!،,؛;۔]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isStockQuestion(text: string): boolean {
  return /\b(stock|finished stock|maujooda stock|kitna stock|stock kitna)\b/.test(text) ||
    /(اسٹاک|تیار مال|موجودہ مال|کتنا مال|کتنا اسٹاک)/.test(text);
}

function isMonthlyReportQuestion(text: string): boolean {
  return /\b(profit|p&l|monthly review|monthly report|business review|this month report|current month report|last month report|previous month report|is mahine ki report|iss mahine ki report|munafa|munafah|hisab|mahine ka hisab|pichlay mahine|pichle mahine|guzishta mahine)\b/.test(text) ||
    /(منافع|ماہانہ رپورٹ|ماہانہ جائزہ|کاروباری رپورٹ|اس ماہ کی رپورٹ|اس مہینے کی رپورٹ|اس مہینے کا حساب|پچھلے مہینے کی رپورٹ|پچھلے ماہ کی رپورٹ|گزشتہ ماہ کی رپورٹ|گزشتہ مہینے کی رپورٹ)/.test(text);
}

function resolveRequestedMonth(text: string) {
  const explicit = text.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])\b/);
  if (explicit) return monthRange(Number(explicit[1]), Number(explicit[2]));

  const monthNames: Record<string, number> = {
    january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
    april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
    august: 8, aug: 8, september: 9, sep: 9, october: 10, oct: 10,
    november: 11, nov: 11, december: 12, dec: 12,
  };
  const namedMonth = text.match(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|october|oct|november|nov|december|dec)\s+(20\d{2})\b/);
  if (namedMonth) return monthRange(Number(namedMonth[2]), monthNames[namedMonth[1]]);

  const today = karachiDateParts();
  const currentMonth = monthRange(today.year, today.month);
  if (/\b(this month|current month|is mahine|iss mahine|is mahiny|iss mahiny|is mahina|current mahina)\b/.test(text) ||
      /(اس ماہ|اس مہینے|موجودہ ماہ|اسی مہینے)/.test(text)) {
    return currentMonth;
  }

  if (/\b(last month|previous month|pichlay mahine|pichle mahine|guzishta mahine|pichlay mahiny|pichle mahiny)\b/.test(text) ||
      /(گزشتہ ماہ|پچھلے ماہ|پچھلے مہینے|گزشتہ مہینے)/.test(text)) {
    const previous = new Date(Date.UTC(today.year, today.month - 2, 1));
    return monthRange(previous.getUTCFullYear(), previous.getUTCMonth() + 1);
  }

  return null;
}

async function readBodyLimited(req: Request): Promise<string> {
  const declaredLength = Number(req.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_BODY_BYTES) throw new Error("BODY_TOO_LARGE");

  const reader = req.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function clarify(message: string) {
  return {
    status: "needs_clarification",
    message,
    supported_examples: [
      "اس مہینے کا منافع",
      "پچھلے مہینے کی رپورٹ",
      "موجودہ تیار مال کا اسٹاک",
      "December 2026 profit",
    ],
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && origin !== APP_ORIGIN) {
    return jsonResponse(403, { error: "Forbidden" }, null);
  }
  if (req.method === "OPTIONS") {
    if (origin !== APP_ORIGIN) return jsonResponse(403, { error: "Forbidden" }, null);
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": APP_ORIGIN,
        "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" }, origin);
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ") || authorization.length > 6000) {
    return jsonResponse(401, { error: "Unauthorized" }, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ||
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  if (!supabaseUrl || !publishableKey) {
    return jsonResponse(503, { error: "Assistant service unavailable" }, origin);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const token = authorization.slice("Bearer ".length);
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse(401, { error: "Unauthorized" }, origin);
  }

  // Recheck current Copilot membership on every request. Never trust a client role or user ID.
  const { data: assistantAdmin, error: membershipError } =
    await userClient.rpc("is_assistant_admin");
  if (membershipError) {
    console.error("Copilot membership check failed", membershipError.code || "unknown");
    return jsonResponse(503, { error: "Assistant service unavailable" }, origin);
  }
  if (assistantAdmin !== true) {
    return jsonResponse(403, { error: "Forbidden" }, origin);
  }

  const mediaType = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return jsonResponse(415, { error: "JSON required" }, origin);
  }

  let body: unknown;
  try {
    body = JSON.parse(await readBodyLimited(req));
  } catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
      return jsonResponse(413, { error: "Request too large" }, origin);
    }
    return jsonResponse(400, { error: "Invalid request" }, origin);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse(400, { error: "Invalid request" }, origin);
  }
  const input = body as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== "text") ||
      typeof input.text !== "string" ||
      input.text.trim().length < 1 ||
      input.text.length > MAX_TEXT_LENGTH) {
    return jsonResponse(400, { error: "Invalid request" }, origin);
  }

  const { data: requestSlot, error: rateLimitError } =
    await userClient.rpc("claim_assistant_request_slot");
  if (rateLimitError) {
    console.error("Copilot rate-limit check failed", rateLimitError.code || "unknown");
    return jsonResponse(503, { error: "Assistant service unavailable" }, origin);
  }
  if (requestSlot === "forbidden") {
    return jsonResponse(403, { error: "Forbidden" }, origin);
  }
  if (requestSlot === "rate_limited") {
    return jsonResponse(429, { error: "Too many requests. Please wait one minute." }, origin);
  }
  if (requestSlot !== "allowed") {
    return jsonResponse(503, { error: "Assistant service unavailable" }, origin);
  }

  const text = normalizeText(input.text);

  if (isStockQuestion(text)) {
    const { data, error } = await userClient.rpc("assistant_get_finished_stock_summary");
    if (error) {
      console.error("Finished stock report failed", error.code || "unknown");
      return jsonResponse(503, { error: "Report temporarily unavailable" }, origin);
    }
    const asOf = karachiDateParts();
    return jsonResponse(200, {
      status: "answer",
      intent: "finished_stock",
      source: "assistant_get_finished_stock_summary",
      as_of_date: `${asOf.year}-${pad2(asOf.month)}-${pad2(asOf.day)}`,
      time_zone: TIME_ZONE,
      data,
    }, origin);
  }

  if (isMonthlyReportQuestion(text)) {
    const period = resolveRequestedMonth(text);
    if (!period) {
      return jsonResponse(200, clarify(
        "کس مہینے کی رپورٹ چاہیے؟ موجودہ مہینہ، پچھلا مہینہ، یا YYYY-MM لکھیں۔"
      ), origin);
    }

    const { data, error } = await userClient.rpc("assistant_get_management_dashboard", {
      p_month_start: period.start,
      p_month_end: period.end,
    });
    if (error) {
      console.error("Management report failed", error.code || "unknown");
      return jsonResponse(503, { error: "Report temporarily unavailable" }, origin);
    }
    return jsonResponse(200, {
      status: "answer",
      intent: "monthly_business_review",
      source: "assistant_get_management_dashboard",
      period,
      time_zone: TIME_ZONE,
      data,
    }, origin);
  }

  return jsonResponse(200, clarify(
    "ابھی میں صرف موجودہ تیار مال کا اسٹاک اور مہینے کی انتظامی رپورٹ دکھا سکتا ہوں۔"
  ), origin);
});
