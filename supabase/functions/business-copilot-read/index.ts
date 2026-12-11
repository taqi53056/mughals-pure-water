import { createClient } from "npm:@supabase/supabase-js@2";
import { resolveNavigation } from "./navigation.ts";
import {
  isMonthlyReportQuestion,
  isStockQuestion,
  karachiDateParts,
  normalizeText,
  pad2,
  resolveRequestedMonth,
  TIME_ZONE,
} from "./intent.ts";

const APP_ORIGIN = "https://taqi53056.github.io";
const MAX_BODY_BYTES = 4096;
const MAX_TEXT_LENGTH = 2000;

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
  extraHeaders: Record<string, string> = {},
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
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  return new Response(JSON.stringify(body), { status, headers });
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
      try {
        await reader.cancel();
      } catch {
        // The request is already being rejected; cancellation failure is irrelevant.
      }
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

export type CopilotEnvironment = { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SUPABASE_PUBLISHABLE_KEY?: string };

export async function handleCopilotRequest(req: Request, fetcher: typeof fetch = fetch, environment?: CopilotEnvironment): Promise<Response> {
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

  const supabaseUrl = environment?.SUPABASE_URL ?? Deno.env.get("SUPABASE_URL") ?? "";
  const publishableKey = environment?.SUPABASE_ANON_KEY ||
    environment?.SUPABASE_PUBLISHABLE_KEY ||
    Deno.env.get("SUPABASE_ANON_KEY") ||
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  if (!supabaseUrl || !publishableKey) {
    return jsonResponse(503, { error: "Assistant service unavailable" }, origin);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization }, fetch: fetcher },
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
    return jsonResponse(
      429,
      { error: "Too many requests. Please wait one minute." },
      origin,
      { "Retry-After": "60" },
    );
  }
  if (requestSlot !== "allowed") {
    return jsonResponse(503, { error: "Assistant service unavailable" }, origin);
  }

  const text = normalizeText(input.text);

  const navigation = resolveNavigation(text);
  if (navigation?.kind === "target") {
    return jsonResponse(200, {
      status: "navigate",
      module: navigation.target.module,
      title: navigation.target.title,
    }, origin);
  }
  if (navigation?.kind === "ambiguous" || navigation?.kind === "not_found") {
    return jsonResponse(200, {
      status: "needs_clarification",
      message: navigation.kind === "ambiguous"
        ? "ایک وقت میں ایک ہی ماڈیول کا نام لکھیں تاکہ درست حصہ کھولا جا سکے۔"
        : "جس انتظامی حصے کو کھولنا ہے اس کا نام واضح لکھیں۔",
      supported_examples: [
        "گاہکوں کا ریکارڈ کھولیں",
        "دکانوں کا رجسٹر کھولیں",
        "19L ڈلیوری کھولیں",
      ],
    }, origin);
  }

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
}

if (import.meta.main) Deno.serve((req) => handleCopilotRequest(req));
