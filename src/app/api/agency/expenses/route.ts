import {
  EXPENSE_TABLES,
  addExpense,
  deleteExpense,
  effectiveExpenses,
  isExpenseOffer,
  listExpenses,
  parseCost,
  updateExpense,
  withBaselineExpenses,
} from "@/lib/airtable/expenses";
import { AGENCY_DATA_START } from "@/lib/agency";

// Always needs live Airtable data.
export const dynamic = "force-dynamic";

/** Every expense for one month ("YYYY-MM"), per offer. */
export async function GET(request: Request) {
  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return Response.json({ error: "month query param (YYYY-MM) is required" }, { status: 400 });
  }
  const [bronson, aaron] = await Promise.all([
    listExpenses(EXPENSE_TABLES.bronson),
    listExpenses(EXPENSE_TABLES.aaron),
  ]);
  const from = AGENCY_DATA_START.slice(0, 7);
  const forMonth = (table: typeof EXPENSE_TABLES.bronson, saved: typeof bronson) =>
    withBaselineExpenses(effectiveExpenses(table, saved), from).filter((e) => e.month === month);
  return Response.json({
    bronson: forMonth(EXPENSE_TABLES.bronson, bronson),
    aaron: forMonth(EXPENSE_TABLES.aaron, aaron),
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    offer?: unknown;
    month?: unknown;
    tool?: unknown;
    cost?: unknown;
  } | null;
  const month = typeof body?.month === "string" ? body.month : "";
  const tool = typeof body?.tool === "string" ? body.tool.trim() : "";
  const cost = typeof body?.cost === "string" ? parseCost(body.cost) : null;
  if (!isExpenseOffer(body?.offer) || !/^\d{4}-\d{2}$/.test(month) || !tool || cost === null) {
    return Response.json(
      { error: "Expected { offer, month: YYYY-MM, tool, cost } with a number in cost" },
      { status: 400 }
    );
  }
  await addExpense(EXPENSE_TABLES[body.offer], month, tool, cost);
  return Response.json({ ok: true });
}

const MONTH = /^\d{4}-\d{2}$/;
const RECORD_ID = /^rec\w+$/;

type RowBody = { offer?: unknown; month?: unknown; id?: unknown; tool?: unknown; cost?: unknown; paidByMe?: unknown } | null;

// Edits one expense: its name, its cost, or who paid it.
export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => null)) as RowBody;
  const tool = typeof body?.tool === "string" ? body.tool.trim() : undefined;
  const cost = typeof body?.cost === "string" ? parseCost(body.cost) : undefined;
  const paidByMe = typeof body?.paidByMe === "boolean" ? body.paidByMe : undefined;
  if (
    !isExpenseOffer(body?.offer) ||
    typeof body?.month !== "string" ||
    !MONTH.test(body.month) ||
    typeof body?.id !== "string" ||
    !RECORD_ID.test(body.id) ||
    tool === "" ||
    cost === null ||
    (tool === undefined && cost === undefined && paidByMe === undefined)
  ) {
    return Response.json({ error: "Expected { offer, month, id } and a tool, cost or paidByMe" }, { status: 400 });
  }
  await updateExpense(EXPENSE_TABLES[body.offer], body.month, body.id, { tool, cost, paidByMe });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => null)) as RowBody;
  if (
    !isExpenseOffer(body?.offer) ||
    typeof body?.month !== "string" ||
    !MONTH.test(body.month) ||
    typeof body?.id !== "string" ||
    !RECORD_ID.test(body.id)
  ) {
    return Response.json({ error: "Expected { offer, month, id }" }, { status: 400 });
  }
  await deleteExpense(EXPENSE_TABLES[body.offer], body.month, body.id);
  return Response.json({ ok: true });
}
