/**
 * Aaron's Airtable Scorecard without the Daily form, the way Bronson's works (user, 2027-01-01):
 * ad and lead numbers from his own Cortana, affiliate sales from the Affiliate PCN at the set
 * payouts, high ticket from the Post Call Notes and Follow Up Payments, low ticket from its
 * orders table. From FRONT_END_FROM on; anything typed before it stays.
 */
import { affiliateDay } from "@/lib/affiliate-payouts";
import { getAaronFrontEndData } from "@/lib/aaron-front-end";
import { rowEasternDate } from "@/lib/airtable/live-cash";
import { getAaronAffiliatePcn, getAaronFollowUpPayments, getAaronPostCallNotes } from "@/lib/airtable/tables-aaron";
import { getAaronCortanaDays } from "@/lib/cortana-data";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { AARON_FRONT_END_METRICS, FRONT_END_FROM, frontEndStats } from "@/lib/front-end-metrics";
import { getAaronPaidLeads } from "@/lib/ghl-connection";
import { normalizeEmail } from "@/lib/airtable/lead-source-lookup";
import { highTicketDays } from "@/lib/high-ticket-days";
import { CLOSED_OUTCOMES } from "@/lib/sales-cycle";
import { aaronColumns, cortanaFields, type DayValues } from "@/lib/scorecard-sync";

type Columns = Map<string, Record<string, number>>;

/** His affiliate deals, and everybody GHL has as a paid lead. */
async function affiliateDeals() {
  const [pcn, paid] = await Promise.all([getAaronAffiliatePcn(), getAaronPaidLeads()]);
  return { paid, deals: pcn.map((d) => ({ ...d, software: d.brand, date: rowEasternDate(d.date, d.createdTime) })) };
}

async function highTicket(): Promise<Columns> {
  const [notes, followUps, paid] = await Promise.all([getAaronPostCallNotes(), getAaronFollowUpPayments(), getAaronPaidLeads()]);
  const isPaid = (email: string | null) => paid.has(normalizeEmail(email) ?? "-");
  const days = highTicketDays(
    [
      ...notes.map((n) => ({ date: rowEasternDate(n.date, n.createdTime), cash: n.cashCollected, revenue: n.totalRevenue, closed: CLOSED_OUTCOMES.includes(n.callOutcome ?? ""), paid: isPaid(n.leadEmail) })),
      ...followUps.map((f) => ({ date: rowEasternDate(f.date, f.createdTime), cash: f.cashCollected, revenue: null, closed: false, paid: isPaid(f.leadEmail) })),
    ],
    FRONT_END_FROM,
  );
  return new Map([...days].map(([d, f]) => [d, aaronColumns(f) as Record<string, number>]));
}

const orEmpty = <T>(what: string, read: Promise<T>, none: T) =>
  read.catch((e) => {
    console.error(`Aaron scorecard: ${what}`, e);
    return none;
  });

/** What the sources say right now, per day and column, laid over the sheet so today counts before the 4 AM fill. A source that can't be read leaves the sheet's own numbers. */
export async function aaronLiveColumns(): Promise<Columns> {
  const [affiliate, high, cortana] = await Promise.all([
    orEmpty("affiliate", affiliateDeals(), null),
    orEmpty("high ticket", highTicket(), new Map() as Columns),
    getAaronCortanaDays(),
  ]);
  const out: Columns = new Map();
  const put = (date: string, fields: Record<string, number | null>) =>
    out.set(date, { ...out.get(date), ...(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null)) as Record<string, number>) });
  for (const date of new Set(affiliate?.deals.map((d) => d.date))) {
    if (date && date >= FRONT_END_FROM) put(date, aaronColumns(affiliateDay(affiliate!.deals, date, affiliate!.paid, "aaron").live));
  }
  for (const [date, fields] of high) put(date, fields);
  for (const [date, day] of cortana) put(date, cortanaFields(day, true));
  return out;
}

/** Every day since the switch, for the 4 AM job. Low ticket stays blank until its first sale. */
export async function aaronScorecardDays(now = new Date()): Promise<DayValues[]> {
  const [data, { deals, paid }, high, cortana] = await Promise.all([getAaronFrontEndData(), affiliateDeals(), highTicket(), getAaronCortanaDays(true)]);
  const today = easternDateString(now);
  const launched = [...data.days].filter(([, d]) => d.orders > 0).map(([d]) => d).sort()[0];
  const out: DayValues[] = [];
  for (let date = FRONT_END_FROM; date <= today; date = addDaysToDateString(date, 1)) {
    const affiliate = affiliateDay(deals, date, paid, "aaron");
    const stats = launched && date >= launched ? frontEndStats(data, { start: date, end: date }) : null;
    const day = cortana.get(date);
    out.push({
      date,
      create: date < today,
      live: {
        ...Object.fromEntries(AARON_FRONT_END_METRICS.map((m) => [m.field, stats?.[m.key] ?? null])),
        ...aaronColumns(affiliate.live),
        "Low Ticket – Sales (Paid)": stats?.sales ?? null,
        "Low Ticket – People Sold (Paid)": stats ? data.buyers.filter((b) => b.date === date).length : null,
        "Low Ticket – Cash Collected (Paid)": stats?.cash ?? null,
      },
      ads: { ...affiliate.typed, ...high.get(date), ...(day && date < today ? cortanaFields(day, true) : {}) },
    });
  }
  return out;
}
