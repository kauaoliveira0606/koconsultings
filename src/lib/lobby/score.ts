/** The Ranked Lobby scoring engine. Pure: everything it needs is passed in. */
import {
  CALL_LOOKBACK_DAYS,
  CLAIM_DAYS,
  COLD_DAYS,
  CONNECTED_SECONDS,
  DEADLINE_HOUR,
  LATE_REFUND,
  MIN_DIALS_BEFORE_LOST,
  SPEED_MINUTES,
  SPIFF_METRICS,
  tierIndex,
  type Board,
  type ColdDeal,
  type RepRow,
  type Settings,
  type Verdict,
} from "./rules";

export const STAGES = {
  newOptIn: "26e43061-e256-47b3-ab69-0c9bcbc8f641",
  noPickup: "44f8b9d2-fbc1-43e5-b3fb-409be567c034",
  followUp: "a348e4ed-5018-40e8-a980-dc2803057509",
  lowClosed: "67b2c83a-1e35-4729-94ff-fb9f98b2045b",
  applied: "84dcd284-2300-44c8-81ad-3eed3c03ca85",
  bookedSelf: "95c90ce7-f198-44b6-a5b2-dfae70b84a5e",
  bookedOutbound: "133d3a19-71e7-4a04-bffd-73f9dd952342",
  noShow: "ec267191-44b5-411a-9898-803f529b6e2f",
  highClosed: "fa0fbb08-7f2b-46e5-8f12-47de7a5dfa8a",
} as const;

const STAGE_NAMES: Record<string, string> = {
  [STAGES.newOptIn]: "New Opt In",
  [STAGES.noPickup]: "No Pickup",
  [STAGES.followUp]: "Base44 Follow Up",
  [STAGES.lowClosed]: "Base44 Closed",
  [STAGES.applied]: "Applied",
  [STAGES.bookedSelf]: "Booked: Self",
  [STAGES.bookedOutbound]: "Booked: Game Plan",
  [STAGES.noShow]: "Canceled / No Show",
  [STAGES.highClosed]: "Closed High Ticket",
};
const BOOKED = new Set<string>([STAGES.bookedSelf, STAGES.bookedOutbound]);
const COLD_OPEN = new Set<string>([STAGES.noPickup, STAGES.followUp, STAGES.noShow]);

export type Opp = {
  id: string;
  name: string;
  contactId: string;
  email: string;
  stageId: string;
  status: string;
  assignedTo: string | null;
  value: number;
  lostReasonId: string | null;
  createdAt: string;
  statusChangedAt: string;
  /** Every stage the deal has entered, with when it last did. */
  stages: { id: string; at: string }[];
};
export type Call = { id: string; contactId: string; userId: string | null; at: string; outbound: boolean; seconds: number };
export type FormRow = {
  name: string;
  date: string;
  createdTime: string;
  /** Numbers typed on the Affiliate EOD; absent on closer EODs. */
  affiliate?: { closes: number; cash: number; booked: number; showed: number };
};
export type HtNote = { leadName: string; leadEmail: string; outcome: string; setter: string; cash: number; date: string; createdTime: string };
/** One Affiliate PCN: one low ticket close. */
export type LowNote = { rep: string; leadName: string; leadEmail: string; cash: number; date: string; createdTime: string };
export type FollowUp = { setter: string; leadName: string; cash: number; date: string };
export type Claim = { opportunityId: string; repId: string; at: string; ownerId: string };
export type User = { id: string; name: string };

export type Inputs = {
  now: Date;
  cycle: { start: string; end: string };
  settings: Settings;
  users: User[];
  opps: Opp[];
  calls: Call[];
  eods: FormRow[];
  htNotes: HtNote[];
  lowNotes: LowNote[];
  followUps: FollowUp[];
  claims: Claim[];
  /** Locked daily compliance verdicts, keyed `repId|YYYY-MM-DD`. */
  verdicts: Record<string, Verdict>;
};

export type LogLine = { day: string; rep: string; points: number; what: string };

const etParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});
export function et(at: string | Date): { day: string; hour: number } {
  const p = Object.fromEntries(etParts.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function cycleFor(day: string, settings: Settings): { start: string; end: string } {
  const { cycleStart: s, cycleEnd: e } = settings;
  if (s && e && day >= s && day <= e) return { start: s, end: e };
  const [y, m] = day.split("-").map(Number);
  return { start: `${day.slice(0, 7)}-01`, end: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}
export function onTime(createdTime: string, day: string): boolean {
  const filed = et(createdTime);
  return filed.day <= day || (filed.day === addDays(day, 1) && filed.hour < DEADLINE_HOUR);
}
/** A day can be judged once its deadline has passed. */
export function judgeable(day: string, now: Date): boolean {
  const n = et(now);
  return n.day > addDays(day, 1) || (n.day === addDays(day, 1) && n.hour >= DEADLINE_HOUR);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Airtable form name -> GHL user id: alias first, then full name, then a unique first name. */
export function repResolver(users: User[], aliases: Record<string, string>) {
  const alias = new Map(Object.entries(aliases).map(([a, b]) => [norm(a), norm(b)]));
  return (name: string): string | null => {
    if (!name.trim()) return null;
    const wanted = alias.get(norm(name)) ?? norm(name);
    const full = users.find((u) => norm(u.name) === wanted);
    if (full) return full.id;
    const first = users.filter((u) => norm(u.name).split(" ")[0] === wanted);
    return first.length === 1 ? first[0].id : null;
  };
}

function indexCalls(calls: Call[]) {
  const sorted = [...calls].sort((a, b) => a.at.localeCompare(b.at));
  const byContact = new Map<string, Call[]>();
  for (const c of sorted) {
    const list = byContact.get(c.contactId);
    if (list) list.push(c);
    else byContact.set(c.contactId, [c]);
  }
  return { sorted, byContact };
}
const outboundTo = (byContact: Map<string, Call[]>, contactId: string) =>
  (byContact.get(contactId) ?? []).filter((c) => c.outbound);
/** Who a deal belongs to: its GHL owner, else the last rep who dialed it. */
function dealOwner(o: Opp, byContact: Map<string, Call[]>): string | null {
  return o.assignedTo ?? outboundTo(byContact, o.contactId).filter((c) => c.userId).at(-1)?.userId ?? null;
}
const isLost = (o: Opp) => o.status === "lost" || o.status === "abandoned";
const isClosedStage = (id: string) => id === STAGES.lowClosed || id === STAGES.highClosed;

/** The dial that brought a lead back: the first one after 7+ days of silence following an earlier dial. The latest such revival before the close wins. */
function revivalDial(dials: Call[], closedAt: string): Call | null {
  const before = dials.filter((c) => c.at <= closedAt);
  for (let i = before.length - 1; i > 0; i--) {
    if (Date.parse(before[i].at) - Date.parse(before[i - 1].at) >= COLD_DAYS * 86400000) return before[i];
  }
  return null;
}

export type ComplianceCase = {
  key: string;
  repId: string;
  day: string;
  eodOnTime: boolean;
  /** Problems already known without reading notes. */
  missing: string[];
  /** Leads the rep connected with that day; each needs a note from that day on. */
  contacts: string[];
};

/** Every rep + day that is past its deadline and not judged yet. */
export function complianceCases(input: Inputs): ComplianceCase[] {
  const { cycle, now, calls, eods, opps, lowNotes, settings, users, verdicts } = input;
  const resolve = repResolver(users, settings.aliases);
  const today = et(now).day;
  const out: ComplianceCase[] = [];
  for (let day = cycle.start; day <= cycle.end && day < today; day = addDays(day, 1)) {
    if (!judgeable(day, now)) continue;
    for (const u of users) {
      const key = `${u.id}|${day}`;
      if (verdicts[key]) continue;
      const mine = calls.filter((c) => c.userId === u.id && et(c.at).day === day);
      const filed = eods.filter((e) => e.date === day && resolve(e.name) === u.id);
      if (!mine.length && !filed.length) continue;
      const missing: string[] = [];
      const eodOnTime = filed.some((e) => onTime(e.createdTime, day));
      if (!eodOnTime) missing.push(filed.length ? "EOD filed late" : "no EOD");
      const connected = [...new Set(mine.filter((c) => c.seconds >= CONNECTED_SECONDS).map((c) => c.contactId))];
      const theirDeals = opps.filter((o) => connected.includes(o.contactId));
      const undisposed = theirDeals.filter((o) => o.status === "open" && o.stageId === STAGES.newOptIn).length;
      if (undisposed) missing.push(`${undisposed} connected lead(s) with no disposition`);
      const unowned = theirDeals.filter((o) => !o.assignedTo).length;
      if (unowned) missing.push(`${unowned} connected deal(s) with no owner`);
      const wrong = opps.filter(
        (o) => o.assignedTo === u.id && isClosedStage(o.stageId) && o.status !== "won" && et(o.createdAt).day <= day
      ).length;
      if (wrong) missing.push(`${wrong} deal(s) in a Closed stage not marked won`);
      const noPcn = opps.filter(
        (o) =>
          o.assignedTo === u.id &&
          o.status === "won" &&
          o.stageId === STAGES.lowClosed &&
          et(o.statusChangedAt).day === day &&
          !lowNotes.some((n) => norm(n.leadEmail) === norm(o.email) && onTime(n.createdTime, day))
      ).length;
      if (noPcn) missing.push(`${noPcn} close(s) with no post-call note on time`);
      out.push({ key, repId: u.id, day, eodOnTime, missing, contacts: settings.requireNotes ? connected : [] });
    }
  }
  return out;
}

export function judge(c: ComplianceCase, unnoted: number): Verdict {
  const missing = unnoted ? [...c.missing, `${unnoted} connected lead(s) with no CRM note`] : c.missing;
  return { ok: missing.length === 0, eodOnTime: c.eodOnTime, missing };
}

type Win = {
  repId: string | null;
  typedName: string;
  day: string;
  at: string;
  lead: string;
  email: string;
  cash: number;
  kind: "low" | "high" | "cash";
};

/** The latest Affiliate EOD per rep and day, keyed `repId|YYYY-MM-DD`. */
function affiliateDays(eods: FormRow[], resolve: (name: string) => string | null) {
  const out = new Map<string, NonNullable<FormRow["affiliate"]>>();
  for (const e of [...eods].sort((a, b) => a.createdTime.localeCompare(b.createdTime))) {
    const id = resolve(e.name);
    if (id && e.affiliate) out.set(`${id}|${e.date}`, e.affiliate);
  }
  return out;
}

/**
 * Closes and cash come from Airtable: one Affiliate PCN per low ticket close, the closer's
 * Post Call Note for high ticket, Follow Up Payments for later cash. A day with no Affiliate
 * PCN from a rep falls back to the closes and cash typed on their Affiliate EOD.
 */
function airtableWins(input: Inputs, resolve: (name: string) => string | null): Win[] {
  const { cycle, lowNotes, htNotes, followUps, eods } = input;
  const inCycle = (day: string) => day >= cycle.start && day <= cycle.end;
  const wins: Win[] = [];
  const seen = new Set<string>();
  const noted = new Set<string>();
  const byTime = <T extends { date: string; createdTime: string }>(rows: T[]) =>
    rows.filter((r) => inCycle(r.date)).sort((a, b) => a.date.localeCompare(b.date) || a.createdTime.localeCompare(b.createdTime));
  for (const n of byTime(lowNotes)) {
    const repId = resolve(n.rep);
    if (repId) noted.add(`${repId}|${n.date}`);
    const email = norm(n.leadEmail);
    if (email && seen.has(`low|${email}`)) continue; // The same note filed twice.
    seen.add(`low|${email}`);
    wins.push({ repId, typedName: n.rep, day: n.date, at: n.createdTime, lead: n.leadName || n.leadEmail, email, cash: n.cash, kind: "low" });
  }
  for (const [key, typed] of affiliateDays(eods, resolve)) {
    const [repId, day] = key.split("|");
    if (!inCycle(day) || noted.has(key) || (!typed.closes && !typed.cash)) continue;
    const base = { repId, typedName: "", day, at: `${day}T23:59:00.000Z`, email: "" };
    for (let i = 0; i < typed.closes; i++) wins.push({ ...base, lead: "from EOD", cash: 0, kind: "low" });
    if (typed.cash) wins.push({ ...base, lead: "EOD cash", cash: typed.cash, kind: "cash" });
  }
  for (const n of byTime(htNotes)) {
    if (!/closed|deposit|payment plan/i.test(n.outcome)) continue;
    const email = norm(n.leadEmail);
    const first = !email || !seen.has(`high|${email}`);
    seen.add(`high|${email}`);
    wins.push({ repId: resolve(n.setter), typedName: n.setter, day: n.date, at: n.createdTime, lead: n.leadName || n.leadEmail, email, cash: n.cash, kind: first ? "high" : "cash" });
  }
  for (const f of followUps) {
    if (!inCycle(f.date) || !f.cash) continue;
    wins.push({ repId: resolve(f.setter), typedName: f.setter, day: f.date, at: `${f.date}T23:59:00.000Z`, lead: f.leadName, email: "", cash: f.cash, kind: "cash" });
  }
  return wins.sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));
}

export function computeBoard(input: Inputs): { board: Board; log: LogLine[] } {
  const { cycle, now, settings, users, opps, calls, eods, htNotes, claims, verdicts } = input;
  const p = settings.points;
  const today = et(now).day;
  const inCycle = (day: string) => day >= cycle.start && day <= cycle.end;
  const resolve = repResolver(users, settings.aliases);
  const { sorted, byContact } = indexCalls(calls);
  const userName = new Map(users.map((u) => [u.id, settings.names[u.name] ?? u.name]));
  const reps = new Map<string, RepRow>();
  const log: LogLine[] = [];
  const dialsBeforeNoon: { rep: string; day: string }[] = [];
  const events: { rep: string; day: string; metric: string; n: number }[] = [];

  const rep = (id: string): RepRow => {
    let r = reps.get(id);
    if (!r) {
      r = {
        id, name: userName.get(id) ?? "Unknown rep", rank: 0, points: 0, tier: 0, dials: 0, connections: 0, speedWins: 0,
        booked: 0, showed: 0, lowCloses: 0, highCloses: 0, cash: 0, reopens: 0, compliantDays: 0, streak: 0,
        flags: [], deductions: [], lastVerdict: null, breakdown: {}, daily: {}, dailyDials: {},
      };
      reps.set(id, r);
    }
    return r;
  };
  type Counter = "connections" | "speedWins" | "booked" | "showed" | "lowCloses" | "highCloses" | "reopens" | "compliantDays";
  const award = (repId: string, day: string, kind: string, points: number, what: string, counter?: Counter) => {
    const r = rep(repId);
    r.points += points;
    r.breakdown[kind] = (r.breakdown[kind] ?? 0) + points;
    r.daily[day] = (r.daily[day] ?? 0) + points;
    if (counter) {
      r[counter] += 1;
      events.push({ rep: repId, day, metric: counter, n: 1 });
    }
    log.push({ day, rep: r.name, points, what });
  };

  // Dials (counted, paid by milestone below) and connected conversations (one per lead per day).
  const connectedSeen = new Set<string>();
  for (const c of sorted) {
    if (!c.userId) continue;
    const { day, hour } = et(c.at);
    if (!inCycle(day)) continue;
    if (c.outbound) {
      const r = rep(c.userId);
      r.dials += 1;
      r.dailyDials[day] = (r.dailyDials[day] ?? 0) + 1;
      events.push({ rep: c.userId, day, metric: "dials", n: 1 });
      if (hour < 12) dialsBeforeNoon.push({ rep: c.userId, day });
    }
    const key = `${c.userId}|${c.contactId}|${day}`;
    if (c.seconds >= CONNECTED_SECONDS && !connectedSeen.has(key)) {
      connectedSeen.add(key);
      award(c.userId, day, "Connections", p.connected, "Connected conversation", "connections");
    }
  }

  // Dial milestones, per day.
  for (const r of [...reps.values()]) {
    for (const [day, n] of Object.entries(r.dailyDials)) {
      if (n >= 300) award(r.id, day, "Dial milestones", p.dials300, "300 dials in a day");
      else if (n >= 150) award(r.id, day, "Dial milestones", p.dials150, "150 dials in a day");
    }
  }

  // Speed to lead: the very first dial to a new lead, within 5 minutes of it hitting the CRM.
  const optIns = new Map<string, Opp>();
  for (const o of opps) {
    const seen = optIns.get(o.contactId);
    if (!seen || o.createdAt < seen.createdAt) optIns.set(o.contactId, o);
  }
  for (const o of optIns.values()) {
    if (!inCycle(et(o.createdAt).day)) continue;
    const first = outboundTo(byContact, o.contactId)[0];
    if (!first?.userId) continue;
    const minutes = (Date.parse(first.at) - Date.parse(o.createdAt)) / 60000;
    if (minutes >= -1 && minutes <= SPEED_MINUTES) {
      award(first.userId, et(first.at).day, "Speed to lead", p.speedToLead, `First dial in ${Math.max(0, minutes).toFixed(1)} min: ${o.name}`, "speedWins");
    }
  }

  // Booked calls: the Affiliate EOD's number for that day; GHL's Booked stages cover days with no EOD yet.
  const typedDays = affiliateDays(eods, resolve);
  const bookedBy = new Map<string, string>();
  for (const o of opps) {
    const hit = o.stages.filter((s) => BOOKED.has(s.id)).sort((a, b) => a.at.localeCompare(b.at))[0];
    if (!hit || !o.assignedTo) continue;
    if (o.email) bookedBy.set(norm(o.email), o.assignedTo);
    const day = et(hit.at).day;
    if (inCycle(day) && !typedDays.has(`${o.assignedTo}|${day}`)) award(o.assignedTo, day, "Booked calls", p.booked, `Booked: ${o.name}`, "booked");
  }
  for (const [key, typed] of typedDays) {
    const [id, day] = key.split("|");
    if (!inCycle(day)) continue;
    for (let i = 0; i < typed.booked; i++) award(id, day, "Booked calls", p.booked, "Booked call (Affiliate EOD)", "booked");
  }

  // Shows: proven by the closer's high ticket post-call note.
  const shown = new Set<string>();
  for (const n of htNotes) {
    if (!n.date || !inCycle(n.date) || !n.outcome || /no show|reschedule|cancel/i.test(n.outcome)) continue;
    const lead = norm(n.leadEmail);
    const who = resolve(n.setter) ?? bookedBy.get(lead) ?? null;
    if (!who || !lead || shown.has(lead)) continue;
    shown.add(lead);
    award(who, n.date, "Shows", p.showed, `Booked call showed: ${n.leadEmail}`, "showed");
  }

  // A day with no post-call note proving a show falls back to the EOD's "Calls showed".
  const provenDays = new Set(htNotes.filter((n) => shown.has(norm(n.leadEmail))).map((n) => `${resolve(n.setter) ?? bookedBy.get(norm(n.leadEmail))}|${n.date}`));
  for (const [key, typed] of typedDays) {
    const [id, day] = key.split("|");
    if (!inCycle(day) || provenDays.has(key)) continue;
    for (let i = 0; i < typed.showed; i++) award(id, day, "Shows", p.showed, "Booked call showed (Affiliate EOD)", "showed");
  }

  // Closes and cash, from Airtable.
  const unattributed: Board["unattributed"] = [];
  const wins = airtableWins(input, resolve);
  for (const w of wins) {
    if (!w.repId) {
      unattributed.push({ name: w.lead || "Unnamed lead", cash: w.cash, stage: w.typedName ? `rep typed as "${w.typedName}"` : "no rep on the form" });
      continue;
    }
    if (w.kind === "high") award(w.repId, w.day, "Closes", p.highTicketClose, `High ticket close: ${w.lead}`, "highCloses");
    if (w.kind === "low") award(w.repId, w.day, "Closes", p.lowTicketClose, `Low ticket close: ${w.lead}`, "lowCloses");
    // Cash points are on the rep's running total, so small deals add up.
    const r = rep(w.repId);
    const before = p.cashStep > 0 ? Math.floor(r.cash / p.cashStep) : 0;
    r.cash += w.cash;
    const steps = (p.cashStep > 0 ? Math.floor(r.cash / p.cashStep) : 0) - before;
    events.push({ rep: w.repId, day: w.day, metric: "cash", n: w.cash });
    if (steps > 0) award(w.repId, w.day, "Cash", steps * p.cashPoints, `Cash bonus ($${Math.round(r.cash).toLocaleString("en-US")} collected)`);
  }

  // Revived lead close: pays whoever made the dial that brought the lead back.
  const since = addDays(cycle.start, -CALL_LOOKBACK_DAYS);
  const contactsFor = (email: string) => new Set(opps.filter((o) => norm(o.email) === email).map((o) => o.contactId));
  const dialsTo = (email: string) =>
    [...contactsFor(email)].flatMap((id) => outboundTo(byContact, id)).filter((c) => c.at >= since).sort((a, b) => a.at.localeCompare(b.at));
  for (const w of wins) {
    if (w.kind === "cash" || !w.email) continue;
    const dial = revivalDial(dialsTo(w.email), w.at);
    if (dial?.userId) award(dial.userId, w.day, "Revived lead closes", p.revivedClose, `Revived Lead Close: ${w.lead}`);
  }

  // Lost deals closed out with too few dials get flagged.
  for (const o of opps) {
    if (!isLost(o)) continue;
    const day = et(o.statusChangedAt).day;
    if (!inCycle(day)) continue;
    const owner = dealOwner(o, byContact);
    if (!owner) continue;
    const dials = outboundTo(byContact, o.contactId).filter((c) => c.at <= o.statusChangedAt).length;
    if (dials < MIN_DIALS_BEFORE_LOST) rep(owner).flags.push({ deal: o.name, dials });
  }

  // Reopen spiff: a claimed cold deal that the claimer dials and that then books or closes.
  const byId = new Map(opps.map((o) => [o.id, o]));
  const paid = new Set<string>();
  for (const c of [...claims].sort((a, b) => a.at.localeCompare(b.at))) {
    const o = byId.get(c.opportunityId);
    if (!o || paid.has(o.id) || c.repId === c.ownerId) continue;
    const deadline = new Date(Date.parse(c.at) + CLAIM_DAYS * 86400000).toISOString();
    const dial = outboundTo(byContact, o.contactId).find((x) => x.userId === c.repId && x.at >= c.at && x.at <= deadline);
    if (!dial) continue;
    const revivals = o.stages.filter((s) => BOOKED.has(s.id) && s.at >= c.at).map((s) => s.at);
    revivals.push(...wins.filter((w) => w.kind !== "cash" && w.email && w.email === norm(o.email) && w.at >= c.at).map((w) => w.at));
    const when = revivals.filter((at) => at <= deadline).sort()[0];
    if (!when || !inCycle(et(when).day)) continue;
    paid.add(o.id);
    award(c.repId, et(when).day, "Reopen spiff", p.reopen, `Revived: ${o.name}`, "reopens");
  }

  // Deductions, once a day's 3 AM deadline has passed.
  const deduct = (repId: string, day: string, points: number, what: string) => {
    if (!points) return;
    award(repId, day, "Deductions", -points, what);
    rep(repId).deductions.push({ day, points, what });
  };
  const eodDays = affiliateDays(eods, resolve);
  /** What a late filing still costs once its quarter is handed back. */
  const late = (points: number) => points - Math.round(points * LATE_REFUND);
  for (let day = cycle.start; day <= cycle.end && day < today; day = addDays(day, 1)) {
    if (!judgeable(day, now)) continue;
    for (const u of users) {
      const notes = input.lowNotes.filter((n) => n.date === day && resolve(n.rep) === u.id);
      const htFiled = htNotes.filter((n) => n.date === day && resolve(n.setter) === u.id);
      // A day off (no dials, no forms) owes nothing.
      const worked = notes.length > 0 || sorted.some((c) => c.outbound && c.userId === u.id && et(c.at).day === day);
      const filed = eods.filter((e) => e.date === day && resolve(e.name) === u.id);
      if (worked && !filed.length) deduct(u.id, day, p.missedEod, "No EOD by 3 AM ET");
      else if (worked && !filed.some((e) => onTime(e.createdTime, day))) {
        deduct(u.id, day, late(p.missedEod), `EOD filed late (${p.missedEod - late(p.missedEod)} back)`);
      }
      for (const n of [...notes, ...htFiled]) {
        if (!onTime(n.createdTime, day)) deduct(u.id, day, late(p.missedNote), `Post-call note filed late (${p.missedNote - late(p.missedNote)} back): ${n.leadName || n.leadEmail}`);
      }
      // Missing notes: whichever shows more, closes typed on the EOD or deals marked won in GHL.
      const unnoted = opps.filter(
        (o) => o.assignedTo === u.id && o.status === "won" && o.stageId === STAGES.lowClosed && et(o.statusChangedAt).day === day &&
          !input.lowNotes.some((n) => norm(n.leadEmail) === norm(o.email))
      );
      const short = Math.max(0, (eodDays.get(`${u.id}|${day}`)?.closes ?? 0) - notes.length);
      for (let i = 0; i < Math.max(short, unnoted.length); i++) {
        deduct(u.id, day, p.missedNote, `Missing post-call note${unnoted[i] ? `: ${unnoted[i].name}` : ""}`);
      }
    }
  }
  // Closed on a post-call note but the GHL deal was never marked won. Clears as soon as it is fixed.
  for (const w of wins) {
    if (!w.repId || w.kind === "cash" || !w.email || !judgeable(w.day, now)) continue;
    const updated = opps.some(
      (o) => norm(o.email) === w.email && o.status === "won" && (o.stageId === STAGES.highClosed || (w.kind === "low" && o.stageId === STAGES.lowClosed))
    );
    if (!updated) deduct(w.repId, w.day, p.crmNotUpdated, `Closed but not marked won in GoHighLevel: ${w.lead}`);
  }
  for (const r of reps.values()) r.deductions.sort((a, b) => b.day.localeCompare(a.day));

  // Daily compliance.
  for (const [key, verdict] of Object.entries(verdicts)) {
    const [id, day] = key.split("|");
    if (!inCycle(day) || !userName.has(id)) continue;
    if (verdict.ok) award(id, day, "EOD + CRM", p.compliance, "EOD, notes and CRM clean", "compliantDays");
    const r = rep(id);
    if (!r.lastVerdict || r.lastVerdict.day < day) r.lastVerdict = { day, verdict };
  }

  // Streak: consecutive days with an on-time EOD. Days with no dials and no EOD (days off) don't break it.
  for (const r of reps.values()) {
    for (let day = today; day >= addDays(cycle.start, -31); day = addDays(day, -1)) {
      const good = eods.some((e) => e.date === day && resolve(e.name) === r.id && onTime(e.createdTime, day));
      if (good) r.streak += 1;
      else if (judgeable(day, now) && sorted.some((c) => c.userId === r.id && et(c.at).day === day)) break;
    }
  }

  const ranked = [...reps.values()].sort((a, b) => b.points - a.points || b.cash - a.cash || a.name.localeCompare(b.name));
  ranked.forEach((r, i) => {
    r.rank = i + 1;
    r.tier = tierIndex(r.points);
  });

  // Cold pool.
  const cold: ColdDeal[] = [];
  const sold = new Set(wins.map((w) => w.email).filter(Boolean));
  for (const o of opps) {
    if (o.status === "won" || sold.has(norm(o.email))) continue;
    const dials = outboundTo(byContact, o.contactId);
    const last = dials.at(-1);
    const idle = last ? Math.floor((now.getTime() - Date.parse(last.at)) / 86400000) : null;
    const since = Math.floor((now.getTime() - Date.parse(last?.at ?? o.statusChangedAt ?? o.createdAt)) / 86400000);
    const live = claims.find((c) => c.opportunityId === o.id && now.getTime() - Date.parse(c.at) < CLAIM_DAYS * 86400000);
    const isCold = isLost(o) || (o.status === "open" && COLD_OPEN.has(o.stageId) && since >= COLD_DAYS);
    if (paid.has(o.id) || (!isCold && !(live && o.status !== "won"))) continue;
    const ownerId = live?.ownerId ?? dealOwner(o, byContact) ?? "";
    cold.push({
      id: o.id,
      name: o.name,
      stage: isLost(o) ? "Marked lost" : (STAGE_NAMES[o.stageId] ?? "Open"),
      owner: userName.get(ownerId) ?? "No owner",
      ownerId,
      dials: dials.length,
      lastDialDays: idle,
      claim: live
        ? { repId: live.repId, rep: userName.get(live.repId) ?? "Rep", expires: new Date(Date.parse(live.at) + CLAIM_DAYS * 86400000).toISOString() }
        : null,
    });
  }
  cold.sort((a, b) => a.dials - b.dials);

  // 7-day blocks of the cycle: 1-7, 8-14, 15-21...
  const weeks: Board["weeks"] = [];
  for (let start = cycle.start, n = 1; start <= cycle.end && start <= today; start = addDays(start, 7), n++) {
    const end = addDays(start, 6) < cycle.end ? addDays(start, 6) : cycle.end;
    const points: Record<string, number> = {};
    for (const r of ranked) points[r.id] = Object.entries(r.daily).reduce((s, [d, v]) => (d >= start && d <= end ? s + v : s), 0);
    weeks.push({ label: `Week ${n}`, start, end, points });
  }

  let spiff: Board["spiff"] = null;
  if (settings.spiffMetric || settings.spiffText) {
    const week = weeks.at(-1);
    const totals = new Map<string, number>();
    if (settings.spiffMetric && week) {
      const hit = (d: string) => d >= week.start && d <= week.end;
      const list =
        settings.spiffMetric === "dialsBeforeNoon"
          ? dialsBeforeNoon.filter((d) => hit(d.day)).map((d) => ({ rep: d.rep, n: 1 }))
          : events.filter((e) => e.metric === settings.spiffMetric && hit(e.day));
      for (const e of list) totals.set(e.rep, (totals.get(e.rep) ?? 0) + e.n);
    }
    const best = [...totals.entries()].sort((a, b) => b[1] - a[1])[0];
    spiff = {
      text: settings.spiffText || (settings.spiffMetric ? SPIFF_METRICS[settings.spiffMetric] : ""),
      metric: settings.spiffMetric,
      leaderId: best?.[0] ?? null,
      value: best?.[1] ?? 0,
    };
  }

  log.sort((a, b) => b.day.localeCompare(a.day));
  return {
    board: {
      updatedAt: now.toISOString(),
      cycle,
      today,
      reps: ranked,
      unattributed,
      cold: cold.slice(0, 60),
      weeks,
      spiff,
      rewardText: settings.rewardText,
      points: p,
    },
    log,
  };
}
