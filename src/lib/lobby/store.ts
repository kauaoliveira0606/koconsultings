/** The Ranked Lobby's own tables, in each offer's Airtable base. */
import { airtableListFresh } from "@/lib/airtable/client";
import { LOBBY_CONFIG, type LobbyOffer } from "./offers";
import { DEFAULT_POINTS, DEFAULT_SETTINGS, type Board, type MonthTotals, type Settings, type Verdict } from "./rules";
import type { LogLine } from "./score";

export const LOBBY_TABLES = { settings: "Lobby Settings", snapshots: "Lobby Snapshots" };

async function write(offer: LobbyOffer, table: string, method: "POST" | "PATCH", body: unknown) {
  const res = await fetch(`https://api.airtable.com/v0/${LOBBY_CONFIG[offer].baseId}/${encodeURIComponent(table)}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Airtable ${table} write failed (${res.status}): ${await res.text()}`);
}
const upsert = (offer: LobbyOffer, table: string, key: string, fields: Record<string, unknown>) =>
  write(offer, table, "PATCH", { performUpsert: { fieldsToMergeOn: [key] }, records: [{ fields }], typecast: true });
const read = (offer: LobbyOffer, table: string, params = {}) =>
  airtableListFresh<Record<string, string>>(LOBBY_CONFIG[offer].baseId, encodeURIComponent(table), params);
const parse = <T>(text: string | undefined, fallback: T): T => {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};

async function setting<T>(offer: LobbyOffer, key: string, fallback: T): Promise<T> {
  const rows = await read(offer, LOBBY_TABLES.settings, { filterByFormula: `{Key}='${key}'` });
  return parse(rows[0]?.fields.Value, fallback);
}
const saveSetting = (offer: LobbyOffer, key: string, value: unknown) => upsert(offer, LOBBY_TABLES.settings, "Key", { Key: key, Value: JSON.stringify(value) });

export function defaultSettings(offer: LobbyOffer): Settings {
  return { ...DEFAULT_SETTINGS, ...LOBBY_CONFIG[offer].defaults };
}
export async function getSettings(offer: LobbyOffer): Promise<Settings> {
  const saved = await setting<Partial<Settings>>(offer, "settings", {});
  return { ...defaultSettings(offer), ...saved, points: { ...DEFAULT_POINTS, ...saved.points } };
}
export const saveSettings = (offer: LobbyOffer, s: Settings) => saveSetting(offer, "settings", s);
export const getVerdicts = (offer: LobbyOffer) => setting<Record<string, Verdict>>(offer, "verdicts", {});
export const saveVerdicts = (offer: LobbyOffer, v: Record<string, Verdict>) => saveSetting(offer, "verdicts", v);
export const getMonths = (offer: LobbyOffer) => setting<Record<string, MonthTotals>>(offer, "months", {});
export const saveMonths = (offer: LobbyOffer, m: Record<string, MonthTotals>) => saveSetting(offer, "months", m);
export const getLastPost = (offer: LobbyOffer) => setting<string>(offer, "lastPost", "");
export const saveLastPost = (offer: LobbyOffer, day: string) => saveSetting(offer, "lastPost", day);

/** Airtable caps a long text cell at 100,000 characters. */
const CELL = 95_000;

export async function saveSnapshot(offer: LobbyOffer, board: Board, log: LogLine[]) {
  const json = JSON.stringify(board);
  if (json.length > CELL) throw new Error("Lobby board is too big for one Airtable cell");
  let lines = log.filter((l) => l.what !== "Connected conversation");
  while (JSON.stringify(lines).length > CELL) lines = lines.slice(0, Math.floor(lines.length * 0.8));
  await upsert(offer, LOBBY_TABLES.snapshots, "Date", { Date: board.today, Board: json, Log: JSON.stringify(lines), "Updated At": board.updatedAt });
}
export async function latestSnapshot(offer: LobbyOffer): Promise<{ board: Board; log: LogLine[] } | null> {
  const rows = await read(offer, LOBBY_TABLES.snapshots, { sort: [{ field: "Date", direction: "desc" }], pageSize: 100 });
  const f = rows.sort((a, b) => b.fields.Date.localeCompare(a.fields.Date))[0]?.fields;
  const board = parse<Board | null>(f?.Board, null);
  return board ? { board, log: parse<LogLine[]>(f?.Log, []) } : null;
}
