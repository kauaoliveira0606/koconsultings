import { describe, expect, it } from "vitest";
import { LOBBY_CONFIG, stagesFromNames } from "./offers";
import { DEFAULT_SETTINGS, quarterFor } from "./rules";
import { computeBoard, type Inputs } from "./score";

describe("Bronson lobby", () => {
  it("first reward quarter ends March 31, then calendar quarters", () => {
    const first = LOBBY_CONFIG.bronson.firstQuarter;
    expect(quarterFor("2026-12-15", first)).toEqual({ number: 1, start: "2026-12-01", end: "2027-03-31" });
    expect(quarterFor("2027-03-31", first).number).toBe(1);
    expect(quarterFor("2027-04-01", first)).toEqual({ number: 2, start: "2027-04-01", end: "2027-06-30" });
    expect(quarterFor("2027-10-15", first)).toEqual({ number: 4, start: "2027-10-01", end: "2027-12-31" });
  });

  it("sorts stages by name: closed in the affiliate pipeline is low ticket, elsewhere high ticket", () => {
    const s = stagesFromNames(
      [
        { id: "aff", stages: [{ id: "a1", name: "New Opt-In" }, { id: "a2", name: "Closed" }, { id: "a3", name: "No Pickup" }, { id: "a4", name: "Closed High Ticket" }] },
        { id: "mc", stages: [{ id: "m1", name: "Call Booked" }, { id: "m2", name: "Closed Won" }, { id: "m3", name: "No Close" }, { id: "m4", name: "Cancelled Call" }, { id: "m5", name: "Masterclass Purchase" }] },
      ],
      "aff"
    );
    expect(s).toEqual({ newOptIn: ["a1"], lowClosed: ["a2"], highClosed: ["a4", "m2"], booked: ["m1"] });
  });

  it("gives the high ticket close to the closer who filed the note, the show to the setter", () => {
    const input: Inputs = {
      now: new Date("2026-12-20T18:00:00Z"), cycle: { start: "2026-12-15", end: "2026-12-31" },
      settings: { ...DEFAULT_SETTINGS, points: { ...DEFAULT_SETTINGS.points, missedEod: 0, missedNote: 0, crmNotUpdated: 0 } },
      users: [{ id: "k", name: "Kendyl" }, { id: "j", name: "James" }],
      opps: [], calls: [], eods: [], lowNotes: [], followUps: [], verdicts: {},
      stages: { newOptIn: [], lowClosed: [], highClosed: [], booked: [] },
      htNotes: [{ leadName: "Lead", leadEmail: "lead@x.com", outcome: "Closed (PIF)", setter: "James", closer: "Kendyl", cash: 3000, date: "2026-12-16", createdTime: "2026-12-16T20:00:00.000Z" }],
    };
    const reps = computeBoard(input).board.reps;
    const k = reps.find((r) => r.id === "k")!;
    const j = reps.find((r) => r.id === "j")!;
    expect(k.highCloses).toBe(1);
    expect(k.cash).toBe(3000);
    expect(j.highCloses).toBe(0);
    expect(j.showed).toBe(1);
  });
});
