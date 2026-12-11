const edgeSource = await Deno.readTextFile(new URL("./index.ts", import.meta.url));
const migrationSource = await Deno.readTextFile(
  new URL("../../migrations/20261211060000_add_assistant_admin_membership.sql", import.meta.url),
);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("Edge Function validates the caller and rechecks current Copilot membership", () => {
  assert(edgeSource.includes("auth.getUser(token)"), "Supabase Auth user validation is missing");
  assert(edgeSource.includes('rpc("is_assistant_admin")'), "Initial membership check is missing");
  assert(edgeSource.includes('rpc("claim_assistant_request_slot")'), "Durable rate-limit claim is missing");
  assert(edgeSource.includes('rpc("assistant_get_management_dashboard"'), "Protected dashboard wrapper is missing");
  assert(edgeSource.includes('rpc("assistant_get_finished_stock_summary")'), "Protected stock wrapper is missing");
});

Deno.test("Edge Function has no privileged client or business write path", () => {
  assert(!edgeSource.includes("SUPABASE_SERVICE_ROLE_KEY"), "Service-role key must never be used");
  assert(!edgeSource.includes("adminClient"), "Privileged client must never be created");
  assert(!edgeSource.includes(".insert("), "Direct insert path is forbidden");
  assert(!edgeSource.includes(".update("), "Direct update path is forbidden");
  assert(!edgeSource.includes(".delete("), "Direct delete path is forbidden");
  assert(edgeSource.includes('key !== "text"'), "Request must reject unrecognized fields");
  assert(edgeSource.includes("readBodyLimited"), "Bounded request-body reader is missing");
});

Deno.test("Membership migration is isolated from app-wide admin authorization", () => {
  assert(migrationSource.includes("private.assistant_admin_memberships"), "Private membership table is missing");
  assert(migrationSource.includes("private.assistant_admin_membership_audit"), "Membership audit table is missing");
  assert(migrationSource.includes("public.is_assistant_admin()"), "Assistant membership predicate is missing");
  const membershipDefinition = migrationSource.slice(
    migrationSource.indexOf("create or replace function public.is_assistant_admin()"),
    migrationSource.indexOf("-- Every data-bearing Copilot read"),
  );
  assert(membershipDefinition.includes("public.is_admin()"), "Copilot access must also require current app-wide admin status");
  assert(!migrationSource.includes("create or replace function public.is_admin()"), "App-wide admin authorization must remain unchanged");
  assert(migrationSource.includes("force row level security"), "Forced RLS is missing");
  assert(migrationSource.includes("revoke all on private.assistant_admin_memberships from public, anon, authenticated"), "Membership table client privileges must be revoked");
  assert(migrationSource.includes("revoke all on private.assistant_request_rate_limits from public, anon, authenticated"), "Rate-limit table client privileges must be revoked");
  assert(migrationSource.includes("Cannot revoke the final active Copilot administrator"), "Last-active-admin safeguard is missing");
});

Deno.test("Membership migration has durable per-user request limiting", () => {
  assert(migrationSource.includes("public.claim_assistant_request_slot()"), "Rate-limit RPC is missing");
  const rateLimitDefinition = migrationSource.slice(
    migrationSource.indexOf("create or replace function public.claim_assistant_request_slot()"),
    migrationSource.indexOf("comment on table private.assistant_admin_memberships"),
  );
  assert(rateLimitDefinition.includes("public.is_admin()"), "Rate limiting must require current app-admin status");
  assert(migrationSource.includes("pg_advisory_xact_lock"), "Concurrent request serialization is missing");
  assert(migrationSource.includes("v_count > 30"), "30 requests per minute limit is missing");
});

Deno.test("Copilot Edge Function requires JWT verification in Supabase config", async () => {
  const config = await Deno.readTextFile(new URL("../../config.toml", import.meta.url));
  assert(
    config.includes("[functions.business-copilot-read]") &&
      config.includes("verify_jwt = true"),
    "Copilot function must require JWT verification",
  );
});
