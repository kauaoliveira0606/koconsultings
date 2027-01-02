/** Loads Aaron's low ticket numbers: the quiz on remotesaleshq.io/remote, its $20 Playbook and two upsells. */
import { aaronBookings } from "@/lib/aaron-funnel";
import { airtableListAll } from "@/lib/airtable/client";
import {
  AARON_BASE_ID,
  AARON_VISITORS_TABLE_ID,
  getAaronAffiliatePcn,
  getAaronMarketingDailyMetrics,
  getAaronOrders,
  getAaronPostCallNotes,
} from "@/lib/airtable/tables-aaron";
import { easternDateString } from "@/lib/date-range";
import { FRONT_END_FROM, type FrontEndData } from "@/lib/front-end-metrics";
import { orderCash, ordersByDay, playbookBuyers } from "@/lib/low-ticket-orders";
import { CLOSED_OUTCOMES } from "@/lib/sales-cycle";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export async function getAaronFrontEndData(): Promise<FrontEndData> {
  const [orders, visits, marketing, affiliate, notes, bookings] = await Promise.all([
    getAaronOrders(),
    airtableListAll<Record<string, unknown>>(AARON_BASE_ID, AARON_VISITORS_TABLE_ID),
    getAaronMarketingDailyMetrics(),
    getAaronAffiliatePcn(),
    getAaronPostCallNotes(),
    aaronBookings(easternDateString()),
  ]);
  const mix = ordersByDay(orders);
  const spend = new Map<string, number>();
  for (const r of marketing) if (r.date && r.date >= FRONT_END_FROM) spend.set(r.date, (spend.get(r.date) ?? 0) + (r.adSpendMeta ?? 0));
  const visitors = new Map<string, number>();
  const checkouts = new Map<string, number>();
  for (const { fields: f } of visits) {
    const d = String(f.Date ?? "");
    if (!d) continue;
    visitors.set(d, (visitors.get(d) ?? 0) + num(f.Visitors));
    checkouts.set(d, (checkouts.get(d) ?? 0) + num(f.Checkouts));
  }
  const days: FrontEndData["days"] = new Map();
  for (const date of new Set([...mix.keys(), ...spend.keys(), ...visitors.keys()])) {
    const day = mix.get(date) ?? { unlock: 0, bump1: 0, bump2: 0 };
    days.set(date, { orders: day.unlock + day.bump1 + day.bump2, cash: orderCash(day), spend: spend.get(date) ?? 0, mix: day });
  }
  return {
    days,
    visitors,
    checkouts,
    closes: [],
    buyers: playbookBuyers(orders),
    affiliate: affiliate.map((a) => ({ date: a.date, email: a.leadEmail, phone: a.leadPhone })),
    clients: notes.filter((n) => CLOSED_OUTCOMES.includes(n.callOutcome ?? "")).map((n) => ({ date: n.date, email: n.leadEmail })),
    bookings: bookings.filter((b) => !b.canceled).map((b) => ({ date: b.bookedDate, email: b.email ?? null })),
  };
}
