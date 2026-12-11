import { resolveNavigation } from "./navigation.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("routes explicit English module navigation to an allowlisted target", () => {
  const result = resolveNavigation("open 19l delivery");
  assert(result?.kind === "target", "Explicit delivery navigation was not resolved");
  assert(result.target.module === "delivery", "Delivery route is incorrect");
});

Deno.test("routes explicit Urdu module navigation", () => {
  const result = resolveNavigation("دکانوں کا رجسٹر کھولیں");
  assert(result?.kind === "target", "Urdu store navigation was not resolved");
  assert(result.target.module === "stores", "Urdu store route is incorrect");
});

Deno.test("distinguishes raw material from finished goods navigation", () => {
  const raw = resolveNavigation("open raw material stock");
  const finished = resolveNavigation("open finished goods stock");
  assert(raw?.kind === "target" && raw.target.module === "raw", "Raw materials must open the raw materials module");
  assert(finished?.kind === "target" && finished.target.module === "finished", "Finished goods must open the finished stock module");
});

Deno.test("asks for clarification when a navigation request names multiple modules", () => {
  const result = resolveNavigation("open sales and expenses");
  assert(result?.kind === "ambiguous", "Multiple module targets must not be guessed");
});

Deno.test("asks for clarification when a navigation request names no known module", () => {
  const result = resolveNavigation("open something unknown");
  assert(result?.kind === "not_found", "Unknown module must request clarification");
});

Deno.test("does not navigate when the user only asks a report question", () => {
  const result = resolveNavigation("show profit and loss for last month");
  assert(result === null, "A report question without an explicit navigation verb must not open a module");
});

Deno.test("does not expose the Copilot module as a navigation target", () => {
  const result = resolveNavigation("open copilot");
  assert(result?.kind === "not_found", "Copilot must not be exposed as a self-navigation target");
});
