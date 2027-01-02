import { describe, expect, it } from "vitest";
import { connectionByDay, connectionTotals, isUsaNumber, type GhlLead } from "./connection-rate";

const lead = (id: string, date: string, tags: string[], lastCall: string | null = null, bought: string | null = null): GhlLead => ({ id, date, tags, lastCall, bought, usa: true });
const ai = ["base44 organic", "meta ads"];
const days = connectionByDay([
  lead("a", "2027-01-02", ai, "2027-01-02"),
  lead("b", "2027-01-02", ai),
  lead("c", "2027-01-02", ["base44 paid"]),
  lead("d", "2027-01-02", ["base44 organic"], "2027-01-02"),
  lead("e", "2027-01-02", ai, "2027-01-04", "2027-01-03"), // reached after buying
  lead("f", "2027-01-02", ai, "2027-01-02", "2027-01-03"), // reached only before buying
  lead("g", "2026-11-01", [], "2027-01-03", "2027-01-03"), // old contact who bought
  lead("x", "2027-01-02", ["something else"], "2027-01-02"), // not an opt-in
]);

describe("connection rate from GHL", () => {
  it("splits opt-ins into paid and organic and keeps buyers apart", () => {
    expect(connectionTotals(days, { start: "2027-01-02", end: "2027-01-02" })).toEqual({
      total: { optIns: 6, connected: 4, rate: 4 / 6 },
      paid: { optIns: 5, connected: 3, rate: 3 / 5 },
      organic: { optIns: 1, connected: 1, rate: 1 },
      paidOptIns: { optIns: 3, connected: 1, rate: 1 / 3 },
      buyers: { optIns: 0, connected: 0, rate: null },
    });
  });
  it("counts buyers on their purchase day, by calls from then on", () => {
    expect(connectionTotals(days, { start: "2027-01-03", end: "2027-01-03" }).buyers).toEqual({ optIns: 3, connected: 2, rate: 2 / 3 });
  });
  it("knows a US or Canada number from a Caribbean one and the rest", () => {
    expect(["+12125550100", "(212) 555-0100", "1 416 555 0100", "+17875550100"].map(isUsaNumber)).toEqual([true, true, true, true]);
    expect(["+18765550100", "+18685550100", "+447470000000", "+6421555010", "", null].map(isUsaNumber)).toEqual([false, false, false, false, false, false]);
  });
  it("is blank on empty ranges", () => {
    expect(connectionTotals(days, { start: "2027-02-01", end: "2027-02-01" }).total.rate).toBeNull();
  });
});
