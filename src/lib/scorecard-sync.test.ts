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

  it("splits leads and takes Cortana's own frequency and cost per lead (Dec 27)", () => {
    const row = (o: Partial<CortanaSource>): CortanaSource => ({ source: "", leads: 0, spend: 0, impressions: 0, linkClicks: 0, lpViews: 0, video3s: 0, thruplays: 0, frequency: null, costPerLead: null, orders: 0, orderCash: 0, ...o });
    const meta = row({ source: "Meta Ads", leads: 45, spend: 495.39, impressions: 4244, linkClicks: 146, lpViews: 140, video3s: 1165, thruplays: 292, frequency: 1.206, costPerLead: 11.01 });
    const f = cortanaFields([meta, row({ source: "TikTok", leads: 6 }), row({ source: "Direct/Organic", leads: 4 })]);
    expect(f).toMatchObject({ "Leads (Paid)": 45, "Leads (Organic)": 10, "Cost per Lead (Meta)": 11.01, Frequency: 1.206, "Ad Spend Meta": 495.39 });
    expect(f.LCTR).toBeCloseTo(0.034, 3);
    expect(f["Landing Page Connect Rate"]).toBeCloseTo(0.959, 3);
    expect(f["Hook rate"]).toBeCloseTo(0.275, 3);
    expect(f["Hold Rate"]).toBeCloseTo(0.251, 3);
    expect(cortanaFields([row({ source: "TikTok", leads: 20 })])).toEqual({ "Leads (Paid)": 0, "Leads (Organic)": 20 });
    expect(cortanaFields([])).toEqual({});
  });
});
