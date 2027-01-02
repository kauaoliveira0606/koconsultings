import { AirtableError, airtableListFresh, airtableReload } from "./client";
import { parseDateOnly, parseNumericText } from "./parse";

/** One day of the Refunds table, typed in on the Scorecard tab. */
export type RefundEntry = {
  refundCount: number;
  refundDollars: number;
  chargebackCount: number;
  chargebackDollars: number;
};

type Columns = Record<keyof RefundEntry, string>;
export const BRONSON_REFUND_COLUMNS: Columns = {
  refundCount: "Refund count",
  refundDollars: "Refund dollars",
  chargebackCount: "Chargebacks",
  chargebackDollars: "Chargebacks dollars",
};
/** Aaron's table calls chargebacks disputes. */
export const AARON_REFUND_COLUMNS: Columns = { ...BRONSON_REFUND_COLUMNS, chargebackCount: "Disputes", chargebackDollars: "Dispute dollars" };
const KEYS = Object.keys(BRONSON_REFUND_COLUMNS) as (keyof RefundEntry)[];
export type RefundsTable = { baseId: string; tableId: string; columns: Columns };

async function rowsOn(baseId: string, tableId: string, date: string) {
  const records = await airtableListFresh(baseId, tableId);
  return records.filter((r) => parseDateOnly(r.fields.Date) === date);
}

/** What is saved for a day, rows added up as the dashboard does. Null when nothing is. */
export async function getRefundEntry({ baseId, tableId, columns }: RefundsTable, date: string): Promise<RefundEntry | null> {
  const rows = await rowsOn(baseId, tableId, date);
  if (!rows.length) return null;
  const sum = (key: keyof RefundEntry) => rows.reduce((t, r) => t + (parseNumericText(r.fields[columns[key]]) ?? 0), 0);
  return Object.fromEntries(KEYS.map((k) => [k, sum(k)])) as RefundEntry;
}

/** Sets a day's numbers: updates the day's row, or adds one. False when the day has several rows, which are never guessed at. */
export async function saveRefundEntry({ baseId, tableId, columns }: RefundsTable, date: string, entry: RefundEntry): Promise<boolean> {
  const pat = process.env.AIRTABLE_PAT;
  if (!pat) throw new AirtableError("Missing AIRTABLE_PAT environment variable", 500);
  const rows = await rowsOn(baseId, tableId, date);
  if (rows.length > 1) return false;
  const numbers = Object.fromEntries(KEYS.map((k) => [columns[k], entry[k]]));
  const res = await fetch(`https://api.airtable.com/v0/${baseId}/${tableId}${rows[0] ? `/${rows[0].id}` : ""}`, {
    method: rows[0] ? "PATCH" : "POST",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    // typecast: works whether the columns are numbers or text.
    body: JSON.stringify({ fields: rows[0] ? numbers : { Date: date, ...numbers }, typecast: true }),
    cache: "no-store",
  });
  if (!res.ok) throw new AirtableError(`Refund save failed (${res.status}): ${await res.text()}`, res.status);
  // Saved either way: a failed refresh only means the dashboard catches up a minute later.
  await airtableReload(baseId, tableId).catch((err) => console.error("Refunds refresh", err));
  return true;
}
