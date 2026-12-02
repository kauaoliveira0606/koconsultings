/** The Ranked Lobby's own tables in Aaron's Airtable base. */
import { airtableListFresh } from "@/lib/airtable/client";
import { AARON_BASE_ID } from "@/lib/airtable/tables-aaron";
import { DEFAULT_POINTS, DEFAULT_SETTINGS, type Board, type MonthTotals, type Settings, type Verdict } from "./rules";
import type { Claim, LogLine } from "./score";

export const LOBBY_TABLES = { settings: "Lobby Settings", snapshots: "Lobby Snapshots", claims: "Lobby Claims" };

async function write(table: string, method: "POST" | "PATCH", body: unknown) {
  const res = await fetch(`https://api.airtable.com/v0/${AARON_BASE_ID}/${encodeURIComponent(table)}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Airtable ${table} write failed (${res.status}): ${await res.text()}`);
}
const upsert = (table: string, key: string, fields: Record<string, unknown>) =>
  write(table, "PATCH", { performUpsert: { fieldsToMergeOn: [key] }, records: [{ fields }], typecast: true });
const read = (table: string, params = {}) => airtableListFresh<Record<string, string>>(AARON_BASE_ID, encodeURIComponent(table), params);
const parse = <T>(text: string | undefined, fallback: T): T => {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};

async function setting<T>(key: string, fallback: T): Promise<T> {
  const rows = await read(LOBBY_TABLES.settings, { filterByFormula: `{Key}='${key}'` });
  return parse(rows[0]?.fields.Value, fallback);
}
const saveSetting = (key: string, value: unknown) => upsert(LOBBY_TABLES.settings, "Key", { Key: key, Value: JSON.stringify(value) });

export async function getSettings(): Promise<Settings> {
  const saved = await setting<Partial<Settings>>("settings", {});
  return { ...DEFAULT_SETTINGS, ...saved, points: { ...DEFAULT_POINTS, ...saved.points } };
}
export const saveSettings = (s: Settings) => saveSetting("settings", s);
export const getVerdicts = () => setting<Record<string, Verdict>>("verdicts", {});
export const saveVerdicts = (v: Record<string, Verdict>) => saveSetting("verdicts", v);
export const getMonths = () => setting<Record<string, MonthTotals>>("months", {});
export const saveMonths = (m: Record<string, MonthTotals>) => saveSetting("months", m);
export const getLastPost = () => setting<string>("lastPost", "");
export const saveLastPost = (day: string) => saveSetting("lastPost", day);

/** Airtable caps a long text cell at 100,000 characters. */
const CELL = 95_000;

export async function saveSnapshot(board: Board, log: LogLine[]) {
  const json = JSON.stringify(board);
  if (json.length > CELL) throw new Error("Lobby board is too big for one Airtable cell");
  let lines = log.filter((l) => l.what !== "Connected conversation");
  while (JSON.stringify(lines).length > CELL) lines = lines.slice(0, Math.floor(lines.length * 0.8));
  await upsert(LOBBY_TABLES.snapshots, "Date", { Date: board.today, Board: json, Log: JSON.stringify(lines), "Updated At": board.updatedAt });
}
export async function latestSnapshot(): Promise<{ board: Board; log: LogLine[] } | null> {
  const rows = await read(LOBBY_TABLES.snapshots, { sort: [{ field: "Date", direction: "desc" }], pageSize: 100 });
  const f = rows.sort((a, b) => b.fields.Date.localeCompare(a.fields.Date))[0]?.fields;
  const board = parse<Board | null>(f?.Board, null);
  return board ? { board, log: parse<LogLine[]>(f?.Log, []) } : null;
}

export async function getClaims(): Promise<Claim[]> {
  const rows = await read(LOBBY_TABLES.claims);
  return rows.map((r) => ({
    opportunityId: r.fields["Opportunity ID"],
    repId: r.fields["Rep ID"],
    at: r.fields["Claimed At"],
    ownerId: r.fields["Original Owner ID"] ?? "",
  }));
}
export const addClaim = (c: Claim & { deal: string; rep: string }) =>
  write(LOBBY_TABLES.claims, "POST", {
    records: [{ fields: { Deal: c.deal, Rep: c.rep, "Opportunity ID": c.opportunityId, "Rep ID": c.repId, "Claimed At": c.at, "Original Owner ID": c.ownerId } }],
    typecast: true,
  });
