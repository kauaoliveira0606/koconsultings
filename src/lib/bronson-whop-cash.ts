/**
 * Whop cash per Eastern day, split paid / organic, so it can sit on the
 * Marketing Daily Metrics rows and reach every total from there (user,
 * 2026-12-17: templates and Bronson AI count in Total Cash Collected).
 */
import { isPaidSource, lookupSource, type LeadSourceLookup } from "./airtable/lead-source-lookup";
import { BRONSON_AI_PRODUCT, isAddOn, type WhopPayment } from "./bronson-whop";

export type Split = { paid: number; organic: number };
export type WhopCashDay = { addOns: Split; ai: Split };

/** The AI Store Unlock and its two order bumps, sold on ecom-mba.com/ai. */
const FRONT_END_PRODUCTS = new Set(["prod_4slnc1gAIQBJb", "prod_Gy0gMHKMg1ccB", "prod_p8iB7r8Q275YM"]);

/**
 * Front end buyers never opt in, so the opt-in can't say where they came from. Cortana can:
 * `adCash` is what it credits to Meta Ads each day, and that much of the unmatched cash is paid.
 *
 * A buyer whose opt-in was paid traffic counts as paid; anyone else, or no match, is organic.
 */
export function whopCashByDay(payments: WhopPayment[], leads: LeadSourceLookup, adCash: Map<string, number> = new Map()): Map<string, WhopCashDay> {
  const byDay = new Map<string, WhopCashDay>();
  const adCashLeft = new Map(adCash);
  for (const p of payments) {
    const kind = p.productId === BRONSON_AI_PRODUCT ? "ai" : isAddOn(p.productId) ? "addOns" : null;
    const cash = p.gross - p.refunded;
    if (!kind || cash <= 0) continue;
    const day = byDay.get(p.date) ?? { addOns: { paid: 0, organic: 0 }, ai: { paid: 0, organic: 0 } };
    let paid = isPaidSource(lookupSource(leads, p.email));
    if (FRONT_END_PRODUCTS.has(p.productId)) {
      const left = adCashLeft.get(p.date) ?? 0;
      // Cortana rounds each payment, so a few cents short still counts.
      if (left + 1 >= cash) paid = true;
      if (paid) adCashLeft.set(p.date, left - cash);
    }
    const side = paid ? "paid" : "organic";
    day[kind][side] = Math.round((day[kind][side] + cash) * 100) / 100;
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
    ...(whopAi > (form.bronsonAiCash ?? 0)
      ? { bronsonAiCash: whopAi, bronsonAiCashPaid: day.ai.paid, bronsonAiCashOrganic: day.ai.organic }
      : {}),
  };
}
