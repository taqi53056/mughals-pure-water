import {
  isMonthlyReportQuestion,
  isStockQuestion,
  normalizeText,
  resolveRequestedMonth,
} from "./intent.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertRange(
  actual: ReturnType<typeof resolveRequestedMonth>,
  start: string,
  end: string,
) {
  assert(actual !== null, `Expected range ${start} to ${end}`);
  assert(actual.start === start, `Expected start ${start}, received ${actual.start}`);
  assert(actual.end === end, `Expected end ${end}, received ${actual.end}`);
}

const december2026 = new Date("2026-12-11T08:00:00.000Z");

Deno.test("recognizes Urdu monthly profit request", () => {
  const text = normalizeText("اس مہینے کا منافع بتائیں");
  assert(isMonthlyReportQuestion(text), "Urdu profit request was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-12-01", "2026-12-31");
});

Deno.test("recognizes Urdu previous-month report request", () => {
  const text = normalizeText("پچھلے مہینے کی رپورٹ");
  assert(isMonthlyReportQuestion(text), "Urdu previous-month report was not recognized");
  assertRange(resolveRequestedMonth(text, december2026), "2026-11-01", "2026-11-30");
});

Deno.test("recognizes Roman Urdu stock request", () => {
  assert(isStockQuestion(normalizeText("Maujooda stock kitna hai")), "Stock request was not recognized");
});

Deno.test("recognizes explicit YYYY-MM month", () => {
  assertRange(resolveRequestedMonth(normalizeText("2026-02 profit"), december2026), "2026-02-01", "2026-02-28");
});

Deno.test("recognizes named English month and year", () => {
  assertRange(resolveRequestedMonth(normalizeText("December 2026 profit"), december2026), "2026-12-01", "2026-12-31");
});

Deno.test("rejects future report month", () => {
  assert(resolveRequestedMonth(normalizeText("2027-01 profit"), december2026) === null, "Future month must not be accepted");
});

Deno.test("asks for clarification when the report period is ambiguous", () => {
  assert(resolveRequestedMonth(normalizeText("profit"), december2026) === null, "Missing period must remain ambiguous");
});

Deno.test("handles previous month across a year boundary", () => {
  const january2027 = new Date("2027-01-02T08:00:00.000Z");
  assertRange(resolveRequestedMonth(normalizeText("last month report"), january2027), "2026-12-01", "2026-12-31");
});
