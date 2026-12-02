import type { GoalsConfig } from "./goals";

/**
 * Aaron's own targets — kept separate from Bronson's `goals.ts` since they're
 * a different offer. Confirmed KPI targets set 2026-09-22: connection rate
 * 30%, opt-in rate 20%, close rate 35% (both low- and high-ticket), overall
 * funnel conversion rate 10%. Everything else still has no confirmed target,
 * so it stays null (renders as "No goal set") instead of borrowing a number
 * that was never verified for this offer.
  *
 * Client KPI targets updated 2026-09-29 (same across all 3 client dashboards):
 * show rate 70%, close rate 35%, low-ticket close rate 40%, VSL play rate
 * 50%, engagement rate 20% (both updated 2026-10-23), CAC $100, attribution rate 90%, landing page
 * connect rate 80%, ROAS 3x, connection rate 40%, yearly share 30%, cost per
 * lead $15.
 */
export async function getAaronGoals(): Promise<GoalsConfig> {
  return {
    adSpendMeta: null,
    // Webinar cost per lead, user's line 2026-10-19: good under $30.
    costPerLeadMeta: { max: 30 },
    cashCollectedLowTicket: null,
    funnelConversionRate: { min: 0.1 },
    roasTotal: { min: 3 },
    roasLowTicket: { min: 3 },
    cpaLowTicket: { max: 100 },
    totalCashCollected: null,
    optInsPaid: null,
    optInsOrganic: null,
    vslViews: null,
    dials: null,
    salesLowTicket: null,
    closeRateLowTicket: { min: 0.4 },
    // User's KPI lines, 2026-10-14 (both offers): good / bad, yellow between.
    landingPageConnectRate: { min: 0.8, redBelow: 0.7 },
    optInRate: { min: 0.2 },
    webinarOptInRate: { min: 0.3, redBelow: 0.2 },
    // Take rate (paid + organic), user's line 2026-10-18: green at 5%, bad under 2%.
    vipTakeRate: { min: 0.05, redBelow: 0.02 },
    hookRate: { min: 0.3, redBelow: 0.3 },
    holdRate: { min: 0.25, redBelow: 0.15 },
    linkClickThroughRate: { min: 0.02, redBelow: 0.005 },
    cpm: { max: 20, redAbove: 80 },
    adFrequency: { max: 2, redAbove: 3.5 },
    vslPlayRate: { min: 0.5 },
    vslEngagementRate: { min: 0.2 },
    connectionRate: { min: 0.4 },
    highTicketCloseRate: { min: 0.35 },
    showRate: { min: 0.7 },
    attributionRate: { min: 0.9 },
    yearlyShare: { min: 0.3 },
    // HT Booking Rate (from Affiliate): user's KPI 2026-12-01, over 10% is good.
    htBookingRateFromLt: { min: 0.1 },
    speedToLeadMinutes: { max: 5 },
    touchPointsPerLead: { min: 5 },
  };
}
