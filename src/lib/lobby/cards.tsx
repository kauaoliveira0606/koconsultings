/** The Discord image cards. Satori draws these: flexbox only, every element with several children needs display flex. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { TIERS, type Board, type RepRow } from "./rules";
import { addDays } from "./score";

export type CardKind = "daily" | "weekly" | "monthly";
export type Week = { start: string; end: string; rows: RepRow[]; points: RepRow[]; cash: RepRow[] };

// Discord shrinks an image to fit about 550 x 350, so cards stay narrow with very large type,
// and hold three reps at most: more reps become more cards, each sent as its own message.
const WIDTH = 1000;
const PER_CARD = 3;
const ROW = 178;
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

function Header({ title, right, gradient }: { title: string; right: string; gradient: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 112, borderRadius: 24, background: gradient, padding: "0 30px" }}>
      <div style={{ display: "flex", fontSize: 56, fontWeight: 800 }}>{title}</div>
      <div style={{ display: "flex", fontSize: 40, fontWeight: 800 }}>{right}</div>
    </div>
  );
}

/** One rep: rank, name and points huge on top, the day's or period's numbers underneath. */
function Row({ rank, name, points, color, line, note }: { rank: number; name: string; points: string; color: string; line: string; note?: { text: string; color: string } | null }) {
  const medal = MEDAL[rank - 1];
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: ROW - 14, marginTop: 14, background: "#131a2c", borderRadius: 24, border: `4px solid ${medal ?? "#2b3654"}`, padding: "0 26px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 72, height: 72, borderRadius: 36, background: medal ?? "#26304d", color: medal ? "#000000" : WHITE, fontSize: 44, fontWeight: 800, marginRight: 22 }}>{String(rank)}</div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 800 }}>{name}</div>
        </div>
        <div style={{ display: "flex", fontSize: 74, fontWeight: 800, color }}>{points}</div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
        <div style={{ display: "flex", fontSize: 38, fontWeight: 800 }}>{line}</div>
        {note ? <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: note.color }}>{note.text}</div> : null}
      </div>
    </div>
  );
}

const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;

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

function Empty() {
  return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: ROW - 14, marginTop: 14, fontSize: 40, fontWeight: 800 }}>Nobody on the board yet</div>;
}

function daily(board: Board, page: number) {
  const day = reportedDay(board);
  const all = dailyReps(board, day);
  const rows = all.slice(page * PER_CARD, (page + 1) * PER_CARD);
  return {
    height: 112 + Math.max(1, rows.length) * ROW + 48,
    node: (
      <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
        <Header title="DAILY RECAP" right={date(day, { weekday: "short", month: "short", day: "numeric" })} gradient="linear-gradient(120deg, #0e7490, #2547c9 55%, #3b1d8f)" />
        {rows.map((r, i) => {
          const points = r.daily[day] ?? 0;
          return (
            <Row key={r.id} rank={page * PER_CARD + i + 1} name={r.name} points={signed(points)} color={points < 0 ? RED : GREEN}
              line={`${plural(r.dailyDials[day] ?? 0, "dial")} · ${plural(r.dailyCloses[day] ?? 0, "close")} · ${money(r.dailyCash[day] ?? 0)}`}
              note={dayNote(r, day)} />
          );
        })}
        {!rows.length && <Empty />}
      </div>
    ),
  };
}

function weekly(board: Board, week: Week) {
  const startsOn = board.weekly?.startsOn ?? "";
  const live = !!startsOn && week.start >= startsOn;
  const rows = week.rows.slice(0, PER_CARD);
  const names = (list: RepRow[]) => list.map((r) => r.name).join(" & ") || "Nobody";
  const bonus = (label: string, who: string, points: number) => (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 462, height: 124, background: "#241c05", border: "4px solid #facc15", borderRadius: 22, padding: "0 22px" }}>
      <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: "#ffdd55" }}>{live ? `${label} +${num(points)}` : label}</div>
      <div style={{ display: "flex", fontSize: 50, fontWeight: 800 }}>{who}</div>
    </div>
  );
  return {
    height: 112 + 138 + Math.max(1, rows.length) * ROW + 48,
    node: (
      <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
        <Header title="TOP 3 THIS WEEK" right={`${short(week.start)} to ${short(week.end)}`} gradient="linear-gradient(120deg, #92400e, #b45309 50%, #7c2d12)" />
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14 }}>
          {bonus("MOST POINTS", names(week.points), board.points.weeklyTopPoints)}
          {bonus("MOST CASH", names(week.cash), board.points.weeklyTopCash)}
        </div>
        {rows.map((r, i) => (
          <Row key={r.id} rank={i + 1} name={r.name} points={num(r.points)} color={r.points < 0 ? RED : GREEN}
            line={`${money(r.cash)} · ${plural(r.lowCloses + r.highCloses, "close")} · ${plural(r.dials, "dial")}`} />
        ))}
        {!rows.length && <Empty />}
      </div>
    ),
  };
}

/** Just the people: everybody's month. */
function monthly(board: Board, page: number) {
  const rows = board.reps.slice(page * PER_CARD, (page + 1) * PER_CARD);
  return {
    height: 112 + Math.max(1, rows.length) * ROW + 48,
    node: (
      <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
        <Header title={board.today > board.cycle.end ? "FINAL STANDINGS" : "MONTHLY BOARD"} right={date(board.cycle.start, { month: "long" })} gradient="linear-gradient(120deg, #4c1d95, #9d174d 55%, #c2410c)" />
        {rows.map((r) => (
          <Row key={r.id} rank={r.rank} name={r.name} points={num(r.points)} color={r.points < 0 ? RED : GREEN}
            line={`${money(r.cash)} · ${plural(r.lowCloses + r.highCloses, "close")} · ${plural(r.dials, "dial")}`}
            note={{ text: TIERS[r.tier].name.toUpperCase(), color: TIERS[r.tier].color }} />
        ))}
        {!rows.length && <Empty />}
      </div>
    ),
  };
}

export async function lobbyCard(kind: CardKind, board: Board, week: Week | null, page = 0): Promise<ImageResponse> {
  if (kind === "weekly" && !week) throw new Error("The weekly card needs a week");
  const { node, height } = kind === "daily" ? daily(board, page) : kind === "weekly" ? weekly(board, week!) : monthly(board, page);
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#0a0e16", color: WHITE, fontFamily: "Jakarta", fontWeight: 800, padding: 24 }}>{node}</div>,
    { width: WIDTH, height, fonts: await loadFonts() }
  );
}
