/**
 * The Discord posts, as short formatted text: a daily recap of everybody each morning, the top
 * three of the week on Sundays (Sunday to Saturday) and everybody's month on the 1st.
 */
import { postToDiscord } from "../discord";
import { TIERS, type Board, type RepRow } from "./rules";
import { addDays } from "./score";

export type PostKind = "daily" | "weekly" | "monthly";
export type Week = { start: string; end: string; rows: RepRow[]; points: RepRow[]; cash: RepRow[] };

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => `${n < 0 ? "-" : "+"}${num(Math.abs(n))}`;
const date = (day: string, opts: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
const short = (day: string) => date(day, { month: "short", day: "numeric" });
const plural = (n: number, word: string) => `**${num(n)}** ${word}${n === 1 ? "" : "s"}`;
const place = (rank: number) => ["🥇", "🥈", "🥉"][rank - 1] ?? `#${rank}`;

export function lobbyLink(): string {
  return `https://www.koconsultings.com/ranked-lobby?k=${process.env.AARON_LOBBY_KEY ?? ""}`;
}

/** Yesterday, kept inside the board's cycle. */
export function reportDay(board: Board): string {
  const yesterday = addDays(board.today, -1);
  return yesterday < board.cycle.start ? board.today : yesterday > board.cycle.end ? board.cycle.end : yesterday;
}

/** What goes out on `today` (YYYY-MM-DD, Eastern). */
export function postsFor(today: string): PostKind[] {
  const kinds: PostKind[] = ["daily"];
  if (new Date(`${today}T12:00:00Z`).getUTCDay() === 0) kinds.push("weekly");
  if (today.endsWith("-01")) kinds.push("monthly");
  return kinds;
}

const stats = (closes: number, cash: number, dials: number) => `${plural(closes, "close")}  •  **${money(cash)}** cash  •  ${plural(dials, "dial")}`;
const block = (rank: number, name: string, score: string, ...lines: string[]) => [`### ${place(rank)}  ${name}  |  ${score} pts`, ...lines.filter(Boolean)].join("\n");

/** The short version of what cost points that day; the live board has the detail. */
function dayFlag(r: RepRow, day: string): string {
  const lost = r.deductions.filter((d) => d.day === day);
  if (lost.length) {
    const noEod = lost.some((d) => d.what.startsWith("No EOD"));
    return `🔻 **-${num(lost.reduce((s, d) => s + d.points, 0))}**${noEod && lost.length === 1 ? " for no EOD" : " deducted"}`;
  }
  if (r.lastVerdict?.day !== day) return "";
  return r.lastVerdict.verdict.ok ? "✅ CRM clean" : "⚠️ CRM points missed";
}

function daily(board: Board): string {
  const day = reportDay(board);
  const reps = [...board.reps].sort((a, b) => (b.daily[day] ?? 0) - (a.daily[day] ?? 0));
  return [
    `## 📊 Daily Recap  •  ${date(day, { weekday: "short", month: "short", day: "numeric" })}`,
    ...reps.map((r, i) => block(i + 1, r.name, signed(r.daily[day] ?? 0), stats(r.dailyCloses[day] ?? 0, r.dailyCash[day] ?? 0, r.dailyDials[day] ?? 0), dayFlag(r, day))),
    reps.length ? "" : "Nobody on the board yet. First dial takes #1.",
  ].filter(Boolean).join("\n");
}

function weekly(board: Board, week: Week): string {
  const startsOn = board.weekly?.startsOn ?? "";
  const live = !!startsOn && week.start >= startsOn;
  const won = (r: RepRow) => {
    const parts = [
      week.points.some((x) => x.id === r.id) ? `Most points${live ? ` **+${num(board.points.weeklyTopPoints)}**` : ""}` : "",
      week.cash.some((x) => x.id === r.id) ? `Most cash${live ? ` **+${num(board.points.weeklyTopCash)}**` : ""}` : "",
    ].filter(Boolean);
    return parts.length ? `🏅 ${parts.join("  •  ")}` : "";
  };
  const rows = week.rows.slice(0, 3);
  return [
    `## ⚡ Top 3 This Week  •  ${short(week.start)} to ${short(week.end)}`,
    ...rows.map((r, i) => block(i + 1, r.name, num(r.points), stats(r.lowCloses + r.highCloses, r.cash, r.dials), won(r))),
    rows.length ? "" : "Nobody scored this week.",
  ].filter(Boolean).join("\n");
}

function monthly(board: Board): string {
  const title = board.today > board.cycle.end ? "Final Standings" : "Monthly Board";
  return [
    `## 🏆 ${title}  •  ${date(board.cycle.start, { month: "long", year: "numeric" })}`,
    ...board.reps.map((r) => block(r.rank, r.name, num(r.points), stats(r.lowCloses + r.highCloses, r.cash, r.dials), `${TIERS[r.tier].emblem} ${TIERS[r.tier].name}`)),
    board.reps.length ? "" : "Nobody on the board yet.",
  ].filter(Boolean).join("\n");
}

export function postText(kind: PostKind, board: Board, week: Week | null): string {
  if (kind === "daily") return daily(board);
  if (kind === "monthly") return monthly(board);
  if (!week) throw new Error("The weekly post needs a week");
  return weekly(board, week);
}

export async function sendPost(webhook: string, kind: PostKind, board: Board, week: Week | null): Promise<void> {
  if (!(await postToDiscord(webhook, "Ranked Lobby", postText(kind, board, week)))) throw new Error("Discord post failed");
}
