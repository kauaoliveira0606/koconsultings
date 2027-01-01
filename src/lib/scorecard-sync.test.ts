import { describe, expect, it } from "vitest";
import type { AdsDailyRow } from "./ads-cortana";
import { AUTO_ROW, adFields, leadFields, planSync, type DayValues } from "./scorecard-sync";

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

  it("splits leads: Meta Ads paid, everything else organic", () => {
    const sources = [["Meta Ads", 25], ["TikTok", 4], ["YouTube Organic", 4], ["Instagram Bio", 3], ["Direct/Organic", 1], ["Untracked (No Page Views)", 1]].map(([source, leads]) => ({ source: String(source), leads: Number(leads) }));
    const f = leadFields(sources, 194.27);
    expect(f).toMatchObject({ "Leads (Paid)": 25, "Leads (Organic)": 13 });
    expect(f["Cost per Lead (Meta)"]).toBeCloseTo(7.77, 2);
    expect(leadFields(sources.slice(1), null)).toEqual({ "Leads (Paid)": 0, "Leads (Organic)": 13, "Cost per Lead (Meta)": null });
    expect(leadFields([], 100)).toEqual({});
  });

  it("weighs campaign frequency by impressions, skipping campaigns without one", () => {
    const c = (frequency: number | null, impressions: number) => ({ level: "campaign", spend: 10, impressions, linkClicks: 1, lpViews: 1, video3s: 1, thruplays: 1, frequency }) as AdsDailyRow;
    expect(adFields([c(1.2, 300), c(2, 100), c(null, 500)]).Frequency).toBeCloseTo(1.4, 6);
    expect(adFields([c(1.66, 300)]).Frequency).toBeCloseTo(1.66, 6);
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
