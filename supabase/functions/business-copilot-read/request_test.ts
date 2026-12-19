import { handleCopilotRequest } from "./index.ts";

const ENV = {
  SUPABASE_URL: "https://unit-test.supabase.co",
  SUPABASE_ANON_KEY: "unit-test-publishable-key",
  GEMINI_API_KEY: "",
};

const stockRows = [
  { product_type: "500ml", unit: "carton", manual_stock: 0, production_stock: 2, sold_quantity: 0, adjustment_quantity: 0, available_quantity: 2 },
  { product_type: "1.5L", unit: "carton", manual_stock: 0, production_stock: 0, sold_quantity: 0, adjustment_quantity: 0, available_quantity: 0 },
  { product_type: "6L", unit: "bottle", manual_stock: 0, production_stock: 0, sold_quantity: 0, adjustment_quantity: 0, available_quantity: 0 },
];

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockSupabase(options: {
  validToken?: boolean;
  isAdmin?: boolean;
  rateLimit?: string;
} = {}) {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;
    calls.push(url);

    if (url.endsWith("/auth/v1/user")) {
      return options.validToken === false
        ? jsonResponse({ message: "Invalid token" }, 401)
        : jsonResponse({ id: "unit-admin-user" });
    }
    if (url.endsWith("/rest/v1/rpc/is_assistant_admin")) {
      return jsonResponse(options.isAdmin === false ? false : true);
    }
    if (url.endsWith("/rest/v1/rpc/claim_assistant_request_slot")) {
      return jsonResponse(options.rateLimit || "allowed");
    }
    if (url.includes("/rest/v1/daily_cash_closings?")) {
      return jsonResponse([{ close_date: "2026-12-12", period_start: "2026-12-01", status: "approved",
        opening_balances: { cash: 100, bank: 0, jazzcash: 0, easypaisa: 0, other: 0 },
        inflows: { cash: 50, bank: 0, jazzcash: 0, easypaisa: 0, other: 0 },
        outflows: { cash: 20, bank: 0, jazzcash: 0, easypaisa: 0, other: 0 },
        expected_closing: { cash: 130, bank: 0, jazzcash: 0, easypaisa: 0, other: 0 },
        counted_closing: { cash: 130, bank: 0, jazzcash: 0, easypaisa: 0, other: 0 },
        variance: { cash: 0, bank: 0, jazzcash: 0, easypaisa: 0, other: 0 },
        unallocated_inflows: 0, unallocated_outflows: 0, unallocated_transaction_count: 0,
        notes: null, review_note: null }]);
    }
    if (url.includes("/rest/v1/business_month_closings?")) {
      return jsonResponse([{ month_start: "2026-11-01", month_end: "2026-11-30",
        status: "closed", quality_flags: [], closed_at: "2026-12-01T10:00:00Z" }]);
    }
    if (url.includes("/rest/v1/customers?")) {
      return jsonResponse([{ id: 42, customer_code: "C-042", name: "Ahmed Raza", is_active: true }]);
    }
    if (url.includes("/rest/v1/unregistered_monthly_customers?")) return jsonResponse([]);
    if (url.includes("/rest/v1/customer_monthly_bills?")) {
      return jsonResponse([{ bill_month: "2026-12-01", bottles_19l: 10, bottle_amount: 1000,
        damaged_caps: 1, cap_amount: 10, previous_balance: 200, payments: 500,
        advance_used: 0, current_due: 710, closing_advance: 0 }]);
    }
    if (url.includes("/rest/v1/customer_payments?")) {
      return jsonResponse([{ payment_date: "2026-12-05", amount: 500, payment_type: "monthly", payment_method: "cash" }]);
    }
    if (url.includes("/rest/v1/customer_19l_bottle_returns?") ||
        url.includes("/rest/v1/customer_bottle_deposit_ledger?")) return jsonResponse([]);
    if (url.includes("/rest/v1/counter_water_sales?")) {
      return jsonResponse([{
        id: 9, sale_date: "2026-12-13", total_litres: 500, total_amount: 1200,
        reported_total_amount: 1500, unassigned_receipts_included: 200,
        product_sales_receipts_included: 100, counter_bottles_estimated: 60,
        counter_water_litres: 1140, cash_received_amount: 900,
        bank_received_amount: 300, jazzcash_received_amount: 300,
        easypaisa_received_amount: 0, other_received_amount: 0,
      }]);
    }
    if (url.includes("/rest/v1/raw_material_purchases?") ||
        url.includes("/rest/v1/production?") ||
        url.includes("/rest/v1/customer_19l_deliveries?") ||
        url.includes("/rest/v1/unassigned_19l_deliveries?") ||
        url.includes("/rest/v1/water_tanker_purchases?")) {
      return jsonResponse([]);
    }
    if (url.endsWith("/rest/v1/rpc/prepare_copilot_raw_material_purchase")) {
      return jsonResponse({
        status: "pending",
        draft_id: "11111111-1111-4111-8111-111111111111",
        action_type: "raw_material_purchase",
        payload: {
          purchase_date: "2026-12-13",
          record_type: "purchase",
          material_type: "bottle_500ml",
          quantity: 1000,
          unit: "bottle",
          total_amount: 5000,
          supplier: null,
          payment_method: "cash",
          details: null
        },
        paired_cap_type: "cap_500ml",
        expires_at: "2026-12-13T23:10:00.000Z"
      });
    }
    if (url.endsWith("/rest/v1/rpc/assistant_get_finished_stock_summary")) {
      return jsonResponse(stockRows);
    }
    if (url.endsWith("/rest/v1/rpc/assistant_get_management_dashboard")) {
      return jsonResponse({
        period: { start: "2026-11-01", end: "2026-11-30" },
        profit_and_loss: { net_profit: 1234, net_profit_is_estimated: true },
        recorded_collections: 5000,
        recorded_cash_outflows: 3000,
        recorded_net_cash_movement: 2000,
        receivables: 800,
        payables: 400,
        owner_withdrawals: 250,
        month_closed: false,
      });
    }
    return jsonResponse({ message: "Unexpected mocked request" }, 404);
  };
  return { fetcher, calls };
}

function makeRequest(
  body: unknown,
  options: { authorization?: string; origin?: string; contentType?: string } = {},
): Request {
  const headers = new Headers();
  if (options.authorization !== undefined) headers.set("Authorization", options.authorization);
  else headers.set("Authorization", "Bearer valid-unit-test-token");
  if (options.origin !== undefined) headers.set("Origin", options.origin);
  else headers.set("Origin", "https://taqi53056.github.io");
  headers.set("Content-Type", options.contentType || "application/json");
  return new Request("https://unit-test.supabase.co/functions/v1/business-copilot-read", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("validates conversation history shape and size", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({
      text: "Continue",
      history: [{ role: "model", text: "پچھلی بات" }],
    }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 400, "History must begin with a user message");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/claim_assistant_request_slot")), "Invalid history must not consume a rate slot");
});

Deno.test("routes general conversation to Gemini only when a server key is configured", async () => {
  const mock = mockSupabase();
  const captured: { request?: Request } = {};
  const fetcher: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("generativelanguage.googleapis.com")) {
      captured.request = new Request(url, init);
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: "میں ایپ کے استعمال میں آپ کی مدد کر سکتا ہوں۔" }] } }],
      });
    }
    return mock.fetcher(input, init);
  };
  const response = await handleCopilotRequest(
    makeRequest({
      text: "آپ اس ایپ میں کیا مدد کر سکتے ہیں؟",
      history: [{ role: "user", text: "آپ کون ہیں؟" }, { role: "model", text: "میں AI معاون ہوں۔" }],
    }),
    fetcher,
    { ...ENV, GEMINI_API_KEY: "server-only-test-key", GEMINI_MODEL: "gemini-test-model" },
  );
  const body = await response.json();
  assert(response.status === 200 && body.intent === "general_chat", "General conversation must return a chat answer");
  assert(body.message === "میں ایپ کے استعمال میں آپ کی مدد کر سکتا ہوں۔", "Provider text must be returned");
  assert(captured.request?.headers.get("x-goog-api-key") === "server-only-test-key", "API key must be sent only server-side");
  const requestBody = await captured.request!.json();
  assert(requestBody.contents.length === 3, "Prior turns and current question must reach the model in order");
  assert(requestBody.contents[0].role === "user" && requestBody.contents[1].role === "model", "Conversation roles must be preserved");
  assert(!JSON.stringify(requestBody).includes("stockRows"), "Business report data must not be sent to Gemini");
});

Deno.test("rejects requests without a bearer token before contacting Supabase", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "موجودہ تیار مال کا اسٹاک" }, { authorization: "" }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 401, "Missing bearer token must return 401");
  assert(mock.calls.length === 0, "Missing bearer token must not contact Supabase");
});

Deno.test("rejects invalid JWTs", async () => {
  const mock = mockSupabase({ validToken: false });
  const response = await handleCopilotRequest(
    makeRequest({ text: "موجودہ تیار مال کا اسٹاک" }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 401, "Invalid JWT must return 401");
  assert(mock.calls.length === 1 && mock.calls[0].endsWith("/auth/v1/user"), "Invalid JWT must stop before membership or report calls");
});

Deno.test("blocks non-admins before rate limiting or report access", async () => {
  const mock = mockSupabase({ isAdmin: false });
  const response = await handleCopilotRequest(
    makeRequest({ text: "موجودہ تیار مال کا اسٹاک" }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 403, "Non-admin must receive 403");
  assert(mock.calls.some(url => url.endsWith("/rest/v1/rpc/is_assistant_admin")), "Membership gate must be checked");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/claim_assistant_request_slot")), "Non-admin must not consume a rate slot");
  assert(!mock.calls.some(url => url.includes("assistant_get_")), "Non-admin must not reach report RPCs");
});

Deno.test("blocks disallowed origins before authentication", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "موجودہ تیار مال کا اسٹاک" }, { origin: "https://evil.example" }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 403, "Unapproved origin must receive 403");
  assert(mock.calls.length === 0, "Disallowed origin must not contact Supabase");
});

Deno.test("returns finished stock only through the protected report RPC", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "موجودہ تیار مال کا اسٹاک" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "answer", "Admin stock request must succeed");
  assert(body.intent === "finished_stock" && body.data.length === 3, "Finished stock response is incomplete");
  assert(mock.calls.some(url => url.endsWith("/rest/v1/rpc/assistant_get_finished_stock_summary")), "Protected stock wrapper must be called");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/get_finished_stock_summary")), "Original broad report RPC must not be called directly");
});

Deno.test("asks for a month when a monthly report request is ambiguous", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "profit" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "needs_clarification", "Ambiguous period must request clarification");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/assistant_get_management_dashboard")), "Ambiguous period must not call the report RPC");
});

Deno.test("returns rate-limit response and Retry-After header", async () => {
  const mock = mockSupabase({ rateLimit: "rate_limited" });
  const response = await handleCopilotRequest(
    makeRequest({ text: "موجودہ تیار مال کا اسٹاک" }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 429, "Rate-limited request must return 429");
  assert(response.headers.get("Retry-After") === "60", "Rate-limit response must include Retry-After");
  assert(!mock.calls.some(url => url.includes("assistant_get_")), "Rate-limited request must not call report RPCs");
});

Deno.test("rejects unknown request fields", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "موجودہ تیار مال کا اسٹاک", role: "admin" }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 400, "Unknown request fields must be rejected");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/claim_assistant_request_slot")), "Invalid payload must not consume a rate slot");
});

Deno.test("rejects non-JSON request content", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest("plain text", { contentType: "text/plain" }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 415, "Non-JSON request must return 415");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/claim_assistant_request_slot")), "Invalid content type must not consume a rate slot");
});

Deno.test("enforces the byte limit on streamed request bodies", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "x".repeat(17000) }),
    mock.fetcher,
    ENV,
  );
  assert(response.status === 413, "Oversized body must return 413");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/claim_assistant_request_slot")), "Oversized request must not consume a rate slot");
});

Deno.test("returns a requested monthly report through the protected dashboard wrapper", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "December 2026 profit" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "answer", "Explicit monthly report request must succeed");
  assert(body.intent === "monthly_business_review", "Monthly report intent is incorrect");
  assert(body.period.start === "2026-12-01" && body.period.end === "2026-12-31", "Requested month boundaries are incorrect");
  assert(mock.calls.some(url => url.endsWith("/rest/v1/rpc/assistant_get_management_dashboard")), "Protected dashboard wrapper must be called");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/get_management_dashboard")), "Original dashboard RPC must not be called directly");
});

Deno.test("returns daily cash closing history through the authenticated read-only table query", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "daily cash closing history" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "answer", "Daily cash close history should succeed");
  assert(body.record_type === "daily_cash_close_history" && body.record_count === 1, "Daily cash close history response is incomplete");
  assert(body.rows[0].close_date === "2026-12-12", "Latest daily cash close should be returned");
  assert(mock.calls.some(url => url.includes("/rest/v1/daily_cash_closings?")), "Daily cash close history table must be queried");
});

Deno.test("returns monthly closing history through the authenticated read-only table query", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "last month monthly close history" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "answer", "Monthly close history should succeed");
  assert(body.record_type === "monthly_closing" && body.record_count === 1, "Monthly close history response is incomplete");
  assert(body.rows[0].month_start === "2026-11-01", "Requested monthly close should be returned");
  assert(mock.calls.some(url => url.includes("/rest/v1/business_month_closings?")), "Monthly close history table must be queried");
});

Deno.test("returns raw material stock from the protected purchase and production ledgers", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "raw material stock" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "answer", "Raw material stock report must succeed");
  assert(body.intent === "daily_records" && body.record_type === "raw_material_stock", "Raw material report intent is incorrect");
  assert(body.rows.length === 12, "All tracked raw material types must be returned");
  assert(mock.calls.some(url => url.includes("/rest/v1/raw_material_purchases?")), "Raw material purchases must be read");
  assert(mock.calls.some(url => url.includes("/rest/v1/production?")), "Production consumption must be read");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/assistant_get_finished_stock_summary")), "Raw material stock must not call the finished goods report");
});

Deno.test("prepares a raw-material purchase draft but does not write the business ledger", async () => {
  const mock = mockSupabase();
  const extracted = {
    material_type: "bottle_500ml",
    record_type: "purchase",
    purchase_date: "2026-12-13",
    quantity: 1000,
    total_amount: 5000,
    payment_method: "cash",
    supplier: null,
    details: null,
  };
  const capturedExtraction: { body: unknown } = { body: null };
  const fetcher: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("generativelanguage.googleapis.com")) {
      const request = new Request(url, init);
      capturedExtraction.body = JSON.parse(await request.clone().text());
      return jsonResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify(extracted) }] } }] });
    }
    return mock.fetcher(input, init);
  };
  const response = await handleCopilotRequest(
    makeRequest({ text: "آج 500ml بوتل 1000 عدد 5000 روپے نقد خریداری درج کرو" }),
    fetcher,
    { ...ENV, GEMINI_API_KEY: "unit-test-gemini-key" },
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "action_preview", "Purchase command must return a preview");
  assert(body.intent === "raw_material_purchase_action", "Purchase preview intent is incorrect");
  assert(body.draft.draft_id === "11111111-1111-4111-8111-111111111111", "Prepared draft ID is missing");
  assert(mock.calls.some(url => url.endsWith("/rest/v1/rpc/prepare_copilot_raw_material_purchase")), "Secure prepare RPC must be called");
  assert(!mock.calls.some(url => url.includes("/rest/v1/raw_material_purchases?")), "Preparing a draft must not write the business ledger");
  assert(capturedExtraction.body !== null, "Structured extraction request must be sent to Gemini");
  const extractionBody = capturedExtraction.body as { generationConfig: { responseMimeType: string; responseSchema: { required: string[] } } };
  assert(extractionBody.generationConfig.responseMimeType === "application/json", "Purchase extraction must require JSON output");
  assert(extractionBody.generationConfig.responseSchema.required.includes("quantity"), "Purchase extraction schema must require quantity");
});

Deno.test("asks for missing purchase details without preparing a draft", async () => {
  const mock = mockSupabase();
  const extracted = {
    material_type: "bottle_500ml",
    record_type: "purchase",
    purchase_date: null,
    quantity: null,
    total_amount: null,
    payment_method: null,
    supplier: null,
    details: null,
  };
  const fetcher: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("generativelanguage.googleapis.com")) {
      return jsonResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify(extracted) }] } }] });
    }
    return mock.fetcher(input, init);
  };
  const response = await handleCopilotRequest(
    makeRequest({ text: "خام مال کی خریداری درج کرو" }),
    fetcher,
    { ...ENV, GEMINI_API_KEY: "unit-test-gemini-key" },
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "needs_clarification", "Missing purchase fields must request clarification");
  assert(body.intent === "raw_material_purchase_action", "Clarification intent is incorrect");
  assert(!mock.calls.some(url => url.endsWith("/rest/v1/rpc/prepare_copilot_raw_material_purchase")), "Incomplete purchase must not create a draft");
});

Deno.test("returns named registered customer account history without private contact fields", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "registered customer Ahmed Raza account history" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "answer", "Customer history lookup must succeed");
  assert(body.intent === "daily_records" && body.record_type === "customer_history", "Customer history report intent is incorrect");
  assert(body.groups.length === 5, "Registered customer history must include bills, payments, deliveries, bottle returns, and deposits");
  assert(body.groups[0].rows[0].current_due === 710, "Customer monthly bill values must be returned from the ledger");
  const serialized = JSON.stringify(body);
  assert(!serialized.includes("mobile") && !serialized.includes("address") && !serialized.includes("pin"), "Customer contact and PIN fields must not be exposed");
  assert(mock.calls.some(url => url.includes("/rest/v1/customer_payments?")), "Customer payment history must be queried");
  assert(mock.calls.some(url => url.includes("/rest/v1/customer_19l_deliveries?")), "Customer delivery history must be queried");
});

Deno.test("returns named supplier purchase history without inventing a payable balance", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "supplier Ahmed Raza purchase history" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "answer", "Supplier history lookup must succeed");
  assert(body.intent === "daily_records" && body.record_type === "supplier_history", "Supplier history report intent is incorrect");
  assert(body.groups.length === 2, "Supplier history must separate raw-material and tanker purchases");
  assert(body.note.includes("واجب الادا بیلنس نہیں"), "Supplier history must not claim to calculate a payable balance");
  assert(mock.calls.some(url => url.includes("/rest/v1/raw_material_purchases?") && url.includes("supplier=ilike")), "Raw-material supplier history must be queried");
  assert(mock.calls.some(url => url.includes("/rest/v1/water_tanker_purchases?") && url.includes("supplier=ilike")), "Tanker supplier history must be queried");
});

Deno.test("business-only mode never calls Gemini for unsupported Live Voice questions", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    new Request("https://app.example.test/business-copilot-read", {
      method: "POST",
      headers: { Authorization: "Bearer valid-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ text: "hello there", mode: "business_only" }),
    }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "not_supported", "Unsupported business-only query must return not_supported");
  assert(!mock.calls.some(url => url.includes("generativelanguage.googleapis.com")), "Business-only mode must not call Gemini");
});

Deno.test("returns allowlisted navigation without reading business records", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "open 19l delivery" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.status === "navigate", "Explicit navigation request must return navigate");
  assert(body.module === "delivery", "Navigation target must be the approved delivery module");
  assert(!mock.calls.some(url => url.includes("assistant_get_")), "Navigation must not read business report data");
});

Deno.test("does not guess when a navigation request names multiple modules", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "open sales and expenses" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(body.status === "needs_clarification", "Multiple module targets must request clarification");
  assert(!mock.calls.some(url => url.includes("assistant_get_")), "Ambiguous navigation must not read report data");
});


Deno.test("returns the actual counter receipt report for the requested date", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(
    makeRequest({ text: "13 December 2026 counter sale kya thi" }),
    mock.fetcher,
    ENV,
  );
  const body = await response.json();
  assert(response.status === 200 && body.intent === "counter_daily_sales", "Daily counter report should be returned");
  assert(body.date === "2026-12-13", "Requested date should be preserved");
  assert(body.data.counter_receipts === 1200, "Counter receipt total should come from the database");
  assert(body.data.reported_gross_receipts === 1500, "Gross reported receipts should remain distinct");
  assert(body.data.one_time_collections_included === 200, "Included one-time collections should be identified separately");
  assert(mock.calls.some(url => url.includes("/rest/v1/counter_water_sales?")), "Counter table should be queried with the authenticated client");
});

Deno.test("asks for a date instead of guessing a counter sales period", async () => {
  const mock = mockSupabase();
  const response = await handleCopilotRequest(makeRequest({ text: "counter sale kya thi" }), mock.fetcher, ENV);
  const body = await response.json();
  assert(response.status === 200 && body.status === "needs_clarification", "Missing date must be clarified");
  assert(!mock.calls.some(url => url.includes("/rest/v1/counter_water_sales?")), "No date means no database query");
});
