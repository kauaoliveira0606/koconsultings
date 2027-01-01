import { describe, expect, it } from "vitest";
import { connectionByDay, connectionTotals, type GhlLead } from "./connection-rate";

const lead = (id: string, date: string, tags: string[], connected = false): GhlLead => ({ id, date, tags, connected });
const days = connectionByDay([
  lead("a", "2026-12-29", ["base44 organic"], true),
  lead("b", "2026-12-29", ["base44 organic"]),
  lead("c", "2027-01-01", ["base44 organic"], true), // maybe an ad, GHL can't say
  lead("d", "2027-01-02", ["base44 organic", "meta ads"], true),
  lead("e", "2027-01-02", ["base44 organic", "meta ads"]),
  lead("f", "2027-01-02", ["base44 paid"]),
  lead("g", "2027-01-02", ["base44 organic"], true),
  lead("x", "2027-01-02", ["ai-store-unlock-buyer"], true), // no opt-in tag
]);

describe("connection rate from GHL", () => {
  it("counts each opt-in once and puts ad leads under paid", () => {
    expect(connectionTotals(days, { start: "2027-01-02", end: "2027-01-02" })).toEqual({
      total: { optIns: 4, connected: 2, rate: 0.5 },
      paid: { optIns: 3, connected: 1, rate: 1 / 3 },
      organic: { optIns: 1, connected: 1, rate: 1 },
    });
  });
  it("gives the total but no split on days GHL can't tell, and blanks empty ranges", () => {
    expect(connectionTotals(days, { start: "2027-01-01", end: "2027-01-01" })).toMatchObject({ total: { rate: 1 }, paid: { rate: null, optIns: null }, organic: { rate: null } });
    expect(connectionTotals(days, { start: "2026-12-29", end: "2027-01-01" })).toMatchObject({ total: { optIns: 3, connected: 2 }, organic: { optIns: 2, connected: 1 } });
    expect(connectionTotals(days, { start: "2027-02-01", end: "2027-02-01" }).total.rate).toBeNull();
  });
});
