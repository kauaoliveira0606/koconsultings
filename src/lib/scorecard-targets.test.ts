import { describe, expect, it } from "vitest";
import type { GoalsConfig } from "./goals";
import { applyToGroups, rowTarget, withTargets } from "./scorecard-targets";
import type { ScorecardRow } from "./weekly-scorecard";

const row = (key: string, value: number | null, extra: Partial<ScorecardRow> = {}): ScorecardRow => ({
  key, label: key, format: "number", goal: null, goalDirection: null, cash: false, days: [], week: { value, status: null }, ...extra,
});
const one = (r: ScorecardRow, targets = {}, plans = {}, days = 7) => applyToGroups([{ emoji: "", title: "", rows: [r] }], targets, plans, days)[0].rows[0];
const cpm = { goal: 20, goalDirection: "lower" as const, redAt: 80 };

describe("edited scorecard targets", () => {
  it("leaves a row without edits as it was", () => {
    expect(one(row("cpm", 66, cpm))).toMatchObject({ goal: 20, goalDirection: "lower", redAt: 80, week: { status: "yellow" } });
  });
  it("uses the new number, and keeps the built-in red line only while it makes sense", () => {
    expect(one(row("cpm", 66, cpm), { cpm: { goal: 70, direction: "lower" } })).toMatchObject({ goal: 70, redAt: 80, week: { status: "green" } });
    expect(one(row("cpm", 101, cpm), { cpm: { goal: 100, direction: "lower" } })).toMatchObject({ redAt: null, week: { status: "yellow" } });
  });
  it("can flip which way is better, and can remove a target", () => {
    expect(one(row("cpm", 66, cpm), { cpm: { goal: 20, direction: "higher" } }).week.status).toBe("green");
    expect(one(row("cpm", 66, cpm), { cpm: { goal: null, direction: "lower" } })).toMatchObject({ goal: null, goalDirection: null, week: { status: null } });
  });
  it("judges a weekly total by the days that are done", () => {
    const t = { totalCashCollected: { goal: 7000, direction: "higher" as const } };
    expect(one(row("totalCashCollected", 1000), t, {}, 1)).toMatchObject({ goal: 7000, dueSoFar: 1000, week: { status: "green" } });
    expect(one(row("totalCashCollected", 1000), t, {}, 7).week.status).toBe("red");
  });
  it("sub rows follow the main connection rate until they have their own", () => {
    const base = { goal: 0.4, direction: "higher" as const };
    const main = { connectionRate: { goal: 0.3, direction: "higher" as const } };
    expect(rowTarget(main, "connectionRatePaid", base).goal).toBe(0.3);
    expect(rowTarget({ ...main, connectionRatePaid: { goal: 0.5, direction: "higher" } }, "connectionRatePaid", base).goal).toBe(0.5);
    expect(rowTarget(main, "bookedConnRatePaid", base).goal).toBe(0.4);
  });
  it("carries edited rates to Overview, but never weekly totals", () => {
    const goals = { cpm: { max: 20, redAbove: 80 }, hookRate: { min: 0.3, redBelow: 0.3 }, totalCashCollected: null } as GoalsConfig;
    const out = withTargets(goals, { cpm: { goal: 30, direction: "lower" }, hookRate: { goal: 0.2, direction: "higher" }, totalCashCollected: { goal: 9, direction: "higher" } });
    expect(out.cpm).toEqual({ max: 30, redAbove: 80 });
    expect(out.hookRate).toEqual({ min: 0.2 });
    expect(out.totalCashCollected).toBeNull();
  });
  it("attaches the plan", () => {
    const plan = { text: "Call faster", who: "Ana", by: "2027-01-10" };
    expect(one(row("cpm", 1), {}, { cpm: plan }).plan).toEqual(plan);
  });
});
