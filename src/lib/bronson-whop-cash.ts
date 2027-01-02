/**
 * Whop cash per Eastern day, split paid / organic, so it can sit on the
 * Marketing Daily Metrics rows and reach every total from there (user,
 * 2026-12-17: templates and Bronson AI count in Total Cash Collected).
 */
import { isPaidSource, lookupSource, type LeadSourceLookup } from "./airtable/lead-source-lookup";
import { FRONT_END_FROM } from "./front-end-metrics";
import { BRONSON_AI_PRODUCT, isAddOn, type WhopPayment } from "./bronson-whop";

export type Split = { paid: number; organic: number };
/** `frontEnd` is the low ticket part of `addOns.paid`. */
export type WhopCashDay = { addOns: Split; ai: Split; frontEnd?: number };

/** The AI Store Unlock and its two order bumps, sold on ecom-mba.com/ai. */
const FRONT_END_PRODUCTS = new Set(["prod_4slnc1gAIQBJb", "prod_Gy0gMHKMg1ccB", "prod_p8iB7r8Q275YM"]);

/**
 * Low ticket only runs on paid traffic (user, 2027-01-01), so front end cash is always paid.
 * `lowTicket` is that cash per day from Cortana, which replaces Whop's (user: Cortana, not Whop);
 * Whop only covers a day Cortana has no clear number for.
 * For the rest, a buyer whose opt-in was paid traffic counts as paid; anyone else, or no match, is organic.
 */
export function whopCashByDay(payments: WhopPayment[], leads: LeadSourceLookup, lowTicket: Map<string, number> = new Map()): Map<string, WhopCashDay> {
  const byDay = new Map<string, WhopCashDay>();
  for (const [date, cash] of lowTicket) if (cash > 0) byDay.set(date, { addOns: { paid: cash, organic: 0 }, ai: { paid: 0, organic: 0 }, frontEnd: cash });
  for (const p of payments) {
    const frontEnd = FRONT_END_PRODUCTS.has(p.productId) && p.date >= FRONT_END_FROM;
    if (frontEnd && lowTicket.has(p.date)) continue;
    const kind = p.productId === BRONSON_AI_PRODUCT ? "ai" : isAddOn(p.productId) ? "addOns" : null;
    const cash = p.gross - p.refunded;
    if (!kind || cash <= 0) continue;
    const day = byDay.get(p.date) ?? { addOns: { paid: 0, organic: 0 }, ai: { paid: 0, organic: 0 } };
    const paid = frontEnd || isPaidSource(lookupSource(leads, p.email));
    const side = paid ? "paid" : "organic";
    day[kind][side] = Math.round((day[kind][side] + cash) * 100) / 100;
    if (frontEnd) day.frontEnd = Math.round(((day.frontEnd ?? 0) + cash) * 100) / 100;
    byDay.set(p.date, day);
  }
  return byDay;
}

type AiCash = { bronsonAiCash: number | null; bronsonAiCashPaid: number | null; bronsonAiCashOrganic: number | null };

/**
 * A day's Whop cash as form fields. Templates have no form field, so they
 * always count. Bronson AI does: the day takes the bigger of the form and
 * Whop, never both, so a sale that is also logged by hand counts once.
 */
export function whopCashFields(day: WhopCashDay, form: AiCash) {
  const whopAi = day.ai.paid + day.ai.organic;
  return {
    addOnCashPaid: day.addOns.paid,
    addOnCashOrganic: day.addOns.organic,
    ...(day.frontEnd ? { frontEndCash: day.frontEnd } : {}),
    ...(whopAi > (form.bronsonAiCash ?? 0)
      ? { bronsonAiCash: whopAi, bronsonAiCashPaid: day.ai.paid, bronsonAiCashOrganic: day.ai.organic }
      : {}),
  };
}
