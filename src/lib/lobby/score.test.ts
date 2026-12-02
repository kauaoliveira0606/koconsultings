import { describe, expect, it } from "vitest";
import { postsFor } from "./report";
import { DEFAULT_SETTINGS, quarterFor, quarterStandings } from "./rules";
import { complianceCases, computeBoard, cycleFor, onTime, sundayOf, STAGES, type Call, type Inputs, type Opp } from "./score";

const opp = (o: Partial<Opp> & { id: string }): Opp => ({
  name: o.id, contactId: `c-${o.id}`, email: `${o.id}@x.com`, stageId: STAGES.newOptIn, status: "open", assignedTo: "u1",
  value: 0, lostReasonId: null, createdAt: "2026-12-02T15:00:00.000Z", statusChangedAt: "2026-12-02T15:00:00.000Z", stages: [], ...o,
});
const call = (id: string, contactId: string, at: string, seconds = 0, userId = "u1"): Call => ({ id, contactId, at, seconds, userId, outbound: true });
const note = (id: string, date = "2026-12-02", cash = 0, who = "Ewan", createdTime = `${date}T17:00:00.000Z`) => ({ rep: who, leadName: id, leadEmail: `${id}@x.com`, cash, date, createdTime });
const base = (patch: Partial<Inputs>): Inputs => ({
  now: new Date("2026-12-05T18:00:00Z"), cycle: { start: "2026-12-01", end: "2026-12-31" }, settings: quiet,
  users: [{ id: "u1", name: "Evan Smith" }, { id: "u2", name: "James Smith" }],
  opps: [], calls: [], eods: [], htNotes: [], lowNotes: [], followUps: [], verdicts: {}, ...patch,
});
// Earning rules are tested with deductions switched off; deductions have their own tests.
const quiet = { ...DEFAULT_SETTINGS, points: { ...DEFAULT_SETTINGS.points, missedEod: 0, missedNote: 0, crmNotUpdated: 0 } };
const rep = (i: Inputs, id = "u1") => computeBoard(i).board.reps.find((r) => r.id === id)!;

describe("ranked lobby scoring", () => {
  it("pays one connection per lead per day, and the 5 minute bonus", () => {
    const r = rep(base({ opps: [opp({ id: "a" })], calls: [call("1", "c-a", "2026-12-02T15:04:00.000Z", 90), call("2", "c-a", "2026-12-02T16:00:00.000Z", 90)] }));
    expect(r.points).toBe(5 + 25);
    expect(r.dials).toBe(2);
  });
  it("no speed bonus after 5 minutes", () => {
    expect(rep(base({ opps: [opp({ id: "a" })], calls: [call("1", "c-a", "2026-12-02T15:06:00.000Z")] })).speedWins).toBe(0);
  });
  it("counts closes and cash from Airtable, not GHL won deals", () => {
    const ghlOnly = opp({ id: "z", stageId: STAGES.lowClosed, status: "won", value: 999 });
    const r = rep(base({ opps: [ghlOnly], lowNotes: [note("a", "2026-12-02", 300), note("b", "2026-12-02", 300), note("b", "2026-12-02", 300)] }));
    expect([r.lowCloses, r.cash, r.points]).toEqual([2, 600, 2 * 100 + 3 * 20]);
  });
  it("falls back to the Affiliate EOD on a day with no post-call note", () => {
    const eod = { name: "Ewan", date: "2026-12-02", createdTime: "2026-12-03T02:00:00Z", affiliate: { closes: 2, cash: 450, booked: 1, showed: 0 } };
    const typed = rep(base({ eods: [eod] }));
    expect([typed.lowCloses, typed.cash, typed.booked]).toEqual([2, 450, 1]);
    expect(rep(base({ eods: [eod], lowNotes: [note("a", "2026-12-02", 225)] })).lowCloses).toBe(1);
  });
  it("shows the board names while forms still match", () => {
    const r = rep(base({ lowNotes: [note("a", "2026-12-02", 0, "James")] }), "u2");
    expect([r.name, r.lowCloses]).toEqual(["James", 1]);
    expect(rep(base({ lowNotes: [note("a")] })).name).toBe("Ewan");
  });
  it("lists closes whose rep name matches nobody", () => {
    const { board } = computeBoard(base({ lowNotes: [note("a", "2026-12-02", 225, "Zed")] }));
    expect(board.unattributed).toHaveLength(1);
    expect(board.reps).toHaveLength(0);
  });
  it("pays booked and shown calls, matching the form name to the GHL user", () => {
    const r = rep(base({
      opps: [opp({ id: "a", stages: [{ id: STAGES.bookedOutbound, at: "2026-12-02T16:00:00.000Z" }] })],
      htNotes: [{ leadName: "a", leadEmail: "a@x.com", outcome: "No Close", setter: "Ewan", cash: 0, date: "2026-12-03", createdTime: "2026-12-03T20:00:00Z" }],
    }));
    expect([r.booked, r.showed, r.points]).toEqual([1, 1, 60]);
  });
  it("pays dial milestones per day, 300 replacing 150", () => {
    const dials = (n: number) => Array.from({ length: n }, (_, i) => call(String(i), "c-z", "2026-12-02T16:00:00.000Z"));
    expect([149, 150, 299, 300].map((n) => computeBoard(base({ calls: dials(n) })).board.reps[0].points)).toEqual([0, 50, 50, 100]);
  });
  it("flags a deal lost after one dial", () => {
    const r = rep(base({ opps: [opp({ id: "a", status: "lost", lostReasonId: "x", statusChangedAt: "2026-12-02T17:00:00.000Z" })], calls: [call("1", "c-a", "2026-12-02T16:00:00.000Z")] }));
    expect(r.flags).toEqual([{ deal: "a", dials: 1 }]);
    expect(r.points).toBe(0);
  });
  it("pays a revived lead close to the rep who brought it back", () => {
    const lead = opp({ id: "a", createdAt: "2026-11-20T15:00:00.000Z" });
    const closed = [note("a", "2026-12-04", 0, "James")];
    const first = call("1", "c-a", "2026-11-21T16:00:00.000Z");
    const back = call("2", "c-a", "2026-12-04T16:00:00.000Z", 0, "u2");
    expect(rep(base({ opps: [lead], lowNotes: closed, calls: [first, back] }), "u2").points).toBe(300);
    // Never dialed before, or under 7 days quiet: nothing.
    expect(rep(base({ opps: [lead], lowNotes: closed, calls: [back] }), "u2").points).toBe(100);
    expect(rep(base({ opps: [lead], lowNotes: closed, calls: [call("1", "c-a", "2026-11-29T16:00:00.000Z"), back] }), "u2").points).toBe(100);
  });
  it("judges compliance after the deadline", () => {
    const i = base({
      opps: [opp({ id: "a" })], calls: [call("1", "c-a", "2026-12-02T16:00:00.000Z", 90)],
      eods: [{ name: "Ewan", date: "2026-12-02", createdTime: "2026-12-03T02:00:00Z" }],
    });
    expect(complianceCases(i)[0].missing).toEqual(["1 connected lead(s) with no disposition"]);
    expect(onTime("2026-12-03T07:59:00Z", "2026-12-02")).toBe(true);
    expect(onTime("2026-12-03T08:01:00Z", "2026-12-02")).toBe(false);
  });
  describe("deductions", () => {
    it("takes the full 100 while the form is still missing", () => {
      const i = base({ settings: DEFAULT_SETTINGS, calls: [call("1", "c-z", "2026-12-02T16:00:00.000Z")] });
      expect(rep(i).deductions.map((d) => d.points)).toEqual([100]);
    });
    const strict = (patch: Partial<Inputs>) => base({ settings: DEFAULT_SETTINGS, ...patch });
    const eod = (closes = 0, createdTime = "2026-12-03T02:00:00Z") => ({ name: "Ewan", date: "2026-12-02", createdTime, affiliate: { closes, cash: 0, booked: 0, showed: 0 } });
    const won = opp({ id: "a", status: "won", stageId: STAGES.lowClosed, statusChangedAt: "2026-12-02T18:00:00.000Z" });
    const lost = (i: Inputs) => (rep(i)?.deductions ?? []).map((d) => d.what.split(":")[0]);
    it("takes nothing when forms are in by 3 AM and GHL is updated", () => {
      expect(lost(strict({ opps: [won], eods: [eod(1)], lowNotes: [note("a")] }))).toEqual([]);
    });
    it("deducts a late EOD and a late note", () => {
      const late = "2026-12-03T09:00:00Z";
      const i = strict({ opps: [won], eods: [eod(1, late)], lowNotes: [note("a", "2026-12-02", 0, "Ewan", late)] });
      expect(lost(i)).toEqual(["EOD filed late (25 back)", "Post-call note filed late (25 back)"]);
      expect(rep(i).deductions.map((d) => d.points)).toEqual([75, 75]);
    });
    it("deducts each missing note once", () => {
      expect(lost(strict({ opps: [won], eods: [eod(2)] }))).toEqual(["Missing post-call note", "Missing post-call note"]);
    });
    it("deducts a closed lead GHL doesn't show as won, only after the deadline", () => {
      const open = opp({ id: "a", stageId: STAGES.lowClosed });
      const i = strict({ opps: [open], eods: [eod(1)], lowNotes: [note("a")] });
      expect(lost(i)).toEqual(["Closed but not marked won in GoHighLevel"]);
      expect(lost({ ...i, now: new Date("2026-12-03T07:00:00Z") })).toEqual([]);
    });
    it("owes nothing on a day off", () => {
      expect(computeBoard(strict({})).board.reps).toHaveLength(0);
    });
  });
  it("runs reward quarters from December 1 and adds the months up", () => {
    expect(quarterFor("2026-12-02")).toEqual({ number: 1, start: "2026-12-01", end: "2027-02-28" });
    expect(quarterFor("2027-02-28").number).toBe(1);
    expect(quarterFor("2027-03-01")).toEqual({ number: 2, start: "2027-03-01", end: "2027-05-31" });
    const month = (points: number) => ({ u1: { name: "Ewan", points, cash: 0, closes: 0 } });
    expect(quarterStandings({ "2026-12-01": month(100), "2027-01-01": month(50), "2027-03-01": month(999) }, quarterFor("2027-01-10"))[0].points).toBe(150);
  });
  describe("weekly bonuses", () => {
    const on = { ...quiet, weeklyBonusStart: "2026-12-06" };
    const notes = [note("a", "2026-12-07", 200), note("b", "2026-12-08", 200), note("c", "2026-12-09", 900, "James")];
    const at = (now: string, settings = on) => computeBoard(base({ now: new Date(now), settings, lowNotes: notes })).board;
    const bonus = (now: string, id: string, settings = on) => at(now, settings).reps.find((r) => r.id === id)?.breakdown["Weekly bonus"] ?? 0;
    it("runs weeks Sunday to Saturday", () => {
      expect(sundayOf("2026-12-12")).toBe("2026-12-06");
      expect(at("2026-12-14T18:00:00Z").weeks.map((w) => [w.start, w.end])).toEqual([["2026-12-01", "2026-12-05"], ["2026-12-06", "2026-12-12"], ["2026-12-13", "2026-12-19"]]);
    });
    it("pays top points and top cash only after Saturday closes", () => {
      expect(bonus("2026-12-12T18:00:00Z", "u1")).toBe(0);
      expect(bonus("2026-12-13T09:00:00Z", "u1")).toBe(5000); // most points: two closes
      expect(bonus("2026-12-13T09:00:00Z", "u2")).toBe(5000); // most cash
    });
    it("pays nothing until a start date is set", () => {
      expect(bonus("2026-12-13T09:00:00Z", "u1", quiet)).toBe(0);
    });
  });
  it("posts daily, the week on Sundays and the month on the 1st", () => {
    expect(postsFor("2026-12-02")).toEqual(["daily"]);
    expect(postsFor("2026-12-06")).toEqual(["daily", "weekly"]);
    expect(postsFor("2027-01-01")).toEqual(["daily", "monthly"]);
    expect(postsFor("2026-11-01")).toEqual(["daily", "weekly", "monthly"]);
  });
  it("resets on the 1st unless a custom cycle covers the day", () => {
    expect(cycleFor("2027-01-01", DEFAULT_SETTINGS)).toEqual({ start: "2027-01-01", end: "2027-01-31" });
  });
});
