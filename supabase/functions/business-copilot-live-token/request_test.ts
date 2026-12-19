import { handleLiveTokenRequest } from "./index.ts";

const environment = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "test-publishable-key",
  GEMINI_API_KEY: "test-gemini-key",
};

function request(
  method = "POST",
  headers: Record<string, string> = {},
  body = "{}",
) {
  return new Request("https://example.supabase.co/functions/v1/business-copilot-live-token", {
    method,
    headers: {
      "Origin": "https://taqi53056.github.io",
      "Content-Type": "application/json",
      ...headers,
    },
    body: method === "GET" || method === "OPTIONS" ? undefined : body,
  });
}

Deno.test("allows only the configured app origin", async () => {
  const response = await handleLiveTokenRequest(
    new Request("https://example.supabase.co/functions/v1/business-copilot-live-token", {
      method: "POST",
      headers: {
        "Origin": "https://attacker.example",
        "Authorization": "Bearer test-jwt",
        "Content-Type": "application/json",
      },
      body: "{}",
    }),
    fetch,
    environment,
  );
  if (response.status !== 403) throw new Error(`Expected 403, got ${response.status}`);
  if (response.headers.has("Access-Control-Allow-Origin")) {
    throw new Error("Untrusted origin must not receive CORS permission");
  }
});

Deno.test("answers preflight only for the app origin", async () => {
  const response = await handleLiveTokenRequest(request("OPTIONS"), fetch, environment);
  if (response.status !== 200) throw new Error(`Expected 200, got ${response.status}`);
  if (response.headers.get("Access-Control-Allow-Origin") !== "https://taqi53056.github.io") {
    throw new Error("Expected app origin in CORS response");
  }
});

Deno.test("rejects requests without a bearer session", async () => {
  const response = await handleLiveTokenRequest(request(), fetch, environment);
  if (response.status !== 401) throw new Error(`Expected 401, got ${response.status}`);
});

Deno.test("rejects unexpected request fields", async () => {
  const response = await handleLiveTokenRequest(
    request("POST", { "Authorization": "Bearer test-jwt" }, JSON.stringify({ model: "attacker-model" })),
    fetch,
    environment,
  );
  if (response.status !== 400) throw new Error(`Expected 400, got ${response.status}`);
});

Deno.test("issues a one-use short-lived token only after admin and rate-limit checks", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "admin-user-id" }), { status: 200 });
    }
    if (url.endsWith("/rpc/is_assistant_admin")) {
      return new Response("true", { status: 200 });
    }
    if (url.endsWith("/rpc/claim_assistant_request_slot")) {
      return new Response('"allowed"', { status: 200 });
    }
    if (url === "https://generativelanguage.googleapis.com/v1beta/auth_tokens") {
      const payload = JSON.parse(String(init?.body || "{}"));
      if (payload.uses !== 1) throw new Error("Token must be single-use");
      if (payload.liveConnectConstraints?.model !== "models/gemini-3.8-live") {
        throw new Error("Unexpected Live model");
      }
      if (!payload.liveConnectConstraints?.config?.sessionResumption) {
        throw new Error("Session resumption must be enabled");
      }
      if (payload.liveConnectConstraints?.config?.responseModalities?.[0] !== "AUDIO") {
        throw new Error("Audio response modality must be locked");
      }
      const lockedInstruction = payload.liveConnectConstraints?.config?.systemInstruction?.parts?.[0]?.text;
      if (!lockedInstruction) {
        throw new Error("Server-side system instruction must be locked");
      }
      if (!lockedInstruction.includes("LIVE REPORT BRIDGE") ||
          !lockedInstruction.includes("authenticated read-only report service") ||
          !lockedInstruction.includes("Never answer current sales") ||
          !lockedInstruction.includes("there is no Rs55 minimum") ||
          lockedInstruction.includes("minimum price is Rs55 per bottle")) {
        throw new Error("Server-locked instructions must describe the verified business-report bridge and prohibit guessed live figures");
      }
      if (lockedInstruction.includes("direct the administrator there for current records")) {
        throw new Error("Live Voice must not contradict the in-app verified report bridge");
      }
      if (init?.headers && new Headers(init.headers).get("x-goog-api-key") !== "test-gemini-key") {
        throw new Error("Gemini key must be sent only from the server");
      }
      return new Response(JSON.stringify({ name: "ephemeral-test-token" }), { status: 200 });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const response = await handleLiveTokenRequest(
    request("POST", { "Authorization": "Bearer test-jwt" }),
    fetcher,
    environment,
  );
  const body = await response.json();
  if (response.status !== 200) throw new Error(`Expected 200, got ${response.status}`);
  if (body.token !== "ephemeral-test-token") throw new Error("Token was not returned");
  if (body.model !== "models/gemini-3.8-live") throw new Error("Model mismatch");
  if (JSON.stringify(body).includes("test-gemini-key")) throw new Error("API key leaked in response");
  if (calls.length !== 4) throw new Error(`Expected 4 backend calls, got ${calls.length}`);
});

Deno.test("blocks non-admin users before contacting Gemini", async () => {
  let geminiCalled = false;
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "non-admin-user" }), { status: 200 });
    }
    if (url.endsWith("/rpc/is_assistant_admin")) return new Response("false", { status: 200 });
    if (url.includes("generativelanguage.googleapis.com")) geminiCalled = true;
    return new Response('"allowed"', { status: 200 });
  };
  const response = await handleLiveTokenRequest(
    request("POST", { "Authorization": "Bearer test-jwt" }),
    fetcher,
    environment,
  );
  if (response.status !== 403) throw new Error(`Expected 403, got ${response.status}`);
  if (geminiCalled) throw new Error("Gemini must not be called for non-admin users");
});
