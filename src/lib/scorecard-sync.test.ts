import { describe, expect, it } from "vitest";
import type { CortanaSource } from "./collectors";
import { AUTO_ROW, cortanaFields, planSync, type DayValues } from "./scorecard-sync";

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

  it("totals every campaign for paid, and every other source for organic (Dec 27)", () => {
    const row = (o: Partial<CortanaSource>): CortanaSource => ({ source: "", leads: 0, spend: 0, impressions: 0, linkClicks: 0, lpViews: 0, video3s: 0, thruplays: 0, frequency: null, orders: 0, orderCash: 0, ...o });
    const sources = [row({ source: "Meta Ads", leads: 45 }), row({ source: "TikTok", leads: 6 }), row({ source: "Direct/Organic", leads: 4 })];
    const campaigns = [
      row({ source: "Affiliate", leads: 28, spend: 437.62, impressions: 5216, frequency: 1.211, linkClicks: 100, lpViews: 90, video3s: 1000, thruplays: 250 }),
      row({ source: "Leads", leads: 17, spend: 57.77, impressions: 733, frequency: 1.1719, linkClicks: 50, lpViews: 30, video3s: 200, thruplays: 50 }),
    ];
    const f = cortanaFields({ sources, campaigns });
    expect(f).toMatchObject({ "Leads (Paid)": 45, "Leads (Organic)": 10, "Landing Page Connect Rate": 0.8, "Hold Rate": 0.25 });
    expect(f["Ad Spend Meta"]).toBeCloseTo(495.39, 2);
    expect(f["Cost per Lead (Meta)"]).toBeCloseTo(11.01, 2);
    expect(f.Frequency).toBeCloseTo(1.206, 3);
    expect(cortanaFields({ sources: sources.slice(1), campaigns: [] })).toEqual({ "Leads (Paid)": 0, "Leads (Organic)": 10 });
    expect(cortanaFields({ sources: [], campaigns: [] })).toEqual({});
  });
});
