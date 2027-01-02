import type { GoalsConfig, MaxGoal, MinGoal } from "./goals";
import { cellStatus, type GoalDirection, type ScorecardGroup } from "./weekly-scorecard";

/**
 * Targets edited on the Scorecard tab (user, 2027-01-02), laid over the built-in
 * ones in goals.ts. Keyed by scorecard row. A null goal means "no target".
 */
export type RowTarget = { goal: number | null; direction: GoalDirection };
export type RowTargets = Record<string, RowTarget>;
export type RowPlan = { text: string; who: string; by: string | null };

/** Rows that follow another row's edited target until they get their own. */
const PARENT: Record<string, string> = {
  connectionRateBuyers: "connectionRate",
  connectionRatePaid: "connectionRate",
  connectionRateOrganic: "connectionRate",
  closeRateLtPaid: "closeRateLowTicket",
  closeRateLtOrganic: "closeRateLowTicket",
};

/** Rows that add up over the week: their target is for the full week. */
const TOTAL_ROWS = new Set([
  "totalCashCollected", "totalCashPaid", "totalCashOrganic", "adSpendMeta", "optInsPaid", "optInsOrganic", "base44OptInsOrganic",
  "vslViews", "dials", "pickups", "softwarePitched", "base44Signups", "base44Cash", "salesLowTicket", "salesLtPaid", "salesLtOrganic",
  "cashCollectedLowTicket", "cashLtPaid", "cashLtOrganic", "htVslViews", "htCallsBooked", "callsPaidBooked", "callsOrganicBooked",
  "htCallsShowed", "htDealsClosed", "htClosedPaid", "htClosedOrganic", "revenueHighTicket", "cashCollectedHighTicket", "cashHtPaid",
  "cashHtOrganic", "frontEnd.sales", "frontEnd.cash",
]);

/** Overview and Pacing read these goals.ts fields; counts and cash are left out because their targets are weekly. */
const RATE_FIELDS: Record<string, keyof GoalsConfig> = {
  roasTotal: "roasTotal",
  costPerLeadMeta: "costPerLeadMeta",
  cpaLowTicket: "cpaLowTicket",
  closeRateLowTicket: "closeRateLowTicket",
  connectionRate: "connectionRate",
  optInRate: "optInRate",
  hookRate: "hookRate",
  holdRate: "holdRate",
  linkClickThroughRate: "linkClickThroughRate",
  cpm: "cpm",
  adFrequency: "adFrequency",
  landingPageConnectRate: "landingPageConnectRate",
  vslPlayRate: "vslPlayRate",
  vslEngagementRate: "vslEngagementRate",
  htShowRate: "showRate",
  htCloseRate: "highTicketCloseRate",
  attributionRate: "attributionRate",
  yearlyShare: "yearlyShare",
  htBookingRateFromLt: "htBookingRateFromLt",
  avgSpeedToLead: "speedToLeadMinutes",
};

export function editedTarget(targets: RowTargets | undefined, key: string): RowTarget | null {
  return targets?.[key] ?? targets?.[PARENT[key] ?? ""] ?? null;
}

/** The built-in red line still applies when it sits on the bad side of the new target. */
function keepRedAt(redAt: number | null | undefined, wasDirection: GoalDirection | null, t: RowTarget): number | null {
  if (redAt == null || t.goal === null || wasDirection !== t.direction) return null;
  return (t.direction === "higher" ? redAt <= t.goal : redAt >= t.goal) ? redAt : null;
}

/** goals.ts with the edited rates in it, for Overview, Sales Team and Pacing. */
export function withTargets(goals: GoalsConfig, targets: RowTargets): GoalsConfig {
  const out: Record<string, unknown> = { ...goals, rowTargets: targets };
  for (const [key, field] of Object.entries(RATE_FIELDS)) {
    const t = targets[key];
    if (!t) continue;
    const base = goals[field] as MinGoal | MaxGoal | null | undefined;
    const lowerField = ["costPerLeadMeta", "cpaLowTicket", "cpm", "adFrequency", "speedToLeadMinutes"].includes(field);
    const direction: GoalDirection = lowerField ? "lower" : "higher";
    // Those pages only know one direction per metric, so a flipped one shows no target there rather than the old one.
    if (t.goal === null || t.direction !== direction) {
      out[field] = null;
    } else if (lowerField) {
      const redAbove = keepRedAt((base as MaxGoal | null)?.redAbove, direction, t);
      out[field] = { max: t.goal, ...(redAbove === null ? {} : { redAbove }) };
    } else {
      const redBelow = keepRedAt((base as MinGoal | null)?.redBelow, direction, t);
      out[field] = { min: t.goal, ...(redBelow === null ? {} : { redBelow }) };
    }
  }
  return out as GoalsConfig;
}

/** A row's target for the Overview cards: the edited one, or the built-in one passed in. */
export function rowTarget(
  targets: RowTargets | undefined,
  key: string,
  base: { goal: number | null | undefined; direction: GoalDirection | null; redAt?: number | null },
): { goal: number | null; direction: GoalDirection | null; redAt: number | null } {
  const t = editedTarget(targets, key);
  if (!t) return { goal: base.goal ?? null, direction: base.direction, redAt: base.redAt ?? null };
  return { goal: t.goal, direction: t.goal === null ? null : t.direction, redAt: keepRedAt(base.redAt, base.direction, t) };
}

/**
 * Puts edited targets and plans on the scorecard rows. A weekly total is judged
 * against the share of its target due so far, so a good Monday isn't red.
 */
export function applyToGroups(
  groups: ScorecardGroup[],
  targets: RowTargets,
  plans: Record<string, RowPlan>,
  completedDays: number,
): ScorecardGroup[] {
  return groups.map((g) => ({
    ...g,
    rows: g.rows.map((r) => {
      const { goal, direction, redAt } = rowTarget(targets, r.key, { goal: r.goal, direction: r.goalDirection, redAt: r.redAt });
      const weekly = TOTAL_ROWS.has(r.key);
      const dueSoFar = goal !== null && weekly ? (goal * completedDays) / 7 : goal;
      return {
        ...r,
        goal,
        goalDirection: direction,
        redAt,
        weekly,
        dueSoFar,
        plan: plans[r.key] ?? null,
        days: r.days.map((d) => ({ ...d, status: weekly ? null : cellStatus(d.value, goal, direction, redAt) })),
        week: { ...r.week, status: cellStatus(r.week.value, dueSoFar, direction, weekly ? null : redAt) },
      };
    }),
  }));
}
