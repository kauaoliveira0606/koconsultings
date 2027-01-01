import { describe, expect, it } from "vitest";
import type { AdsDailyRow } from "./ads-cortana";
import { AUTO_ROW, adFields, planSync, type DayValues } from "./scorecard-sync";

const date = "2026-12-31";
const day: DayValues = { date, create: true, live: { "Front End Cash": 49.02, "Front End AOV": null }, ads: { "Ad Spend Meta": 194.27, LCTR: 0.04081 } };

describe("scorecard sync", () => {
  it("makes the row when the form isn't in, and not for an unfinished day", () => {
    expect(planSync([], [day]).create).toEqual([{ fields: { Date: date, [AUTO_ROW]: true, "Front End Cash": 49.02, "Ad Spend Meta": 194.27, LCTR: 0.0408 } }]);
    expect(planSync([], [{ ...day, create: false }]).create).toEqual([]);
  });

  it("does nothing on the next run", () => {
    const made = { id: "auto", fields: planSync([], [day]).create[0].fields };
    expect(planSync([made], [day])).toEqual({ create: [], update: [], remove: [] });
  });

  it("moves to the form's row, puts Cortana over typed ad numbers and drops its own row", () => {
    const made = { id: "auto", fields: { ...planSync([], [day]).create[0].fields, Created: "x" } };
    const form = { id: "form", fields: { Date: date, "Ad Spend Meta": 200, "Leads (Organic)": 18 } };
    expect(planSync([made, form], [day])).toEqual({ create: [], update: [{ id: "form", fields: { "Front End Cash": 49.02, "Ad Spend Meta": 194.27, LCTR: 0.0408 } }], remove: ["auto"] });
  });

  it("never removes a row a person typed on, or one it didn't make", () => {
    const edited = { id: "auto", fields: { Date: date, [AUTO_ROW]: true, "Leads (Paid)": 4 } };
    const forms = ["f1", "f2"].map((id) => ({ id, fields: { Date: date } }));
    expect(planSync([edited, ...forms], [day]).remove).toEqual([]);
  });

  it("keeps the typed ad numbers when Cortana has none", () => {
    const form = { id: "form", fields: { Date: date, "Ad Spend Meta": 200, "Front End Cash": 49.02 } };
    expect(planSync([form], [{ ...day, ads: {} }]).update).toEqual([]);
    expect(planSync([form], [{ ...day, ads: { "Ad Spend Meta": null } }]).update).toEqual([]);
  });

  it("matches the team's typed ad numbers for Nov 23", () => {
    const row = (o: Partial<AdsDailyRow>) => ({ level: "campaign", spend: 0, impressions: 0, linkClicks: 0, lpViews: 0, video3s: 0, thruplays: 0, ...o }) as AdsDailyRow;
    const f = adFields([row({ spend: 539.14, impressions: 4244, linkClicks: 146, lpViews: 140, video3s: 1165, thruplays: 292 }), row({ level: "ad" as never, spend: 539.14 })]);
    expect(f["Ad Spend Meta"]).toBe(539.14);
    expect(f["CPM's"]).toBeCloseTo(127.04, 2);
    expect(f.LCTR).toBeCloseTo(0.034, 3);
    expect(f["Landing Page Connect Rate"]).toBeCloseTo(0.959, 3);
    expect(f["Hook rate"]).toBeCloseTo(0.275, 3);
    expect(f["Hold Rate"]).toBeCloseTo(0.251, 3);
    expect(adFields([])).toEqual({});
  });
});
