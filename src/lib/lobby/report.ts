/**
 * The Discord posts, as short formatted text: a daily recap of everybody each morning, the top
 * three of the week on Sundays (Sunday to Saturday) and everybody's month on the 1st.
 */
import { TIERS, type Board, type RepRow } from "./rules";
import { LOBBY_CONFIG, type LobbyOffer } from "./offers";
import { addDays } from "./score";

export type PostKind = "daily" | "weekly" | "monthly";
export type Week = { start: string; end: string; rows: RepRow[]; points: RepRow[]; cash: RepRow[] };

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => `${n < 0 ? "-" : "+"}${num(Math.abs(n))}`;
const date = (day: string, opts: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
const short = (day: string) => date(day, { month: "short", day: "numeric" });

export function lobbyLink(offer: LobbyOffer = "aaron"): string {
  const key = process.env[LOBBY_CONFIG[offer].keyEnv] ?? "";
  return `https://www.koconsultings.com/ranked-lobby?k=${key}${offer === "aaron" ? "" : `&o=${offer}`}`;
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

const AVATARS = ["🦁", "🐺", "🦅", "🦈", "🐉", "🐯", "🦊", "🐻"];
/** The same animal for the same rep every time, whatever their rank. */
const avatar = (id: string) => AVATARS[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % AVATARS.length];
const DIVIDER = "▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬";

type Entry = { r: RepRow; score: string; detail: string[] };

/** Title with trophies, the numbered scores with the leader in bold, a divider, then each rep's stats. */
function layout(brand: string, heading: string, scoresTitle: string, entries: Entry[], extra: string[], sendOff: string): string {
  const scores = entries.map(({ r, score }, i) => {
    const line = `${avatar(r.id)} ${r.name} - ${score}`;
    return i === 0 ? `${i + 1}. **${line}**` : `${i + 1}. ${line}`;
  });
  return [
    `# 🏆 ${brand} Leaderboard 🏆`,
    `**${heading}**`,
    "",
    `**${scoresTitle}**`,
    ...(scores.length ? scores : ["Nobody on the board yet. First dial takes #1."]),
    ...(entries.length ? ["", DIVIDER, "### 📜 Stats 📜", ...entries.flatMap(({ r, detail }) => [`${avatar(r.id)} **${r.name}**`, ...detail.filter(Boolean)])] : []),
    ...(extra.length ? ["", ...extra] : []),
    "",
    sendOff,
  ].join("\n");
}

const stats = (closes: number, cash: number, dials: number) => `Closes: **${num(closes)}**  •  Cash: **${money(cash)}**  •  Dials: **${num(dials)}**`;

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
  return layout(
    board.brand ?? "Remote Sales HQ",
    `Daily Recap  •  ${date(day, { weekday: "long", month: "short", day: "numeric" })}`,
    "Yesterday's Scores:",
    reps.map((r) => ({ r, score: signed(r.daily[day] ?? 0), detail: [stats(r.dailyCloses[day] ?? 0, r.dailyCash[day] ?? 0, r.dailyDials[day] ?? 0), dayFlag(r, day)] })),
    [],
    "Dial harder to climb the leaderboard! 📞"
  );
}

function weekly(board: Board, week: Week): string {
  const startsOn = board.weekly?.startsOn ?? "";
  const live = !!startsOn && week.start >= startsOn;
  const names = (list: RepRow[]) => list.map((r) => r.name).join(" & ") || "Nobody";
  return layout(
    board.brand ?? "Remote Sales HQ",
    `Week in Review  •  ${short(week.start)} to ${short(week.end)}`,
    "This Week's Top 3:",
    week.rows.slice(0, 3).map((r) => ({ r, score: num(r.points), detail: [stats(r.lowCloses + r.highCloses, r.cash, r.dials)] })),
    [
      `🏅 **Most points:** ${names(week.points)}${live ? `  (+${num(board.points.weeklyTopPoints)})` : ""}`,
      `💰 **Most cash:** ${names(week.cash)}${live ? `  (+${num(board.points.weeklyTopCash)})` : ""}`,
    ],
    "New week, clean slate. Go take it! 🔥"
  );
}

function monthly(board: Board): string {
  const over = board.today > board.cycle.end;
  return layout(
    board.brand ?? "Remote Sales HQ",
    `${over ? "Final Standings" : "Monthly Board"}  •  ${date(board.cycle.start, { month: "long", year: "numeric" })}`,
    over ? "Final Scores:" : "This Month's Scores:",
    board.reps.map((r) => ({ r, score: num(r.points), detail: [stats(r.lowCloses + r.highCloses, r.cash, r.dials), `Rank: ${TIERS[r.tier].emblem} **${TIERS[r.tier].name}**`] })),
    [],
    over ? "The board resets today. Everyone starts at zero. 🚀" : "Close more to climb the leaderboard! 🚀"
  );
}

export function postText(kind: PostKind, board: Board, week: Week | null): string {
  if (kind === "daily") return daily(board);
  if (kind === "monthly") return monthly(board);
  if (!week) throw new Error("The weekly post needs a week");
  return weekly(board, week);
}

const COLORS: Record<PostKind, number> = { daily: 0x7c3aed, weekly: 0xfacc15, monthly: 0xec4899 };

/** The Discord message: one boxed card with a colored side bar. */
export function postPayload(kind: PostKind, board: Board, week: Week | null) {
  return {
    username: "Ranked Lobby",
    allowed_mentions: { parse: [] },
    // Discord caps an embed's description at 4,096 characters.
    embeds: [{ color: COLORS[kind], description: postText(kind, board, week).slice(0, 4096) }],
  };
}

export async function sendPost(webhook: string, kind: PostKind, board: Board, week: Week | null): Promise<void> {
  const res = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(postPayload(kind, board, week)) });
  if (!res.ok) throw new Error(`Discord post failed (${res.status}): ${await res.text()}`);
}
