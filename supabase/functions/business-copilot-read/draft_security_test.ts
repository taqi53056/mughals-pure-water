const draftMigration = await Deno.readTextFile(
  new URL("../../migrations/20261211070000_add_assistant_raw_material_draft_confirm.sql", import.meta.url),
);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function section(startMarker: string, endMarker: string): string {
  const start = draftMigration.indexOf(startMarker);
  const end = draftMigration.indexOf(endMarker, start);
  assert(start >= 0 && end > start, `Could not locate migration section: ${startMarker}`);
  return draftMigration.slice(start, end);
}

Deno.test("Copilot draft storage is private, forced-RLS, and not directly client-readable", () => {
  assert(draftMigration.includes("alter table private.assistant_copilot_drafts enable row level security"), "Draft RLS is missing");
  assert(draftMigration.includes("alter table private.assistant_copilot_drafts force row level security"), "Draft forced RLS is missing");
  assert(draftMigration.includes("alter table private.assistant_copilot_draft_events force row level security"), "Draft audit forced RLS is missing");
  assert(draftMigration.includes("revoke all on private.assistant_copilot_drafts from public, anon, authenticated"), "Direct draft table access must be revoked");
  assert(draftMigration.includes("revoke all on private.assistant_copilot_draft_events from public, anon, authenticated"), "Direct draft audit access must be revoked");
});

Deno.test("Draft preparation is admin-only, bounded, and excludes opening stock", () => {
  const prepare = section(
    "create or replace function public.prepare_assistant_raw_material_purchase",
    "create or replace function public.confirm_assistant_raw_material_purchase",
  );
  assert(prepare.includes("public.is_admin()") && prepare.includes("public.is_assistant_admin()"), "Prepare must require current app admin and Copilot membership");
  assert(prepare.includes("v_record_type not in ('purchase','free_claim')"), "Opening stock must be excluded");
  assert(prepare.includes("v_pending_count>=5"), "Pending draft limit is missing");
  assert(prepare.includes("interval '10 minutes'"), "Short draft expiry is missing");
  assert(!prepare.includes("save_raw_material_purchase_atomic"), "Prepare must not write business purchase rows");
});

Deno.test("Confirmation uses the stored payload and an explicit draft ID", () => {
  const confirm = section(
    "create or replace function public.confirm_assistant_raw_material_purchase",
    "create or replace function public.cancel_assistant_raw_material_purchase_draft",
  );
  assert(confirm.includes("p_draft_id uuid"), "Confirm must identify one specific draft");
  assert(confirm.includes("public.is_admin()") && confirm.includes("public.is_assistant_admin()"), "Confirm must recheck admin and Copilot membership");
  assert(confirm.includes("for update"), "Confirm must lock the draft row");
  assert(confirm.includes("where d.id=p_draft_id and d.created_by=auth.uid()"), "Confirm must enforce draft ownership");
  assert(confirm.includes("v_draft.payload") && confirm.includes("v_draft.request_id") && confirm.includes("v_draft.cap_request_id"), "Confirm must use the stored payload and idempotency keys");
  assert(confirm.includes("public.save_raw_material_purchase_atomic"), "Confirm must call the reviewed atomic business RPC");
  assert(!confirm.includes("p_purchase"), "Confirm must not accept a replacement payload from the client");
});

Deno.test("Draft payload is immutable and state transitions are restricted", () => {
  assert(draftMigration.includes("private.guard_assistant_copilot_draft_immutable()"), "Immutable draft guard is missing");
  assert(draftMigration.includes("new.payload is distinct from old.payload"), "Draft payload mutation must be rejected");
  assert(draftMigration.includes("old.status <> 'awaiting_confirmation'"), "Terminal draft states must not be reopened");
  assert(draftMigration.includes("new.status not in ('saved','expired','cancelled')"), "Only approved terminal transitions may occur");
});

Deno.test("Draft lifecycle is audited and can be cancelled or listed by owner", () => {
  assert(draftMigration.includes("private.audit_assistant_copilot_draft()"), "Draft event audit trigger is missing");
  assert(draftMigration.includes("'prepared','confirmed','expired','cancelled'"), "Draft audit event types are incomplete");
  assert(draftMigration.includes("public.cancel_assistant_raw_material_purchase_draft(uuid)"), "Draft cancellation RPC is missing");
  assert(draftMigration.includes("public.list_assistant_raw_material_purchase_drafts()"), "Owner draft listing RPC is missing");
});

Deno.test("Draft RPCs are granted only to authenticated clients, not anon or public", () => {
  for (const signature of [
    "public.prepare_assistant_raw_material_purchase(jsonb)",
    "public.confirm_assistant_raw_material_purchase(uuid)",
    "public.cancel_assistant_raw_material_purchase_draft(uuid)",
    "public.list_assistant_raw_material_purchase_drafts()",
  ]) {
    assert(draftMigration.includes(`revoke all on function ${signature} from public,anon`), `Public/anon execution must be revoked for ${signature}`);
    assert(draftMigration.includes(`grant execute on function ${signature} to authenticated`), `Authenticated execution grant is missing for ${signature}`);
  }
});
