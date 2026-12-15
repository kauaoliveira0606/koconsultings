/** Remote Sales HQ Ranked Lobby: point values, tiers, settings and shared types. Safe to import in the browser. */

export const DEFAULT_POINTS = {
  lowTicketClose: 100,
  highTicketClose: 1000,
  /** Points per full cash step: the big multiplier is cash collected, not deal count. */
  cashPoints: 20,
  cashStep: 200,
  booked: 20,
  /** A call they booked actually showed. */
  showed: 40,
  /** Dial milestones, per rep per day. Hitting 300 pays 100 for the day in total, not 50 + 100. */
  dials150: 50,
  dials300: 100,
  connected: 5,
  speedToLead: 25,
  /** EOD + post-call notes on time and the CRM clean, per day. */
  compliance: 10,
  /** Closing a lead that was dialed, went quiet for 7+ days, then got dialed again. */
  revivedClose: 200,
  /** Weekly bonuses, Sunday to Saturday. */
  weeklyTopPoints: 5000,
  weeklyTopCash: 5000,
  /** Deductions, entered as positive numbers and taken off. */
  missedEod: 100,
  missedNote: 100,
  /** A closed lead with a post-call note whose GoHighLevel deal isn't marked won. */
  crmNotUpdated: 100,
};
export type Points = typeof DEFAULT_POINTS;

export const POINT_LABELS: Record<keyof Points, string> = {
  lowTicketClose: "Low ticket close (Base44 Closed)",
  highTicketClose: "High ticket close",
  cashPoints: "Cash bonus points per step",
  cashStep: "Cash step ($ collected)",
  booked: "High ticket call booked",
  showed: "Booked call showed",
  dials150: "150 dials in a day",
  dials300: "300 dials in a day (total for the day)",
  connected: "Connected conversation (60s+)",
  speedToLead: "First dial inside 5 minutes",
  compliance: "EOD + notes + CRM clean (per day)",
  revivedClose: "Revived Lead Close (7+ days)",
  weeklyTopPoints: "WEEKLY BONUS: most points",
  weeklyTopCash: "WEEKLY BONUS: most cash collected",
  missedEod: "DEDUCT: missed or late EOD",
  missedNote: "DEDUCT: each missed or late post-call note",
  crmNotUpdated: "DEDUCT: each closed lead not updated in GoHighLevel",
};

export const TIERS = [
  { name: "Bronze", min: 0, color: "#c2793a", emblem: "🥉" },
  { name: "Silver", min: 5000, color: "#eef6ff", emblem: "🥈" },
  { name: "Gold", min: 15000, color: "#eab308", emblem: "🥇" },
  { name: "Platinum", min: 30000, color: "#38bdf8", emblem: "💎" },
] as const;

export function tierIndex(points: number): number {
  let i = 0;
  TIERS.forEach((t, n) => {
    if (points >= t.min) i = n;
  });
  return i;
}

export const SPEED_MINUTES = 5;
export const CONNECTED_SECONDS = 60;
/** A lost deal with fewer dials than this gets a red flag. */
export const MIN_DIALS_BEFORE_LOST = 3;
/** Days without a dial before a lead counts as gone quiet. */
export const COLD_DAYS = 7;
/** How far before the cycle calls are read. */
export const CALL_LOOKBACK_DAYS = 45;
/** EODs and post-call notes for a day are on time until this hour (ET) the next morning. */
export const DEADLINE_HOUR = 3;
/** Filing a missed EOD or post-call note afterwards gives back this share of what it cost. */
export const LATE_REFUND = 0.25;

export const SPIFF_METRICS = {
  dialsBeforeNoon: "Most dials before noon ET",
  dials: "Most dials",
  connections: "Most connections",
  speedWins: "Most 5-minute first dials",
  booked: "Most calls booked",
  showed: "Most shows",
  cash: "Most cash collected",
} as const;
export type SpiffMetric = keyof typeof SPIFF_METRICS;

export type Settings = {
  points: Points;
  /** Blank = the current calendar month (points reset on the 1st). */
  cycleStart: string;
  cycleEnd: string;
  /** First day weekly bonuses count. Blank = not started yet (user will name the date). */
  weeklyBonusStart: string;
  spiffText: string;
  spiffMetric: SpiffMetric | "";
  rewardText: string;
  /** Name as typed on Airtable forms -> name of the GoHighLevel user. */
  aliases: Record<string, string>;
  /** GoHighLevel user name -> the name shown on the board. */
  names: Record<string, string>;
  /** Require a GHL contact note on every connected lead for the daily compliance points. */
  requireNotes: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  points: DEFAULT_POINTS,
  cycleStart: "",
  cycleEnd: "",
  weeklyBonusStart: "",
  spiffText: "",
  spiffMetric: "",
  rewardText: "The top point-earner from December 1 to the end of February wins an all-expenses-paid trip to Miami.",
  aliases: { Ewan: "Evan Smith" },
  names: { "Evan Smith": "Ewan", "James Smith": "James" },
  requireNotes: true,
};

export type Verdict = { ok: boolean; eodOnTime: boolean; missing: string[] };

/** One rep wins the trip for sure (user, 2026-12-02); a second seat is still to be disclosed. */
export const QUARTER_WINNERS = 1;
export const QUARTER_PRIZE = "All-expenses-paid Miami trip";

/**
 * Reward quarters. The first one is set per offer (Aaron: Dec 1 to end of Feb; Bronson: Dec 1 to
 * Mar 31); every one after it runs the next three calendar months.
 */
export function quarterFor(day: string, first: { start: string; end: string } = { start: "2026-12-01", end: "2027-02-28" }): { number: number; start: string; end: string } {
  if (day <= first.end) return { number: 1, ...first };
  const [ey, em] = first.end.split("-").map(Number);
  const [y, m] = day.split("-").map(Number);
  const index = Math.floor(((y - ey) * 12 + (m - em) - 1) / 3); // 0 = the quarter right after the first.
  const startMonth = em + index * 3; // Months after December of the year before `ey`, 0-based from ey-01.
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { number: index + 2, start: iso(new Date(Date.UTC(ey, startMonth, 1))), end: iso(new Date(Date.UTC(ey, startMonth + 3, 0))) };
}

/** One month's totals per rep id, kept so the quarter can add them up. */
export type MonthTotals = Record<string, { name: string; points: number; cash: number; closes: number }>;
export type QuarterStanding = { id: string; name: string; points: number; cash: number; closes: number };

/** Add up every stored month (keyed by its first day) that starts inside the quarter. */
export function quarterStandings(months: Record<string, MonthTotals>, quarter: { start: string; end: string }): QuarterStanding[] {
  const sum = new Map<string, QuarterStanding>();
  for (const [start, totals] of Object.entries(months).sort(([a], [b]) => a.localeCompare(b))) {
    if (start < quarter.start || start > quarter.end) continue;
    for (const [id, t] of Object.entries(totals)) {
      const s = sum.get(id) ?? { id, name: t.name, points: 0, cash: 0, closes: 0 };
      sum.set(id, { id, name: t.name, points: s.points + t.points, cash: s.cash + t.cash, closes: s.closes + t.closes });
    }
  }
  return [...sum.values()].sort((a, b) => b.points - a.points || b.cash - a.cash || a.name.localeCompare(b.name));
}

export type RepRow = {
  id: string;
  name: string;
  rank: number;
  points: number;
  tier: number;
  dials: number;
  connections: number;
  speedWins: number;
  booked: number;
  showed: number;
  lowCloses: number;
  highCloses: number;
  cash: number;
  compliantDays: number;
  streak: number;
  /** Points taken off, newest first. */
  deductions: { day: string; points: number; what: string }[];
  /** Lost deals closed out with too few dials. */
  flags: { deal: string; dials: number }[];
  /** What kept the latest judged day from paying, if anything. */
  lastVerdict: { day: string; verdict: Verdict } | null;
  breakdown: Record<string, number>;
  /** Outbound dials per day of the cycle. */
  dailyDials: Record<string, number>;
  /** Closes and cash per day, for the Discord cards. */
  dailyCloses: Record<string, number>;
  dailyCash: Record<string, number>;
  /** Points per day of the cycle up to today. */
  daily: Record<string, number>;
};

export type WeekLeader = { names: string[]; value: number };

export type Board = {
  /** Business name over the board; Remote Sales HQ when absent. */
  brand?: string;
  updatedAt: string;
  cycle: { start: string; end: string };
  today: string;
  reps: RepRow[];
  unattributed: { name: string; cash: number; stage: string }[];
  weeks: { label: string; start: string; end: string; points: Record<string, number> }[];
  spiff: { text: string; metric: string; leaderId: string | null; value: number } | null;
  rewardText: string;
  points: Points;
  /** Weekly bonuses; `current` is null until they have started. */
  weekly?: { startsOn: string; current: { start: string; end: string; points: WeekLeader | null; cash: WeekLeader | null } | null };
  /** The Miami race. Absent on boards saved before it existed. */
  quarter?: { number: number; start: string; end: string; standings: QuarterStanding[] };
};
