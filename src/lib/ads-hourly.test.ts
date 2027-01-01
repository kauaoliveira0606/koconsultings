import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/airtable/client", () => ({}));
vi.mock("@/lib/airtable/tables", () => ({}));
vi.mock("@/lib/metrics", () => ({}));
import { hoursFromRunningTotals } from "./ads-cortana";

const r = (hour: string, leads: number, entityId = "a") => ({ hour, campaign: "", entityId, leads, registrations: 0, booked: 0, sales: 0, revenue: leads * 10 });

describe("hourly ads", () => {
  it("turns the day so far into what each hour added", () => {
    const out = hoursFromRunningTotals([r("2027-01-01T02:00", 9), r("2027-01-01T00:00", 5), r("2027-01-01T01:00", 6), r("2027-01-02T00:00", 2), r("2027-01-01T01:00", 1, "b")]);
    const leads = (h: string, id = "a") => out.find((x) => x.hour === h && x.entityId === id)?.leads;
    expect([leads("2027-01-01T00:00"), leads("2027-01-01T01:00"), leads("2027-01-01T02:00"), leads("2027-01-02T00:00"), leads("2027-01-01T01:00", "b")]).toEqual([5, 1, 3, 2, 1]);
    expect(out.reduce((n, x) => n + x.revenue, 0)).toBe(120);
  });
});
