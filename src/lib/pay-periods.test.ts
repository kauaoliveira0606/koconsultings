import { describe, expect, it } from "vitest";
import { buildPayPeriods, openingPeriod } from "./pay-periods";

const bronson = { firstMonth: "2026-08", firstMonthSplitDay: 21, weeklyFrom: "2026-12-14", holdDays: 21 };
const aaron = { cadence: "weekly" as const, firstMonth: "2026-09", holdDays: 21 };
const list = (o: Parameters<typeof buildPayPeriods>[0], today: string) => buildPayPeriods(o, today).filter((p) => p.kind === "period");

describe("pay periods", () => {
  it("moves Bronson to weeks with no day in two periods", () => {
    const periods = list(bronson, "2027-01-02");
    expect(periods.slice(0, 4).map((p) => [p.start, p.end, p.readyOn])).toEqual([
      ["2026-12-28", "2027-01-03", "2027-01-18"],
      ["2026-12-21", "2026-12-27", "2027-01-11"],
      ["2026-12-14", "2026-12-20", "2027-01-04"],
      ["2026-12-01", "2026-12-13", undefined],
    ]);
    for (let i = 1; i < periods.length; i++) expect(periods[i].end < periods[i - 1].start).toBe(true);
  });

  it("opens on the newest week Base44 has paid", () => {
    expect(list(aaron, "2027-01-02").slice(3, 6).map((p) => [p.start, p.readyOn])).toEqual([["2026-12-07", "2026-12-28"], ["2026-11-30", "2026-12-21"], ["2026-11-23", "2026-12-14"]]);
    expect(openingPeriod(list(aaron, "2027-01-02"), "2027-01-02")?.start).toBe("2026-12-07");
    expect(openingPeriod(list(aaron, "2027-01-04"), "2027-01-04")?.start).toBe("2026-12-14");
    expect(openingPeriod(list(bronson, "2027-01-04"), "2027-01-04")?.start).toBe("2026-12-14");
  });

  it("keeps offers without a hold as they were", () => {
    const weekly = { cadence: "weekly" as const, firstMonth: "2026-09" };
    expect(openingPeriod(list(weekly, "2026-12-29"), "2026-12-29")?.start).toBe("2026-12-21");
    expect(openingPeriod(list(weekly, "2027-01-02"), "2027-01-02")?.start).toBe("2026-12-28");
    expect(list(weekly, "2027-01-02")[0].readyOn).toBeUndefined();
  });
});
