/**
 * Which business a Ranked Lobby belongs to. Aaron (Remote Sales HQ) was first; Bronson (The Inner
 * Table) got the same lobby, rewards and rules as its own "Leaderboard" tab (user, 2026-12-15).
 * Everything offer-specific lives here: Airtable base and forms, GoHighLevel account and
 * pipelines, the reward quarters and the starting settings.
 */
// Same ids as tables-aaron.ts / tables.ts, written out so this file stays import-free (tests, browser).
const AARON_BASE_ID = "appuxfqSlDCFgNzn0";
const BRONSON_BASE_ID = "appiMw8gpaLv2WITA";

export type LobbyOffer = "aaron" | "bronson";
export const LOBBY_OFFERS: LobbyOffer[] = ["aaron", "bronson"];
export const isLobbyOffer = (v: unknown): v is LobbyOffer => v === "aaron" || v === "bronson";

/** GoHighLevel stage ids by what they mean to the scoring. Several stages may share a meaning. */
export type StageSets = { newOptIn: string[]; lowClosed: string[]; highClosed: string[]; booked: string[] };

type Field = string | string[];
export type LobbyConfig = {
  brand: string;
  baseId: string;
  tables: { affiliateEod: string; closerEod: string; htNote: string; lowNote: string; followUp: string };
  /** Form field names; a list means the first one filled in wins. */
  fields: {
    affiliateEod: { name: Field; closes: Field; cash: Field; booked: Field; showed: Field };
    htNote: { setter: Field; closer: Field };
    lowNote: { rep: Field; leadName: Field; leadEmail: Field; cash: Field };
    followUp: { rep: Field; leadEmail: Field };
  };
  ghl: { pitEnv: string; locationEnv: string; pipelines: string[] };
  /** Fixed stage ids, or null to read them from the pipelines by stage name each run. */
  stages: StageSets | null;
  /** The first reward quarter; later ones run three calendar months each. */
  firstQuarter: { start: string; end: string };
  keyEnv: string;
  discordEnv: string[];
  /** Hour (Eastern) the morning Discord post goes out. */
  postHour: number;
  defaults: { rewardText: string; aliases: Record<string, string>; names: Record<string, string>; cycleStart: string; cycleEnd: string };
};

export const AARON_STAGES: StageSets = {
  newOptIn: ["26e43061-e256-47b3-ab69-0c9bcbc8f641"],
  lowClosed: ["67b2c83a-1e35-4729-94ff-fb9f98b2045b"],
  highClosed: ["fa0fbb08-7f2b-46e5-8f12-47de7a5dfa8a"],
  booked: ["95c90ce7-f198-44b6-a5b2-dfae70b84a5e", "133d3a19-71e7-4a04-bffd-73f9dd952342"],
};

export const LOBBY_CONFIG: Record<LobbyOffer, LobbyConfig> = {
  aaron: {
    brand: "Remote Sales HQ",
    baseId: AARON_BASE_ID,
    tables: { affiliateEod: "tblMsNIo5ZbNECcSv", closerEod: "tbl0xIvtCZIjemZRZ", htNote: "tbltiRXQvojxiTJaM", lowNote: "tblFZy89IvQ6Dcsl0", followUp: "tblIv06rB4qG0msnZ" },
    fields: {
      affiliateEod: { name: "Your Name", closes: "Software closes", cash: "Cash collected Affiliate", booked: "New high ticket calls booked", showed: "Calls showed" },
      // Aaron's reps set and close their own calls, so the setter on the note is also the closer.
      htNote: { setter: ["Setters Full Name", "Setters Name"], closer: ["Setters Full Name", "Setters Name"] },
      lowNote: { rep: "Your Name", leadName: "Lead Name", leadEmail: "Lead Email", cash: "CPA?" },
      followUp: { rep: "Setter Name", leadEmail: "Lead Email" },
    },
    ghl: { pitEnv: "GHL_AARON_PIT", locationEnv: "GHL_AARON_LOCATION_ID", pipelines: ["w7cM5INXeZzlkEmxACiU"] },
    stages: AARON_STAGES,
    firstQuarter: { start: "2026-12-01", end: "2027-02-28" },
    keyEnv: "AARON_LOBBY_KEY",
    discordEnv: ["DISCORD_AARON_LOBBY_WEBHOOK", "DISCORD_AARON_CHAT_WEBHOOK"],
    postHour: 7,
    defaults: {
      rewardText: "The top point-earner from December 1 to the end of February wins an all-expenses-paid trip to Miami.",
      aliases: { Ewan: "Evan Smith" },
      names: { "Evan Smith": "Ewan", "James Smith": "James" },
      cycleStart: "",
      cycleEnd: "",
    },
  },
  bronson: {
    brand: "The Inner Table",
    baseId: BRONSON_BASE_ID,
    tables: { affiliateEod: "tblezCVnizBHKPL4Q", closerEod: "tbl0xIvtCZIjemZRZ", htNote: "tbltiRXQvojxiTJaM", lowNote: "tblXsKo89QNuRawBy", followUp: "tblIv06rB4qG0msnZ" },
    fields: {
      affiliateEod: { name: "Your name", closes: "software closed", cash: "Cash collected affiliate", booked: "new high ticket calls booked", showed: "calls showed" },
      // Bronson has a closer (Kendyl) taking the setters' calls: the close goes to whoever filed the note.
      htNote: { setter: ["Setters Full Name", "Setters Name"], closer: ["First Name"] },
      lowNote: { rep: ["Full Name", "Name"], leadName: "Lead name", leadEmail: "lead email", cash: "CPA (Payout / Cash Collected)" },
      followUp: { rep: ["Closer Name", "Setter Name"], leadEmail: "Lead Email" },
    },
    // Affiliate (free course opt-ins, low ticket) and Masterclass (webinar, high ticket calls).
    ghl: { pitEnv: "GHL_BRONSON_PIT", locationEnv: "GHL_BRONSON_LOCATION_ID", pipelines: ["fV02CzJidh5FBHJ4HFoM", "uxzG8oq8bMtG6hCWVFyl"] },
    stages: null,
    // First reward on the last day of March, then every calendar quarter (user, 2026-12-15).
    firstQuarter: { start: "2026-12-01", end: "2027-03-31" },
    keyEnv: "BRONSON_LOBBY_KEY",
    // Bronson's sales chat, 6 AM Eastern every day (user, 2026-12-15).
    discordEnv: ["DISCORD_BRONSON_LOBBY_WEBHOOK"],
    postHour: 6,
    defaults: {
      rewardText: "The top point-earner from now to March 31 wins an all-expenses-paid trip to Miami.",
      aliases: {},
      names: {},
      // Scoring starts the day the board went live, so nobody loses points for rules they had not seen.
      cycleStart: "2026-12-15",
      cycleEnd: "2026-12-31",
    },
  },
};

/**
 * Sort a GoHighLevel pipeline's stages into scoring meanings by their names. A webinar ticket
 * ("Masterclass Purchase") is not a rep's close; "Closed High Ticket" is high ticket in any pipeline.
 */
export function stagesFromNames(pipelines: { id: string; stages: { id: string; name: string }[] }[], lowPipeline: string): StageSets {
  const out: StageSets = { newOptIn: [], lowClosed: [], highClosed: [], booked: [] };
  for (const p of pipelines) {
    const low = p.id === lowPipeline;
    for (const s of p.stages) {
      const n = s.name.toLowerCase();
      if (/cancel|no.?show|resched|lost|not |no close|dq|disqual|purchase/.test(n)) continue;
      if (/closed|won|client|paid in full|deposit/.test(n)) (low && !/high ticket/.test(n) ? out.lowClosed : out.highClosed).push(s.id);
      else if (/booked|call scheduled|gameplan|game plan/.test(n)) out.booked.push(s.id);
      else if (low && /opt.?in|new lead/.test(n)) out.newOptIn.push(s.id);
    }
  }
  return out;
}

/**
 * Pipelines after the first can be huge (Bronson's Masterclass pipeline holds every webinar
 * registrant), so only their sales-call stages are read: booked, no-show, no close, closed.
 */
export const isSalesCallStage = (name: string) => /booked|close/i.test(name) && !/purchase/i.test(name);
