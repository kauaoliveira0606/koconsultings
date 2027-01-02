/**
 * Bronson's affiliate numbers on the Airtable Scorecard, from the Affiliate PCN instead
 * of the Daily form (user, 2027-01-01). The PCN says what was sold; the payout follows
 * the user's own rates, so a typo on the PCN can't change it. Pure math; front-end.ts
 * loads and writes.
 */
import { normalizeEmail } from "./airtable/lead-source-lookup";
import { closedDeals, peopleCount } from "./closed-people";

const digitsOf = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "");

/** +1 area codes. Everything else on +1 that isn't Canada, Puerto Rico or another island is the US. */
const CANADA = new Set("204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 460 468 474 506 514 519 537 548 568 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942".split(" "));
const DOMINICAN_REPUBLIC = new Set(["809", "829", "849"]);
/** Islands on +1 that the rate list doesn't name. */
const OTHER_NANP = new Set("242 246 264 268 284 340 345 441 473 649 658 664 670 671 684 721 758 767 784 868 869 876".split(" "));

/** Shopify's payout by country (user's list, 2027-01-01), keyed by calling code. */
const SHOPIFY_RATES: [number, string][] = [
  [90, "44"],
  [67.5, "61"],
  [45, "45 33 49 353 39 31 34"], // Denmark, France, Germany, Ireland, Italy, Netherlands, Spain
  [36, "64"], // New Zealand
  [36, "43 32 359 385 357 420 372 358 30 36 354 371 423 370 352 356 47 48 351 40 421 386 46 41"], // rest of the EU, Iceland, Norway, Switzerland, Liechtenstein
  [27, "971 966 974 965 973 968 972 962 961"], // Gulf states, Israel, Jordan, Lebanon
  [18, "81 86 852"], // Japan, China, Hong Kong
  [22.5, "91 65 60 66 63 62 84 82 886 92 880 94"], // rest of Asia
  [9, "52 55 54 56 57 51 593 598 595 591 58 506 507 502 503 504 505"], // Latin America
];
const BY_CODE = new Map(SHOPIFY_RATES.flatMap(([rate, codes]) => codes.split(" ").map((c) => [c, rate] as const)));

/** Shopify's payout for a buyer's phone number, or null when the number doesn't say or the list doesn't have the country. */
export function shopifyPayout(phone: string | null | undefined): number | null {
  let d = digitsOf(phone).replace(/^00/, "");
  if (d.length === 10 && !(phone ?? "").trim().startsWith("+")) d = `1${d}`;
  if (d.length < 10) return null;
  if (d.startsWith("1")) {
    if (d.length !== 11) return null;
    const area = d.slice(1, 4);
    if (CANADA.has(area)) return 81;
    if (DOMINICAN_REPUBLIC.has(area)) return 9;
    return OTHER_NANP.has(area) ? null : 90; // US and Puerto Rico
  }
  for (const n of [3, 2]) {
    const rate = BY_CODE.get(d.slice(0, n));
    if (rate !== undefined) return rate;
  }
  return null;
}

/** Scorecard column prefix for a PCN's "Which software". */
export function softwareColumn(software: string | null): string | null {
  const s = (software ?? "").toLowerCase();
  if (s.includes("base44")) return "Base44";
  if (s.includes("highlevel")) return "GoHighLevel";
  if (s.includes("constant")) return "Constant Contact";
  if (s.includes("shopify")) return "Shopify";
  if (s.includes("wix")) return "Wix Domain";
  if (s.includes("llc")) return "LLC";
  if (s.includes("bank") || s.includes("revolut")) return "Business Banking";
  return null;
}

export type PcnDeal = {
  id: string;
  date: string | null;
  repName: string | null;
  leadName: string | null;
  leadEmail: string | null;
  leadPhone?: string | null;
  software: string | null;
  plan: string | null;
  cpaCash: number | null;
};

/** What GoHighLevel's partner site pays each account (user, 2027-01-02: Bronson's is 120). */
export const GHL_PAYOUT = { bronson: 120, aaron: 130 };
type PayoutOffer = keyof typeof GHL_PAYOUT;

/**
 * Which tool an Aaron PCN is for. The form got "Which affiliate?" on Dec 29; blank before
 * that means Base44, except a $130 deal, which can only be GoHighLevel (Dec 28).
 */
export const aaronPcnSoftware = (fields: Record<string, unknown>, cash: number | null): string => {
  const typed = [fields["Which affiliate?"], fields["Which Software"]].find((v): v is string => typeof v === "string" && !!v.trim());
  return typed ?? (cash === GHL_PAYOUT.aaron ? "GoHighLevel" : "Base44");
};

/** What a deal pays. Tools without a set rate (Wix, LLC, Business Banking) keep the PCN's amount. */
export function payout(d: Pick<PcnDeal, "software" | "plan" | "leadPhone" | "cpaCash">, offer: PayoutOffer = "bronson"): number {
  switch (softwareColumn(d.software)) {
    case "GoHighLevel":
      return GHL_PAYOUT[offer];
    case "Constant Contact":
      return 200;
    case "Base44":
      return /year/i.test(d.plan ?? "") ? 275 : 225;
    case "Shopify":
      return shopifyPayout(d.leadPhone) ?? d.cpaCash ?? 0;
    default:
      return d.cpaCash ?? 0;
  }
}

/** No partner site feed tells us about these sales, so the rep's PCN is what they are paid on (user, 2027-01-02). */
export const paidFromPcn = (software: string | null) => ["Constant Contact", "LLC", "Business Banking"].includes(softwareColumn(software) ?? "");

/** What a Bronson PCN is worth: reps type GoHighLevel at 130, it pays 120. */
export const bronsonLoggedCash = (software: string | null, cash: number | null) =>
  cash && softwareColumn(software) === "GoHighLevel" ? GHL_PAYOUT.bronson : cash;

/** Filled from the PCN every day, zeros included. */
const AUTOMATIC = ["GoHighLevel", "Base44", "Wix Domain", "Shopify", "Constant Contact"];
/** Still on the Daily form; the PCN only fills them when it has a deal. */
const TYPED = ["LLC", "Business Banking"];

/** What a rep earns on the affiliate cash they close (user, 2027-01-01). */
export const AFFILIATE_COMMISSION_RATE = 0.1;

/** The buyer checked out alone: no rep on the PCN, or "Self Checkout" picked as the rep. Pays no commission. */
export const isSelfCheckout = (rep: string | null | undefined) => !rep?.trim() || /^self\b/i.test(rep.trim());

/** Whether a deal's buyer is in `paid` (emails and 10-digit phones of paid leads). */
export const isPaidDeal = (d: Pick<PcnDeal, "leadEmail" | "leadPhone">, paid: Set<string>) =>
  paid.has(normalizeEmail(d.leadEmail) ?? "-") || paid.has(digitsOf(d.leadPhone).slice(-10) || "-");

/**
 * One day's affiliate columns. `paid` is every email and 10-digit phone known to be a paid
 * lead; anyone else is organic, the same rule the leads follow.
 */
export function affiliateDay(pcn: PcnDeal[], date: string, paid: Set<string>, offer: PayoutOffer = "bronson"): { live: Record<string, number>; typed: Record<string, number | null> } {
  const deals = pcn.filter((d) => d.date === date);
  const isPaid = (d: PcnDeal) => isPaidDeal(d, paid);
  const cash = (list: PcnDeal[]) => Math.round(list.reduce((n, d) => n + payout(d, offer), 0) * 100) / 100;
  const live: Record<string, number> = {};
  for (const [side, list] of [["Paid", deals.filter(isPaid)], ["Organic", deals.filter((d) => !isPaid(d))]] as const) {
    live[`Affiliate – Sales (${side})`] = list.length;
    live[`Affiliate – People Sold (${side})`] = peopleCount(closedDeals(list));
    live[`Affiliate – Cash Collected (${side})`] = cash(list);
  }
  const typed: Record<string, number | null> = {};
  for (const tool of [...AUTOMATIC, ...TYPED]) {
    const list = deals.filter((d) => softwareColumn(d.software) === tool);
    const auto = AUTOMATIC.includes(tool);
    const to: Record<string, number | null> = auto ? live : typed;
    to[`${tool} – Signups`] = auto || list.length ? list.length : null;
    to[`${tool} – Total Cash`] = auto || list.length ? cash(list) : null;
  }
  return { live, typed };
}
