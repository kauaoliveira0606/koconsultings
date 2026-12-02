/** One scoring job: pull GHL + Airtable, judge finished days, score, save. */
import { airtableListFresh } from "@/lib/airtable/client";
import { AARON_BASE_ID } from "@/lib/airtable/tables-aaron";
import { parseDateOnly, parseNumericText } from "@/lib/airtable/parse";
import { contactNoteDates, lobbyCalls, lobbyOpps, lobbyUsers } from "./ghl";
import { CALL_LOOKBACK_DAYS, quarterFor, quarterStandings, type MonthTotals } from "./rules";
import { addDays, complianceCases, computeBoard, cycleFor, et, judge, weekLeaders, type Inputs } from "./score";
import { getMonths, getSettings, getVerdicts, saveMonths, saveSnapshot, saveVerdicts } from "./store";

const TABLES = { affiliateEod: "tblMsNIo5ZbNECcSv", closerEod: "tbl0xIvtCZIjemZRZ", htNote: "tbltiRXQvojxiTJaM", lowNote: "tblFZy89IvQ6Dcsl0", followUp: "tblIv06rB4qG0msnZ" };
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => parseNumericText(v) ?? 0;

async function forms() {
  const read = (id: string) => airtableListFresh<Record<string, unknown>>(AARON_BASE_ID, id);
  const [aff, closer, ht, low, follow] = await Promise.all([
    read(TABLES.affiliateEod), read(TABLES.closerEod), read(TABLES.htNote), read(TABLES.lowNote), read(TABLES.followUp),
  ]);
  return {
    eods: [
      ...aff.map((r) => ({
        name: text(r.fields["Your Name"]),
        date: parseDateOnly(r.fields.Date) ?? "",
        createdTime: r.createdTime,
        affiliate: {
          closes: num(r.fields["Software closes"]),
          cash: num(r.fields["Cash collected Affiliate"]),
          booked: num(r.fields["New high ticket calls booked"]),
          showed: num(r.fields["Calls showed"]),
        },
      })),
      ...closer.map((r) => ({ name: text(r.fields["Closer Name"]), date: parseDateOnly(r.fields.Date) ?? "", createdTime: r.createdTime })),
    ],
    htNotes: ht.map((r) => ({
      leadName: text(r.fields["Full Name (Lead)"]),
      leadEmail: text(r.fields["Email (Lead)"]),
      outcome: text(r.fields["Call Outcome"]),
      setter: text(r.fields["Setters Full Name"]) || text(r.fields["Setters Name"]),
      cash: num(r.fields["Cash Collected"]),
      date: parseDateOnly(r.fields.Date) ?? "",
      createdTime: r.createdTime,
    })),
    lowNotes: low.map((r) => ({
      rep: text(r.fields["Your Name"]),
      leadName: text(r.fields["Lead Name"]),
      leadEmail: text(r.fields["Lead Email"]),
      cash: num(r.fields["CPA?"]),
      date: parseDateOnly(r.fields.Date) ?? "",
      createdTime: r.createdTime,
    })),
    followUps: follow.map((r) => ({
      setter: text(r.fields["Setter Name"]),
      leadName: `${text(r.fields["Lead First Name"])} ${text(r.fields["Lead Last Name"])}`.trim(),
      cash: num(r.fields["Cash Collected"]),
      date: parseDateOnly(r.fields["Payment Collected Date"]) ?? "",
    })),
  };
}

/**
 * `reportDay` picks the cycle (default today). `dry` writes nothing.
 * `recheck` throws away this cycle's daily compliance verdicts and judges them again.
 */
export async function runLobby(opts: { dry?: boolean; recheck?: boolean; reportDay?: string; now?: Date; weekStart?: string } = {}) {
  const now = opts.now ?? new Date();
  const [settings, saved] = opts.dry
    ? await Promise.all([getSettings().catch(async () => (await import("./rules")).DEFAULT_SETTINGS), getVerdicts().catch(() => ({}))])
    : await Promise.all([getSettings(), getVerdicts()]);
  const cycle = cycleFor(opts.reportDay ?? et(now).day, settings);
  const [users, opps, calls, form] = await Promise.all([
    lobbyUsers(),
    lobbyOpps(),
    // From before the cycle too, so dial counts on older deals are right.
    lobbyCalls(new Date(`${addDays(cycle.start, -CALL_LOOKBACK_DAYS)}T00:00:00Z`), now),
    forms(),
  ]);

  const verdicts = { ...saved } as Inputs["verdicts"];
  if (opts.recheck) for (const key of Object.keys(verdicts)) if (key.split("|")[1] >= cycle.start) delete verdicts[key];
  const input: Inputs = { now, cycle, settings, users, opps, calls, verdicts, ...form };

  const notes = new Map<string, string[]>();
  const cases = complianceCases(input);
  for (const c of cases) {
    let unnoted = 0;
    // No point reading notes for a day that already fails.
    if (!c.missing.length) {
      for (const id of c.contacts) {
        if (!notes.has(id)) notes.set(id, await contactNoteDates(id));
        if (!notes.get(id)!.some((at) => et(at).day >= c.day)) unnoted++;
      }
    }
    verdicts[c.key] = judge(c, unnoted);
  }

  const result = computeBoard(input);
  // The quarter race adds this cycle's totals to the months already stored.
  const months = opts.dry ? await getMonths().catch((): Record<string, MonthTotals> => ({})) : await getMonths();
  months[cycle.start] = Object.fromEntries(
    result.board.reps.map((r) => [r.id, { name: r.name, points: r.points, cash: r.cash, closes: r.lowCloses + r.highCloses }])
  );
  if (!opts.dry) await saveMonths(months);
  const quarter = quarterFor(opts.reportDay ?? et(now).day);
  result.board.quarter = { ...quarter, standings: quarterStandings(months, quarter) };
  if (!opts.dry) {
    if (cases.length || opts.recheck) await saveVerdicts(verdicts);
    // A past cycle (the final report on the 1st) must not overwrite today's board.
    if (!opts.reportDay || cycle.start === cycleFor(et(now).day, settings).start) await saveSnapshot(result.board, result.log);
  }
  // The Sunday post needs the whole Sunday-to-Saturday week, even when it crosses a month.
  const week = opts.weekStart ? { start: opts.weekStart, end: addDays(opts.weekStart, 6), ...weekLeaders(input, opts.weekStart) } : null;
  return { ...result, week, calls: calls.length, opps: opps.length };
}
