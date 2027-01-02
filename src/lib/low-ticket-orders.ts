/** Aaron's low ticket orders: The Remote Sales Playbook ($20) and its two upsells, one row per payment. Pure math. */
import { normalizeEmail } from "./airtable/lead-source-lookup";
import { PRICES, type Orders } from "./front-end-metrics";

export type LowTicketOrder = { date: string | null; product: string | null; email: string | null; phone: string | null };

/** Same prices as Bronson's front end and bumps (user, 2026-12-31). */
const PRODUCT: Record<string, keyof Orders> = { Playbook: "unlock", Scripts: "bump1", "Objection Crusher": "bump2" };

export function ordersByDay(orders: LowTicketOrder[]): Map<string, Orders> {
  const days = new Map<string, Orders>();
  for (const o of orders) {
    const key = PRODUCT[o.product ?? ""];
    if (!o.date || !key) continue;
    const day = days.get(o.date) ?? { unlock: 0, bump1: 0, bump2: 0 };
    day[key] += 1;
    days.set(o.date, day);
  }
  return days;
}

export const orderCash = (o: Orders) => o.unlock * PRICES.unlock + o.bump1 * PRICES.bump1 + o.bump2 * PRICES.bump2;

export const orderCashByDay = (orders: LowTicketOrder[]): Map<string, number> => new Map([...ordersByDay(orders)].map(([d, o]) => [d, orderCash(o)]));

/** One per person: the Playbook buyers, by their first purchase. */
export function playbookBuyers(orders: LowTicketOrder[]): LowTicketOrder[] {
  const first = new Map<string, LowTicketOrder>();
  const sorted = orders.filter((o) => o.date && o.product === "Playbook").sort((a, b) => a.date!.localeCompare(b.date!));
  sorted.forEach((o, i) => {
    const key = normalizeEmail(o.email) ?? `row-${i}`;
    if (!first.has(key)) first.set(key, o);
  });
  return [...first.values()];
}
