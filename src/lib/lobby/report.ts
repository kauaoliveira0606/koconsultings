/** The morning Discord post: month standings, yesterday, and 7-day blocks. No lead names. */
import { QUARTER_PRIZE, QUARTER_WINNERS, TIERS, type Board } from "./rules";
import { addDays } from "./score";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => `${n < 0 ? "" : "+"}${num(n)}`;
const short = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const MEDALS = ["🥇", "🥈", "🥉"];

export function morningReport(board: Board, link: string): string {
  const yesterday = addDays(board.today, -1);
  const day = yesterday < board.cycle.start ? board.today : yesterday > board.cycle.end ? board.cycle.end : yesterday;
  const over = board.today > board.cycle.end;
  const left = Math.round((Date.parse(board.cycle.end) - Date.parse(board.today)) / 86400000) + 1;
  const out: string[] = [
    `🏆 **REMOTE SALES HQ RANKED LOBBY** · ${short(board.cycle.start)} to ${short(board.cycle.end)}`,
    over ? "**Cycle over. Final standings.**" : `⏳ ${left} day${left === 1 ? "" : "s"} left in the cycle`,
    "",
    "__**Monthly leaderboard**__",
  ];
  if (!board.reps.length) out.push("Nobody on the board yet. First dial takes #1.");
  for (const r of board.reps) {
    const tier = TIERS[r.tier];
    out.push(
      `${MEDALS[r.rank - 1] ?? `${r.rank}.`} **${r.name}** · **${num(r.points)} pts** · ${tier.emblem} ${tier.name}${r.tier === TIERS.length - 1 ? " · ⭐ A-PLAYER (first pick of fresh leads)" : ""}`,
      `   ${money(r.cash)} cash · ${num(r.dials)} dials · ${r.connections} connects · ${r.speedWins} speed wins · ${r.booked} booked · ${r.showed} showed · ${r.lowCloses + r.highCloses} closes · 🔥 ${r.streak} day streak`
    );
    if (r.flags.length) out.push(`   🚩 ${r.flags.length} lost deal${r.flags.length === 1 ? "" : "s"} closed out with under 3 dials`);
  }
  out.push("", `__**Day by day: ${short(day)}**__`);
  for (const r of [...board.reps].sort((a, b) => (b.daily[day] ?? 0) - (a.daily[day] ?? 0))) {
    const last7 = [6, 5, 4, 3, 2, 1, 0].map((n) => addDays(day, -n)).filter((d) => d >= board.cycle.start);
    const v = r.lastVerdict?.day === day ? r.lastVerdict.verdict : null;
    out.push(`**${r.name}**: ${signed(r.daily[day] ?? 0)} pts · ${num(r.dailyDials[day] ?? 0)} dials (150 = +${board.points.dials150}, 300 = +${board.points.dials300}) · trend ${last7.map((d) => num(r.daily[d] ?? 0)).join(" → ")}`);
    const lost = r.deductions.filter((d) => d.day === day);
    if (lost.length) {
      const count = (start: string) => lost.filter((d) => d.what.startsWith(start)).length;
      const parts = [
        count("No EOD") ? "no EOD by 3 AM" : "",
        count("EOD filed late") ? "EOD filed late" : "",
        count("Missing") + count("Post-call") ? `${count("Missing") + count("Post-call")} missed or late post-call note(s)` : "",
        count("Closed") ? `${count("Closed")} closed lead(s) not marked won in GHL` : "",
      ].filter(Boolean);
      out.push(`   ➖ -${num(lost.reduce((sum, d) => sum + d.points, 0))} pts: ${parts.join(", ")}`);
    }
    if (v) out.push(v.ok ? "   ✅ EOD + CRM clean" : `   ❌ No EOD/CRM points: ${v.missing.join(", ")}`);
  }
  out.push("", "__**Week by week (Sunday to Saturday)**__");
  for (const w of board.weeks) {
    const line = [...board.reps]
      .sort((a, b) => (w.points[b.id] ?? 0) - (w.points[a.id] ?? 0))
      .map((r) => `${r.name} ${num(w.points[r.id] ?? 0)}`)
      .join(" · ");
    out.push(`**${w.label}** (${short(w.start)} to ${short(w.end)}): ${line || "no points yet"}`);
  }
  out.push("");
  if (board.weekly) {
    const w = board.weekly.current;
    const who = (l: { names: string[]; value: number } | null | undefined, cash: boolean) =>
      !w ? (board.weekly!.startsOn ? `starts the week of ${short(board.weekly!.startsOn)}` : "start date to be announced")
        : l ? `leading: ${l.names.join(" & ")} (${cash ? money(l.value) : `${num(l.value)} pts`})` : "no leader yet";
    out.push(`⚡ **Weekly bonus +${num(board.points.weeklyTopPoints)}** (most points): ${who(w?.points, false)}`);
    out.push(`💵 **Weekly bonus +${num(board.points.weeklyTopCash)}** (most cash): ${who(w?.cash, true)}`);
  }
  if (board.spiff) {
    const leader = board.reps.find((r) => r.id === board.spiff!.leaderId);
    out.push(`🎯 **Weekly spiff:** ${board.spiff.text}${leader ? ` · leading: ${leader.name}` : ""}`);
  }
  if (board.unattributed.length) out.push(`⚠️ ${board.unattributed.length} Airtable close(s) or payment(s) not matched to a rep, so nobody is getting the points. Admin: fix the rep name.`);
  const q = board.quarter;
  if (q) {
    const days = Math.max(0, Math.round((Date.parse(q.end) - Date.parse(board.today)) / 86400000) + 1);
    out.push("", `🌴 __**Quarter ${q.number} reward: ${QUARTER_PRIZE}**__ (${short(q.start)} to ${short(q.end)})`);
    out.push(days ? `✈️ ${days} day${days === 1 ? "" : "s"} left · the top rep flies · 2nd seat TBD` : "✈️ Quarter over. Here is who flies.");
    q.standings.slice(0, 5).forEach((r, i) => out.push(`${i < QUARTER_WINNERS ? "🎟️" : "▫️"} ${i + 1}. ${r.name}: ${num(r.points)} pts`));
  }
  out.push("", `📺 Live board: ${link}`);
  return out.join("\n");
}

export function lobbyLink(): string {
  return `https://www.koconsultings.com/ranked-lobby?k=${process.env.AARON_LOBBY_KEY ?? ""}`;
}
