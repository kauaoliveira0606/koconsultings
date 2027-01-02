import { expect, test, vi } from "vitest";
import { EXPENSE_TABLES, expensesByMonth, reimbursementsByMonth, updateExpense, withBaselineExpenses, type Expense } from "./airtable/expenses";

vi.mock("@/lib/airtable/client", () => ({ AirtableError: Error }));
vi.mock("@/lib/date-range", () => ({ easternDateString: () => "2027-01-15" }));

const bill = (month: string, cost: number, paidByMe = false): Expense => ({ id: `rec${month}${cost}`, tool: "T", cost, month, paidByMe });

test("empty months repeat the last list from Dec 2026, and keep the baseline before that", () => {
  const list = withBaselineExpenses([bill("2026-09", 1259), bill("2026-12", 647), bill("2026-12", 557, true)], "2026-09");
  const totals = expensesByMonth(list);
  expect(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01"].map((m) => totals.get(m))).toEqual([1259, 1000, 1000, 1204, 1204]);
  expect(reimbursementsByMonth(list).get("2027-01")).toBe(557);
});

test("a client whose last list is November carries it into December", () => {
  expect(expensesByMonth(withBaselineExpenses([bill("2026-11", 971)], "2026-09")).get("2026-12")).toBe(971);
});

test("editing a carried-over month saves its own copy and leaves the source month alone", async () => {
  vi.stubEnv("AIRTABLE_PAT", "test");
  const db = [
    { id: "recA", fields: { Tool: "CRM", Cost: 135, Month: "2026-12-01", "Paid By Me": true } },
    { id: "recB", fields: { Tool: "Zoom", Cost: 99, Month: "2026-12-01", "Paid By Me": false } },
  ];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (init.method === "POST") {
      const records = body.records.map((r: { fields: (typeof db)[0]["fields"] }, i: number) => ({ id: `recNew${i}`, fields: r.fields }));
      db.push(...records);
      return Response.json({ records });
    }
    if (init.method === "PATCH") Object.assign(db.find((r) => url.endsWith(r.id))!.fields, body.fields);
    return Response.json({ records: db });
  });
  await updateExpense(EXPENSE_TABLES.bronson, "2027-01", "recA", { cost: 150 });
  expect(db.map((r) => [r.fields.Tool, r.fields.Cost, r.fields.Month, r.fields["Paid By Me"]])).toEqual([
    ["CRM", 135, "2026-12-01", true],
    ["Zoom", 99, "2026-12-01", false],
    ["CRM", 150, "2027-01-01", true],
    ["Zoom", 99, "2027-01-01", false],
  ]);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
