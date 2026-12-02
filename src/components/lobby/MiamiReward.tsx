"use client";

/** The quarter's prize: a Miami sunset banner with the countdown and who is on the plane right now. */
import { QUARTER_PRIZE, QUARTER_WINNERS, type Board } from "@/lib/lobby/rules";
import { Countdown } from "./RankedLobby";
import s from "./miami.module.css";

const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function Palm({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 120 200" aria-hidden="true" fill="currentColor">
      <path d="M56 200c2-52 1-92 8-126l8 2c-5 36-3 76 1 124z" />
      <path d="M68 76C50 52 24 50 4 66c22-4 40 0 56 14zM68 76C60 44 36 28 10 30c24 8 40 24 50 48zM68 76c4-34 24-54 52-58-22 14-34 34-44 60zM68 76c20-22 40-24 52-12-18-2-32 4-48 18zM68 76c18 2 32 18 34 42-10-18-24-28-40-34zM68 76C48 80 36 96 34 120c10-20 22-30 38-38z" />
    </svg>
  );
}

export function MiamiReward({ quarter, text, compact }: { quarter: NonNullable<Board["quarter"]>; text: string; compact?: boolean }) {
  const seats = Array.from({ length: QUARTER_WINNERS }, (_, i) => quarter.standings[i]);
  const chasing = quarter.standings.slice(QUARTER_WINNERS);
  return (
    <section className={`${s.miami} ${compact ? s.compact : ""}`}>
      <div className={s.sun} aria-hidden="true" />
      <div className={s.sea} aria-hidden="true" />
      <Palm className={`${s.palm} ${s.left}`} />
      <Palm className={`${s.palm} ${s.right}`} />
      <div className={s.body}>
        <div className={s.eyebrow}>Quarter {quarter.number} reward · {short(quarter.start)} to {short(quarter.end)}</div>
        <div className={s.city}>MIAMI</div>
        <div className={s.prize}>✈️ {QUARTER_PRIZE}</div>
        <div className={s.text}>{text}</div>
        <div className={s.clock}>
          <div className={s.clockLabel}>Wheels up in</div>
          <Countdown end={quarter.end} />
        </div>
        <div className={s.seats}>
          {seats.map((r, i) => (
            <div key={i} className={s.pass}>
              <div className={s.passTop}><span>BOARDING PASS</span><span>SEAT {i + 1}</span></div>
              <div className={s.who}>{r?.name ?? "Open seat"}</div>
              <div className={s.pts}>{r ? `${r.points.toLocaleString("en-US")} pts this quarter` : "Up for grabs"}</div>
            </div>
          ))}
          <div className={s.pass}>
            <div className={s.passTop}><span>BOARDING PASS</span><span>SEAT {QUARTER_WINNERS + 1}</span></div>
            <div className={s.who}>TBD</div>
            <div className={s.pts}>To be disclosed</div>
          </div>
        </div>
        {chasing.length > 0 && (
          <div className={s.chasing}>Chasing a seat: {chasing.map((r) => `${r.name} (${r.points.toLocaleString("en-US")})`).join(" · ")}</div>
        )}
      </div>
    </section>
  );
}
