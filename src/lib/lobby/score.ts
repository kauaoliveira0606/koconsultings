/** The Ranked Lobby scoring engine. Pure: everything it needs is passed in. */
import {
  CALL_LOOKBACK_DAYS,
  CLAIM_DAYS,
  COLD_DAYS,
  CONNECTED_SECONDS,
  DEADLINE_HOUR,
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
export type FormRow = { name: string; date: string; createdTime: string };
export type HtNote = { leadEmail: string; outcome: string; setter: string; date: string; createdTime: string };
export type LowNote = { leadEmail: string; createdTime: string };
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

export function computeBoard(input: Inputs): { board: Board; log: LogLine[] } {
  const { cycle, now, settings, users, opps, calls, eods, htNotes, claims, verdicts } = input;
  const p = settings.points;
  const today = et(now).day;
  const inCycle = (day: string) => day >= cycle.start && day <= cycle.end;
  const resolve = repResolver(users, settings.aliases);
  const { sorted, byContact } = indexCalls(calls);
  const userName = new Map(users.map((u) => [u.id, u.name]));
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
        flags: [], lastVerdict: null, breakdown: {}, daily: {}, dailyDials: {},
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

  // Booked calls: any deal that entered a Booked stage, credited to its owner, once per lead.
  const bookedBy = new Map<string, string>();
  for (const o of opps) {
    const hit = o.stages.filter((s) => BOOKED.has(s.id)).sort((a, b) => a.at.localeCompare(b.at))[0];
    if (!hit || !o.assignedTo) continue;
    if (o.email) bookedBy.set(norm(o.email), o.assignedTo);
    const day = et(hit.at).day;
    if (inCycle(day)) award(o.assignedTo, day, "Booked calls", p.booked, `Booked: ${o.name}`, "booked");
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

  // Closes and cash.
  const unattributed: Board["unattributed"] = [];
  const wins = opps
    .filter((o) => o.status === "won" && inCycle(et(o.statusChangedAt).day))
    .sort((a, b) => a.statusChangedAt.localeCompare(b.statusChangedAt));
  for (const o of wins) {
    if (!o.assignedTo) {
      unattributed.push({ name: o.name, cash: o.value, stage: STAGE_NAMES[o.stageId] ?? "Won" });
      continue;
    }
    const day = et(o.statusChangedAt).day;
    if (o.stageId === STAGES.highClosed) award(o.assignedTo, day, "Closes", p.highTicketClose, `High ticket close: ${o.name}`, "highCloses");
    else award(o.assignedTo, day, "Closes", p.lowTicketClose, `Low ticket close: ${o.name}`, "lowCloses");
    // Cash points are on the rep's running total, so small deals add up.
    const r = rep(o.assignedTo);
    const before = p.cashStep > 0 ? Math.floor(r.cash / p.cashStep) : 0;
    r.cash += o.value;
    const steps = (p.cashStep > 0 ? Math.floor(r.cash / p.cashStep) : 0) - before;
    events.push({ rep: o.assignedTo, day, metric: "cash", n: o.value });
    if (steps > 0) award(o.assignedTo, day, "Cash", steps * p.cashPoints, `Cash bonus ($${Math.round(r.cash).toLocaleString("en-US")} collected)`);
  }

  // Revived lead close: pays whoever made the dial that brought the lead back.
  const since = `${addDays(cycle.start, -CALL_LOOKBACK_DAYS)}`;
  for (const o of wins) {
    const dial = revivalDial(outboundTo(byContact, o.contactId).filter((c) => c.at >= since), o.statusChangedAt);
    if (dial?.userId) award(dial.userId, et(o.statusChangedAt).day, "Revived lead closes", p.revivedClose, `Revived Lead Close: ${o.name}`);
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
    if (o.status === "won" && o.statusChangedAt >= c.at) revivals.push(o.statusChangedAt);
    const when = revivals.filter((at) => at <= deadline).sort()[0];
    if (!when || !inCycle(et(when).day)) continue;
    paid.add(o.id);
    award(c.repId, et(when).day, "Reopen spiff", p.reopen, `Revived: ${o.name}`, "reopens");
  }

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
  for (const o of opps) {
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
