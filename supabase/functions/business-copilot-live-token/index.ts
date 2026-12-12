const APP_ORIGIN = "https://taqi53056.github.io";
const LIVE_MODEL = "models/gemini-3.8-live";
const MAX_BODY_BYTES = 1024;

export type LiveTokenEnvironment = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  GEMINI_API_KEY?: string;
};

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

export async function handleLiveTokenRequest(
  req: Request,
  fetcher: typeof fetch = fetch,
  environment?: LiveTokenEnvironment,
): Promise<Response> {
  const origin = req.headers.get("Origin");
  if (origin && origin !== APP_ORIGIN) {
    return jsonResponse(403, { error: "Forbidden" }, null);
  }
  if (req.method === "OPTIONS") {
    if (origin !== APP_ORIGIN) {
      return jsonResponse(403, { error: "Forbidden" }, null);
    }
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

  const mediaType = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return jsonResponse(415, { error: "JSON required" }, origin);
  }
  let rawBody = "";
  try {
    rawBody = await req.text();
  } catch {
    return jsonResponse(400, { error: "Invalid request" }, origin);
  }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return jsonResponse(413, { error: "Request too large" }, origin);
  }
  try {
    const body: unknown = JSON.parse(rawBody || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== 0) {
      return jsonResponse(400, { error: "Invalid request" }, origin);
    }
  } catch {
    return jsonResponse(400, { error: "Invalid request" }, origin);
  }

  const supabaseUrl = environment?.SUPABASE_URL ?? Deno.env.get("SUPABASE_URL") ?? "";
  const publishableKey = environment?.SUPABASE_ANON_KEY ||
    environment?.SUPABASE_PUBLISHABLE_KEY ||
    Deno.env.get("SUPABASE_ANON_KEY") ||
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  const geminiApiKey = environment?.GEMINI_API_KEY ?? Deno.env.get("GEMINI_API_KEY") ?? "";
  if (!supabaseUrl || !publishableKey || !geminiApiKey) {
    return jsonResponse(503, { error: "Live voice service unavailable" }, origin);
  }

  const commonHeaders = {
    "Authorization": authorization,
    "apikey": publishableKey,
    "Content-Type": "application/json",
  };

  let authResponse: Response;
  try {
    authResponse = await fetcher(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: commonHeaders,
    });
  } catch {
    return jsonResponse(503, { error: "Live voice service unavailable" }, origin);
  }
  if (!authResponse.ok) {
    return jsonResponse(401, { error: "Unauthorized" }, origin);
  }
  const authData = await authResponse.json().catch(() => null);
  if (!authData || typeof authData.id !== "string") {
    return jsonResponse(401, { error: "Unauthorized" }, origin);
  }

  let membershipResponse: Response;
  try {
    membershipResponse = await fetcher(`${supabaseUrl}/rest/v1/rpc/is_assistant_admin`, {
      method: "POST",
      headers: commonHeaders,
      body: "{}",
    });
  } catch {
    return jsonResponse(503, { error: "Live voice service unavailable" }, origin);
  }
  if (!membershipResponse.ok) {
    return jsonResponse(503, { error: "Live voice service unavailable" }, origin);
  }
  const membership = await membershipResponse.json().catch(() => null);
  if (membership !== true) {
    return jsonResponse(403, { error: "Forbidden" }, origin);
  }

  let slotResponse: Response;
  try {
    slotResponse = await fetcher(`${supabaseUrl}/rest/v1/rpc/claim_assistant_request_slot`, {
      method: "POST",
      headers: commonHeaders,
      body: "{}",
    });
  } catch {
    return jsonResponse(503, { error: "Live voice service unavailable" }, origin);
  }
  if (!slotResponse.ok) {
    return jsonResponse(503, { error: "Live voice service unavailable" }, origin);
  }
  const requestSlot = await slotResponse.json().catch(() => null);
  if (requestSlot === "forbidden") {
    return jsonResponse(403, { error: "Forbidden" }, origin);
  }
  if (requestSlot === "rate_limited") {
    return jsonResponse(429, { error: "Please wait one minute before starting voice again." }, origin);
  }
  if (requestSlot !== "allowed") {
    return jsonResponse(503, { error: "Live voice service unavailable" }, origin);
  }

  const now = Date.now();
  const expireTime = new Date(now + 10 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 60 * 1000).toISOString();
  const systemInstruction = [
    "You are the general conversational voice assistant inside the MUGHAL'S PURE WATER admin app.",
    "Reply naturally in the language and script the user speaks. If the user speaks Urdu, reply in Urdu script; if English, reply in English. Understand conversational Urdu and Roman Urdu.",
    "Only greet or return a greeting when the user actually greets you. Never add Assalam-o-Alaikum or Wa-Alaikum-Assalam to an unrelated answer. Answer the exact request directly.",
    "You may explain app workflows and answer general questions.",
    "You have no access to business databases, customer records, sales, cash, stock, collections, or financial reports. Never claim you checked or know those records.",
    "Never invent business figures or claim to have changed any app data.",
    "Never request passwords, API keys, access tokens, or other secrets.",
  ].join(" ");

  let tokenResponse: Response;
  try {
    tokenResponse = await fetcher("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiApiKey,
      },
      body: JSON.stringify({
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: LIVE_MODEL,
          config: {
            sessionResumption: {},
            responseModalities: ["AUDIO"],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: { parts: [{ text: systemInstruction }] },
          },
        },
      }),
    });
  } catch {
    return jsonResponse(502, { error: "Live voice provider unavailable" }, origin);
  }

  if (!tokenResponse.ok) {
    // Do not return provider response bodies: they can contain request details.
    console.error("Gemini Live token provisioning failed", tokenResponse.status);
    return jsonResponse(502, { error: "Live voice provider unavailable" }, origin);
  }
  const tokenData = await tokenResponse.json().catch(() => null);
  if (!tokenData || typeof tokenData.name !== "string" || !tokenData.name) {
    return jsonResponse(502, { error: "Live voice provider returned an invalid token" }, origin);
  }

  return jsonResponse(200, {
    token: tokenData.name,
    model: LIVE_MODEL,
    expiresAt: expireTime,
  }, origin);
}

if (import.meta.main) Deno.serve((req: Request) => handleLiveTokenRequest(req));
