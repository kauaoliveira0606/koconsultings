import { describe, expect, it } from "vitest";
import { AVAL_WORK_END_HOUR_ET, workingMinutesBetween } from "./sales-team-metrics";

// January: Eastern is UTC-5, so 9am ET is 14:00Z and 10pm ET is 03:00Z the next day.
const min = (a: string, b: string, end?: number) => workingMinutesBetween(Date.parse(a), Date.parse(b), end);

describe("speed to lead working hours (9am-10pm ET)", () => {
  it("counts normally inside the window", () => expect(min("2027-01-02T17:00:00Z", "2027-01-02T17:04:00Z")).toBe(4));
  it("starts an overnight opt-in at 9am", () => expect(min("2027-01-02T07:00:00Z", "2027-01-02T14:03:00Z")).toBe(3));
  it("stops at 10pm and resumes at 9am", () => expect(min("2027-01-02T02:58:00Z", "2027-01-02T14:03:00Z")).toBe(5));
  it("starts a 10:30pm opt-in at 9am", () => expect(min("2027-01-02T03:30:00Z", "2027-01-02T14:02:00Z")).toBe(2));
  it("keeps Aval at 11pm", () => expect(min("2027-01-02T03:30:00Z", "2027-01-02T14:02:00Z", AVAL_WORK_END_HOUR_ET)).toBe(32));
});
