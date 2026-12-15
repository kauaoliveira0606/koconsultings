/** One scoring job: pull GHL + Airtable, judge finished days, score, save. */
import { airtableListFresh } from "@/lib/airtable/client";
import { parseDateOnly, parseNumericText } from "@/lib/airtable/parse";
import { contactNoteDates, lobbyCalls, lobbyOpps, lobbyStages, lobbyUsers } from "./ghl";
import { LOBBY_CONFIG, type LobbyOffer } from "./offers";
import { CALL_LOOKBACK_DAYS, quarterFor, quarterStandings, type MonthTotals } from "./rules";
import { addDays, complianceCases, computeBoard, cycleFor, et, judge, weekLeaders, type Inputs } from "./score";
import { defaultSettings, getMonths, getSettings, getVerdicts, saveMonths, saveSnapshot, saveVerdicts } from "./store";

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => parseNumericText(v) ?? 0;
/** A field by name, or the first filled-in one of a list. */
const pick = (fields: Record<string, unknown>, name: string | string[]) => {
  for (const n of Array.isArray(name) ? name : [name]) if (fields[n] !== undefined && fields[n] !== "") return fields[n];
  return undefined;
};

async function forms(offer: LobbyOffer) {
  const { baseId, tables, fields: F } = LOBBY_CONFIG[offer];
  const read = (id: string) => airtableListFresh<Record<string, unknown>>(baseId, id);
  const [aff, closer, ht, low, follow] = await Promise.all([
    read(tables.affiliateEod), read(tables.closerEod), read(tables.htNote), read(tables.lowNote), read(tables.followUp),
  ]);
  return {
    eods: [
      ...aff.map((r) => ({
        name: text(pick(r.fields, F.affiliateEod.name)),
        date: parseDateOnly(r.fields.Date) ?? "",
        createdTime: r.createdTime,
        affiliate: {
          closes: num(pick(r.fields, F.affiliateEod.closes)),
          cash: num(pick(r.fields, F.affiliateEod.cash)),
          booked: num(pick(r.fields, F.affiliateEod.booked)),
          showed: num(pick(r.fields, F.affiliateEod.showed)),
        },
      })),
      ...closer.map((r) => ({ name: text(r.fields["Closer Name"]), date: parseDateOnly(r.fields.Date) ?? "", createdTime: r.createdTime })),
    ],
    htNotes: ht.map((r) => ({
      leadName: text(r.fields["Full Name (Lead)"]),
      leadEmail: text(r.fields["Email (Lead)"]),
      outcome: text(r.fields["Call Outcome"]),
      setter: text(pick(r.fields, F.htNote.setter)),
      closer: text(pick(r.fields, F.htNote.closer)),
      cash: num(r.fields["Cash Collected"]),
      date: parseDateOnly(r.fields.Date) ?? "",
      createdTime: r.createdTime,
    })),
    lowNotes: low.map((r) => ({
      rep: text(pick(r.fields, F.lowNote.rep)),
      leadName: text(pick(r.fields, F.lowNote.leadName)),
      leadEmail: text(pick(r.fields, F.lowNote.leadEmail)),
      cash: num(pick(r.fields, F.lowNote.cash)),
      date: parseDateOnly(r.fields.Date) ?? "",
      createdTime: r.createdTime,
    })),
    followUps: follow.map((r) => ({
      setter: text(pick(r.fields, F.followUp.rep)),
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
export async function runLobby(offer: LobbyOffer, opts: { dry?: boolean; recheck?: boolean; reportDay?: string; now?: Date; weekStart?: string } = {}) {
  const now = opts.now ?? new Date();
  const [settings, saved] = opts.dry
    ? await Promise.all([getSettings(offer).catch(() => defaultSettings(offer)), getVerdicts(offer).catch(() => ({}))])
    : await Promise.all([getSettings(offer), getVerdicts(offer)]);
  const cycle = cycleFor(opts.reportDay ?? et(now).day, settings);
  const { stages, pipelines } = await lobbyStages(offer);
  const [users, opps, calls, form] = await Promise.all([
    lobbyUsers(offer),
    lobbyOpps(offer, pipelines),
    // From before the cycle too, so dial counts on older deals are right.
    lobbyCalls(offer, new Date(`${addDays(cycle.start, -CALL_LOOKBACK_DAYS)}T00:00:00Z`), now),
    forms(offer),
  ]);

  const verdicts = { ...saved } as Inputs["verdicts"];
  if (opts.recheck) for (const key of Object.keys(verdicts)) if (key.split("|")[1] >= cycle.start) delete verdicts[key];
  const input: Inputs = { now, cycle, settings, users, opps, calls, verdicts, stages, ...form };

  const notes = new Map<string, string[]>();
  const cases = complianceCases(input);
  for (const c of cases) {
    let unnoted = 0;
    // No point reading notes for a day that already fails.
    if (!c.missing.length) {
      for (const id of c.contacts) {
        if (!notes.has(id)) notes.set(id, await contactNoteDates(offer, id));
        if (!notes.get(id)!.some((at) => et(at).day >= c.day)) unnoted++;
      }
    }
    verdicts[c.key] = judge(c, unnoted);
  }

  const result = computeBoard(input);
  result.board.brand = LOBBY_CONFIG[offer].brand;
  // The quarter race adds this cycle's totals to the months already stored.
  const months = opts.dry ? await getMonths(offer).catch((): Record<string, MonthTotals> => ({})) : await getMonths(offer);
  months[cycle.start] = Object.fromEntries(
    result.board.reps.map((r) => [r.id, { name: r.name, points: r.points, cash: r.cash, closes: r.lowCloses + r.highCloses }])
  );
  if (!opts.dry) await saveMonths(offer, months);
  const quarter = quarterFor(opts.reportDay ?? et(now).day, LOBBY_CONFIG[offer].firstQuarter);
  result.board.quarter = { ...quarter, standings: quarterStandings(months, quarter) };
  if (!opts.dry) {
    if (cases.length || opts.recheck) await saveVerdicts(offer, verdicts);
    // A past cycle (the final report on the 1st) must not overwrite today's board.
    if (!opts.reportDay || cycle.start === cycleFor(et(now).day, settings).start) await saveSnapshot(offer, result.board, result.log);
  }
  // The Sunday post needs the whole Sunday-to-Saturday week, even when it crosses a month.
  const week = opts.weekStart ? { start: opts.weekStart, end: addDays(opts.weekStart, 6), ...weekLeaders(input, opts.weekStart) } : null;
  return { ...result, week, calls: calls.length, opps: opps.length, stages, pipelines };
}
