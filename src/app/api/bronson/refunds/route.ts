import { getRefundEntry, saveRefundEntry, type RefundEntry } from "@/lib/airtable/refunds";
import { BRONSON_BASE_ID, BRONSON_TABLE_IDS } from "@/lib/airtable/tables";
import { easternDateString } from "@/lib/date-range";

export const dynamic = "force-dynamic";

const REFUNDS = BRONSON_TABLE_IDS.refunds!;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const amount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** ?date=YYYY-MM-DD: what is already saved for that day. */
export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!DAY.test(date)) return Response.json({ error: "date (YYYY-MM-DD) is required" }, { status: 400 });
  return Response.json({ date, entry: await getRefundEntry(BRONSON_BASE_ID, REFUNDS, date) });
}

export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as (Partial<Record<keyof RefundEntry, unknown>> & { date?: unknown }) | null;
  const date = typeof b?.date === "string" ? b.date : "";
  if (!b || !DAY.test(date) || date > easternDateString(new Date())) {
    return Response.json({ error: "Pick today or an earlier day." }, { status: 400 });
  }
  const { refundCount, refundDollars, chargebackCount, chargebackDollars } = b;
  if (!amount(refundCount) || !amount(refundDollars) || !amount(chargebackCount) || !amount(chargebackDollars)) {
    return Response.json({ error: "Numbers only, 0 or more." }, { status: 400 });
  }
  if (!Number.isInteger(refundCount) || !Number.isInteger(chargebackCount)) {
    return Response.json({ error: "Counts must be whole numbers." }, { status: 400 });
  }
  const saved = await saveRefundEntry(BRONSON_BASE_ID, REFUNDS, date, { refundCount, refundDollars, chargebackCount, chargebackDollars });
  if (!saved) {
    return Response.json({ error: "This day has more than one row in the Refunds table. Fix it in Airtable." }, { status: 409 });
  }
  return Response.json({ ok: true });
}
