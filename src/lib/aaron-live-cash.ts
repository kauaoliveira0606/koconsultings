/** Aaron's cash between two Eastern dates: Post Call Notes, Affiliate PCN, Follow Up Payment and low ticket, split paid / organic by the lead's GHL tags. Low ticket is always paid. */
import { isPaidDeal } from "@/lib/affiliate-payouts";
import { rowEasternDate, sumSourceForRange, type LiveCashResponse } from "@/lib/airtable/live-cash";
import { AARON_BASE_ID, getAaronAffiliatePcn, getAaronMarketingDailyMetrics, getAaronOrders } from "@/lib/airtable/tables-aaron";
import { getAaronPaidLeads } from "@/lib/ghl-connection";
import { orderCash, ordersByDay } from "@/lib/low-ticket-orders";

const POST_CALL_NOTES = { baseId: AARON_BASE_ID, tableId: "tbltiRXQvojxiTJaM", cashFields: ["Cash Collected"], emailField: "Email (Lead)" };
const FOLLOW_UP_PAYMENTS = {
  baseId: AARON_BASE_ID,
  tableId: "tblIv06rB4qG0msnZ",
  dateField: "Payment Collected Date",
  cashFields: ["Cash Collected"],
  emailField: "Lead Email",
};

export async function aaronCash(from: string, to: string): Promise<Omit<LiveCashResponse, "date" | "fetchedAt">> {
  const inRange = (d: string | null): d is string => !!d && d >= from && d <= to;
  const paidLeads = getAaronPaidLeads().catch((e) => {
    console.error("Aaron paid leads", e);
    return null;
  });
  const source = (s: typeof POST_CALL_NOTES) => paidLeads.then((p) => sumSourceForRange(s, from, to, p ?? undefined));
  const [postCallNotes, followUpPayments, pcn, orders, marketing, known] = await Promise.all([
    source(POST_CALL_NOTES),
    source(FOLLOW_UP_PAYMENTS),
    getAaronAffiliatePcn(),
    getAaronOrders(),
    getAaronMarketingDailyMetrics(),
    paidLeads,
  ]);
  const sold = pcn.filter((d) => inRange(rowEasternDate(d.date, d.createdTime)) && (d.cpaCash ?? 0) > 0);
  const cash = (list: typeof sold) => list.reduce((n, d) => n + (d.cpaCash ?? 0), 0);
  const affiliatePcn = {
    cash: cash(sold),
    ...(known ? { paidCash: cash(sold.filter((d) => isPaidDeal(d, known))) } : {}),
    entries: sold.length,
    lastEntryAt: sold.map((d) => d.createdTime).sort().at(-1) ?? null,
  };
  const days = [...ordersByDay(orders)].filter(([d]) => inRange(d)).map(([, o]) => o);
  const lowTicket = { cash: days.reduce((n, o) => n + orderCash(o), 0), entries: days.reduce((n, o) => n + o.unlock, 0) };
  const logs = [postCallNotes, affiliatePcn, followUpPayments];
  const total = logs.reduce((n, s) => n + s.cash, lowTicket.cash);
  const paid = logs.reduce((n, s) => n + (s.paidCash ?? 0), lowTicket.cash);
  const spend = marketing.filter((r) => inRange(r.date) && r.adSpendMeta !== null).map((r) => r.adSpendMeta!);
  return {
    total,
    // Without GHL nobody can be told apart, so the split stays blank instead of calling everyone organic.
    ...(known ? { paid, organic: total - paid } : {}),
    adSpend: spend.length ? spend.reduce((a, b) => a + b, 0) : null,
    lowTicket,
    postCallNotes,
    affiliatePcn,
    followUpPayments,
  };
}
