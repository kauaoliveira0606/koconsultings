/** The Discord image cards. Satori draws these: flexbox only, every element with several children needs display flex. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import { TIERS, type Board, type RepRow } from "./rules";
import { addDays } from "./score";

export type CardKind = "daily" | "weekly" | "monthly";
export type Week = { start: string; end: string; rows: RepRow[]; points: RepRow[]; cash: RepRow[] };

const WIDTH = 1200;
const MAX_ROWS = 8;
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

function Rank({ n }: { n: number }) {
  const color = MEDAL[n - 1];
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 68, height: 68, borderRadius: 34, background: color ?? "#26304d", color: color ? "#000000" : WHITE, fontSize: 34, fontWeight: 800, marginRight: 24 }}>
      {String(n)}
    </div>
  );
}

function Tier({ index }: { index: number }) {
  const t = TIERS[index];
  return (
    <div style={{ display: "flex", border: `3px solid ${t.color}`, color: t.color, borderRadius: 30, padding: "2px 18px", fontSize: 21, fontWeight: 800, marginLeft: 18 }}>
      {t.name.toUpperCase()}
    </div>
  );
}

function Stat({ label, value, color = WHITE }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", marginRight: 42 }}>
      <div style={{ display: "flex", fontSize: 18, fontWeight: 700, letterSpacing: 2 }}>{label}</div>
      <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color }}>{value}</div>
    </div>
  );
}

function Panel({ rank, children }: { rank: number; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", background: "#131a2c", borderRadius: 26, border: `3px solid ${MEDAL[rank - 1] ?? "#2b3654"}`, padding: "24px 30px", marginTop: 20 }}>
      {children}
    </div>
  );
}

function Top({ rank, name, tier, big, bigColor, caption }: { rank: number; name: string; tier: number; big: string; bigColor: string; caption: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <Rank n={rank} />
        <div style={{ display: "flex", fontSize: 46, fontWeight: 800 }}>{name}</div>
        <Tier index={tier} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
        <div style={{ display: "flex", fontSize: 62, fontWeight: 800, color: bigColor, lineHeight: 1 }}>{big}</div>
        <div style={{ display: "flex", fontSize: 19, fontWeight: 700, letterSpacing: 2 }}>{caption}</div>
      </div>
    </div>
  );
}

function Note({ color, children }: { color: string; children: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", marginTop: 12 }}>
      <div style={{ display: "flex", width: 14, height: 14, borderRadius: 7, background: color, marginRight: 14 }} />
      <div style={{ display: "flex", fontSize: 24, fontWeight: 700, color, maxWidth: 1020 }}>{children}</div>
    </div>
  );
}

function Header({ title, subtitle, gradient, pill }: { title: string; subtitle: string; gradient: string; pill: [string, string] | null }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderRadius: 30, background: gradient, padding: "34px 40px" }}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 22, fontWeight: 800, letterSpacing: 5 }}>REMOTE SALES HQ · RANKED LOBBY</div>
        <div style={{ display: "flex", fontSize: 66, fontWeight: 800, lineHeight: 1.1 }}>{title}</div>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>{subtitle}</div>
      </div>
      {pill && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", background: "rgba(0,0,0,0.4)", borderRadius: 24, padding: "16px 30px" }}>
          <div style={{ display: "flex", fontSize: 66, fontWeight: 800, lineHeight: 1 }}>{pill[0]}</div>
          <div style={{ display: "flex", fontSize: 19, fontWeight: 800, letterSpacing: 3, marginTop: 6 }}>{pill[1]}</div>
        </div>
      )}
    </div>
  );
}

const daysLeft = (board: Board) => (board.quarter ? Math.max(0, Math.round((Date.parse(board.quarter.end) - Date.parse(board.today)) / 86400000) + 1) : 0);

/** Why points came off that day, without naming leads. */
function lostLine(r: RepRow, day: string): string {
  const lost = r.deductions.filter((d) => d.day === day);
  if (!lost.length) return "";
  const count = (start: string) => lost.filter((d) => d.what.startsWith(start)).length;
  const notes = count("Missing") + count("Post-call");
  const why = [
    count("No EOD") ? "no EOD by 3 AM" : "",
    count("EOD filed late") ? "EOD filed late" : "",
    notes ? `${notes} missed or late post-call note${notes === 1 ? "" : "s"}` : "",
    count("Closed") ? `${count("Closed")} close${count("Closed") === 1 ? "" : "s"} not marked won in GHL` : "",
  ].filter(Boolean);
  return `-${num(lost.reduce((s, d) => s + d.points, 0))} pts: ${why.join(", ")}`;
}

function daily(board: Board, day: string) {
  const rows = [...board.reps].sort((a, b) => (b.daily[day] ?? 0) - (a.daily[day] ?? 0)).slice(0, MAX_ROWS);
  let height = 330;
  const body = rows.map((r, i) => {
    const lost = lostLine(r, day);
    const verdict = r.lastVerdict?.day === day ? r.lastVerdict.verdict : null;
    const next = TIERS[r.tier + 1];
    const progress = next ? Math.max(2, Math.min(100, ((r.points - TIERS[r.tier].min) / (next.min - TIERS[r.tier].min)) * 100)) : 100;
    const points = r.daily[day] ?? 0;
    height += 290 + (lost ? 44 : 0) + (verdict ? (verdict.ok || verdict.missing.join(", ").length < 75 ? 44 : 76) : 0);
    return (
      <Panel key={r.id} rank={i + 1}>
        <Top rank={i + 1} name={r.name} tier={r.tier} big={signed(points)} bigColor={points < 0 ? RED : GREEN} caption="POINTS THAT DAY" />
        <div style={{ display: "flex", marginTop: 16 }}>
          <Stat label="DIALS" value={num(r.dailyDials[day] ?? 0)} />
          <Stat label="CLOSES" value={num(r.dailyCloses[day] ?? 0)} />
          <Stat label="CASH" value={money(r.dailyCash[day] ?? 0)} color={GREEN} />
        </div>
        <div style={{ display: "flex", width: "100%", height: 16, background: "#26304d", borderRadius: 8, marginTop: 16 }}>
          <div style={{ display: "flex", width: `${progress}%`, height: 16, background: TIERS[r.tier].color, borderRadius: 8 }} />
        </div>
        <div style={{ display: "flex", fontSize: 21, fontWeight: 700, marginTop: 8 }}>
          {next ? `${num(next.min - r.points)} pts to ${next.name}` : "Top tier: A-Player"}
        </div>
        {lost ? <Note color={RED}>{lost}</Note> : null}
        {verdict ? <Note color={verdict.ok ? GREEN : "#ffc857"}>{verdict.ok ? "EOD and CRM clean" : `CRM points missed: ${verdict.missing.join(", ")}`}</Note> : null}
      </Panel>
    );
  });
  const pill: [string, string] | null = board.quarter ? [String(daysLeft(board)), "DAYS TO MIAMI"] : null;
  return {
    height: Math.max(height, 520),
    node: (
      <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
        <Header title="DAILY RECAP" subtitle={date(day, { weekday: "long", month: "long", day: "numeric" })} gradient="linear-gradient(120deg, #0e7490, #2547c9 55%, #3b1d8f)" pill={pill} />
        {body}
        {!rows.length && <Panel rank={9}><div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>No activity yet. First dial takes #1.</div></Panel>}
      </div>
    ),
  };
}

function Bonus({ label, names, value, points, live }: { label: string; names: string; value: string; points: number; live: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 548, background: "#241c05", border: "3px solid #facc15", borderRadius: 26, padding: "22px 28px" }}>
      <div style={{ display: "flex", fontSize: 21, fontWeight: 800, letterSpacing: 3, color: "#ffdd55" }}>{label}</div>
      <div style={{ display: "flex", fontSize: 48, fontWeight: 800 }}>{names}</div>
      <div style={{ display: "flex", fontSize: 27, fontWeight: 700 }}>{value}</div>
      <div style={{ display: "flex", fontSize: 24, fontWeight: 800, color: "#ffdd55", marginTop: 8 }}>{live ? `+${num(points)} BONUS PTS` : `+${num(points)} bonus not started yet`}</div>
    </div>
  );
}

function weekly(board: Board, week: Week) {
  const startsOn = board.weekly?.startsOn ?? "";
  const live = !!startsOn && week.start >= startsOn;
  const rows = week.rows.slice(0, MAX_ROWS);
  const names = (list: RepRow[]) => list.map((r) => r.name).join(" & ") || "Nobody";
  return {
    height: 560 + Math.max(1, rows.length) * 220,
    node: (
      <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
        <Header title="WEEK IN REVIEW" subtitle={`Sunday ${short(week.start)} to Saturday ${short(week.end)}`} gradient="linear-gradient(120deg, #92400e, #b45309 50%, #7c2d12)" pill={null} />
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 20 }}>
          <Bonus label="MOST POINTS" names={names(week.points)} value={`${num(week.points[0]?.points ?? 0)} pts`} points={board.points.weeklyTopPoints} live={live} />
          <Bonus label="MOST CASH" names={names(week.cash)} value={`${money(week.cash[0]?.cash ?? 0)} collected`} points={board.points.weeklyTopCash} live={live} />
        </div>
        {rows.map((r, i) => {
          const month = board.reps.find((x) => x.id === r.id);
          return (
            <Panel key={r.id} rank={i + 1}>
              <Top rank={i + 1} name={r.name} tier={month?.tier ?? r.tier} big={num(r.points)} bigColor={r.points < 0 ? RED : GREEN} caption="POINTS THIS WEEK" />
              <div style={{ display: "flex", marginTop: 14 }}>
                <Stat label="CASH" value={money(r.cash)} color={GREEN} />
                <Stat label="CLOSES" value={num(r.lowCloses + r.highCloses)} />
                <Stat label="DIALS" value={num(r.dials)} />
                <Stat label="BOOKED" value={num(r.booked)} />
                <Stat label="SHOWED" value={num(r.showed)} />
              </div>
            </Panel>
          );
        })}
      </div>
    ),
  };
}

function monthly(board: Board) {
  const rows = board.reps.slice(0, MAX_ROWS);
  const quarter = board.quarter;
  const leader = quarter?.standings[0];
  const over = board.today > board.cycle.end;
  const seat = (label: string, who: string, line: string) => (
    <div style={{ display: "flex", flexDirection: "column", width: 500, background: WHITE, color: "#000000", borderRadius: 22, padding: "18px 26px" }}>
      <div style={{ display: "flex", fontSize: 19, fontWeight: 800, letterSpacing: 3, color: "#a3155e" }}>{label}</div>
      <div style={{ display: "flex", fontSize: 44, fontWeight: 800 }}>{who}</div>
      <div style={{ display: "flex", fontSize: 23, fontWeight: 700 }}>{line}</div>
    </div>
  );
  return {
    height: 330 + Math.max(1, rows.length) * 220 + (quarter ? 400 : 0),
    node: (
      <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
        <Header title={over ? "FINAL STANDINGS" : "MONTHLY BOARD"} subtitle={date(board.cycle.start, { month: "long", year: "numeric" })} gradient="linear-gradient(120deg, #4c1d95, #9d174d 55%, #c2410c)" pill={null} />
        {rows.map((r) => (
          <Panel key={r.id} rank={r.rank}>
            <Top rank={r.rank} name={r.name} tier={r.tier} big={num(r.points)} bigColor={r.points < 0 ? RED : GREEN} caption="POINTS THIS MONTH" />
            <div style={{ display: "flex", marginTop: 14 }}>
              <Stat label="CASH" value={money(r.cash)} color={GREEN} />
              <Stat label="CLOSES" value={num(r.lowCloses + r.highCloses)} />
              <Stat label="DIALS" value={num(r.dials)} />
              <Stat label="BOOKED" value={num(r.booked)} />
              <Stat label="DEDUCTED" value={num(r.deductions.reduce((s, d) => s + d.points, 0))} color={r.deductions.length ? RED : WHITE} />
            </div>
          </Panel>
        ))}
        {quarter && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 20, borderRadius: 30, background: "linear-gradient(180deg, #2a0f55, #c42a78 70%, #ff8a5c)", padding: "24px 30px 30px" }}>
            <div style={{ display: "flex", fontSize: 22, fontWeight: 800, letterSpacing: 5 }}>{`QUARTER ${quarter.number} REWARD · ${daysLeft(board)} DAYS LEFT`}</div>
            <div style={{ display: "flex", fontSize: 108, fontWeight: 800, lineHeight: 1.1, color: "#ffe29a" }}>MIAMI</div>
            <div style={{ display: "flex", fontSize: 28, fontWeight: 800 }}>All-expenses-paid trip</div>
            <div style={{ display: "flex", width: "100%", justifyContent: "space-between", marginTop: 18 }}>
              {seat("SEAT 1", leader?.name ?? "Open", leader ? `${num(leader.points)} pts this quarter` : "Up for grabs")}
              {seat("SEAT 2", "TBD", "To be disclosed")}
            </div>
          </div>
        )}
      </div>
    ),
  };
}

export async function lobbyCard(kind: CardKind, board: Board, week: Week | null): Promise<ImageResponse> {
  const yesterday = addDays(board.today, -1);
  const day = yesterday < board.cycle.start ? board.today : yesterday > board.cycle.end ? board.cycle.end : yesterday;
  if (kind === "weekly" && !week) throw new Error("The weekly card needs a week");
  const { node, height } = kind === "daily" ? daily(board, day) : kind === "weekly" ? weekly(board, week!) : monthly(board);
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#0a0e16", color: WHITE, fontFamily: "Jakarta", fontWeight: 500, padding: 30 }}>{node}</div>,
    { width: WIDTH, height, fonts: await loadFonts() }
  );
}
