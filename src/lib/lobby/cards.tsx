/** The Discord image cards. Satori draws these: flexbox only, every element with several children needs display flex. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { TIERS, type Board, type RepRow } from "./rules";
import { addDays } from "./score";

export type CardKind = "daily" | "weekly" | "monthly";
export type Week = { start: string; end: string; rows: RepRow[]; points: RepRow[]; cash: RepRow[] };

// Discord shrinks an image to fit about 550 x 350, so cards are near that shape with very large
// type, and hold three reps side by side at most: more reps become more cards.
const WIDTH = 1100;
const HEIGHT = 810;
const PER_CARD = 3;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => `${n < 0 ? "-" : "+"}${num(Math.abs(n))}`;
const date = (day: string, opts: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
const short = (day: string) => date(day, { month: "short", day: "numeric" });
const MEDAL = ["#facc15", "#e5edf7", "#e8955a"];
const WHITE = "#ffffff";
const GREEN = "#34f58a";
const RED = "#ff7b7b";

let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 700 | 800; style: "normal" }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all(
    ([500, 700, 800] as const).map(async (weight) => ({
      name: "Jakarta",
      data: await readFile(join(process.cwd(), "src/lib/lobby/fonts", `jakarta-${weight}.ttf`)),
      weight,
      style: "normal" as const,
    }))
  );
  return fonts;
}

function Header({ title, right, accent }: { title: string; right: string; accent: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "0 8px 18px", borderBottom: `6px solid ${accent}` }}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 24, fontWeight: 800, letterSpacing: 6, color: accent }}>REMOTE SALES HQ</div>
        <div style={{ display: "flex", fontSize: 62, fontWeight: 800, lineHeight: 1.1 }}>{title}</div>
      </div>
      <div style={{ display: "flex", fontSize: 34, fontWeight: 800, paddingBottom: 8 }}>{right}</div>
    </div>
  );
}

type Seat = { id: string; rank: number; name: string; points: string; negative: boolean; stats: [string, string][]; note: { text: string; color: string } | null };

const TINT = ["#2e2606", "#1d2536", "#2b1c12"];

/** One rep as a podium column: place, name, a huge score, then aligned numbers. */
function Column({ seat, wide }: { seat: Seat; wide: boolean }) {
  const medal = MEDAL[seat.rank - 1] ?? "#7aa2ff";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexGrow: 1, flexBasis: 0, background: `linear-gradient(180deg, ${TINT[seat.rank - 1] ?? "#171f36"}, #111726 55%)`, borderRadius: 28, border: "2px solid #29334f", borderTop: `10px solid ${medal}`, padding: wide ? "22px 34px" : "22px 22px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 76, height: 76, borderRadius: 38, background: medal, color: "#000000", fontSize: 44, fontWeight: 800 }}>{String(seat.rank)}</div>
      <div style={{ display: "flex", fontSize: 54, fontWeight: 800, marginTop: 8 }}>{seat.name}</div>
      <div style={{ display: "flex", fontSize: wide ? 104 : 80, fontWeight: 800, lineHeight: 1.05, color: seat.negative ? RED : GREEN }}>{seat.points}</div>
      <div style={{ display: "flex", fontSize: 22, fontWeight: 800, letterSpacing: 6 }}>POINTS</div>
      <div style={{ display: "flex", flexDirection: "column", width: "100%", marginTop: 14 }}>
        {seat.stats.map(([label, value]) => (
          <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 62, borderTop: "2px solid #29334f" }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>{label}</div>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 800 }}>{value}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexGrow: 1 }} />
      {seat.note ? (
        <div style={{ display: "flex", justifyContent: "center", width: "100%", border: `3px solid ${seat.note.color}`, color: seat.note.color, borderRadius: 18, padding: "8px 6px", fontSize: 28, fontWeight: 800 }}>{seat.note.text}</div>
      ) : null}
    </div>
  );
}

function sheet(title: string, right: string, accent: string, seats: Seat[]) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%" }}>
      <Header title={title} right={right} accent={accent} />
      <div style={{ display: "flex", flexGrow: 1, gap: 20, marginTop: 20 }}>
        {seats.map((seat) => <Column key={seat.id} seat={seat} wide={seats.length < 3} />)}
        {!seats.length && <div style={{ display: "flex", flexGrow: 1, alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 800 }}>Nobody on the board yet</div>}
      </div>
    </div>
  );
}

/** The short version of what cost points that day; the live board has the detail. */
function dayNote(r: RepRow, day: string): { text: string; color: string } | null {
  const lost = r.deductions.filter((d) => d.day === day);
  if (lost.length) {
    const noEod = lost.some((d) => d.what.startsWith("No EOD"));
    return { text: `-${num(lost.reduce((s, d) => s + d.points, 0))}${noEod && lost.length === 1 ? " no EOD" : " deducted"}`, color: RED };
  }
  if (r.lastVerdict?.day !== day) return null;
  return r.lastVerdict.verdict.ok ? { text: "CRM clean", color: GREEN } : { text: "CRM missed", color: "#ffc857" };
}

/** Everybody, best day first. */
const dailyReps = (board: Board, day: string) => [...board.reps].sort((a, b) => (b.daily[day] ?? 0) - (a.daily[day] ?? 0));

function reportedDay(board: Board): string {
  const yesterday = addDays(board.today, -1);
  return yesterday < board.cycle.start ? board.today : yesterday > board.cycle.end ? board.cycle.end : yesterday;
}

/** How many cards a post needs. The week in review is always one: its top three. */
export function cardPages(kind: CardKind, board: Board): number {
  return kind === "weekly" ? 1 : Math.max(1, Math.ceil(board.reps.length / PER_CARD));
}

function daily(board: Board, page: number) {
  const day = reportedDay(board);
  const seats = dailyReps(board, day)
    .slice(page * PER_CARD, (page + 1) * PER_CARD)
    .map((r, i): Seat => {
      const points = r.daily[day] ?? 0;
      return {
        id: r.id, rank: page * PER_CARD + i + 1, name: r.name, points: signed(points), negative: points < 0,
        stats: [["Closes", num(r.dailyCloses[day] ?? 0)], ["Cash", money(r.dailyCash[day] ?? 0)], ["Dials", num(r.dailyDials[day] ?? 0)]],
        note: dayNote(r, day),
      };
    });
  return sheet("Daily Recap", date(day, { weekday: "short", month: "short", day: "numeric" }), "#22d3ee", seats);
}

function weekly(board: Board, week: Week) {
  const startsOn = board.weekly?.startsOn ?? "";
  const live = !!startsOn && week.start >= startsOn;
  const seats = week.rows.slice(0, PER_CARD).map((r, i): Seat => {
    const won = [week.points.some((x) => x.id === r.id) ? "POINTS" : "", week.cash.some((x) => x.id === r.id) ? "CASH" : ""].filter(Boolean);
    const bonus = won.length * (won[0] === "POINTS" ? board.points.weeklyTopPoints : board.points.weeklyTopCash);
    return {
      id: r.id, rank: i + 1, name: r.name, points: num(r.points), negative: r.points < 0,
      stats: [["Closes", num(r.lowCloses + r.highCloses)], ["Cash", money(r.cash)], ["Dials", num(r.dials)]],
      note: won.length ? { text: live ? `+${num(bonus)} BONUS` : `TOP ${won.join(" + ")}`, color: "#ffd84d" } : null,
    };
  });
  return sheet("Top 3 This Week", `${short(week.start)} to ${short(week.end)}`, "#facc15", seats);
}

/** Just the people: everybody's month. */
function monthly(board: Board, page: number) {
  const seats = board.reps.slice(page * PER_CARD, (page + 1) * PER_CARD).map((r): Seat => ({
    id: r.id, rank: r.rank, name: r.name, points: num(r.points), negative: r.points < 0,
    stats: [["Closes", num(r.lowCloses + r.highCloses)], ["Cash", money(r.cash)], ["Dials", num(r.dials)]],
    note: { text: TIERS[r.tier].name.toUpperCase(), color: TIERS[r.tier].color },
  }));
  return sheet(board.today > board.cycle.end ? "Final Standings" : "Monthly Board", date(board.cycle.start, { month: "long", year: "numeric" }), "#f472b6", seats);
}

export async function lobbyCard(kind: CardKind, board: Board, week: Week | null, page = 0): Promise<ImageResponse> {
  if (kind === "weekly" && !week) throw new Error("The weekly card needs a week");
  const node = kind === "daily" ? daily(board, page) : kind === "weekly" ? weekly(board, week!) : monthly(board, page);
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#0a0e16", color: WHITE, fontFamily: "Jakarta", fontWeight: 800, padding: 26 }}>{node}</div>,
    { width: WIDTH, height: HEIGHT, fonts: await loadFonts() }
  );
}
