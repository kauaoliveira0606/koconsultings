"use client";

import { useEffect, useState } from "react";
import { CLAIM_DAYS, CONNECTED_SECONDS, LATE_REFUND, MIN_DIALS_BEFORE_LOST, TIERS, type Board, type RepRow } from "@/lib/lobby/rules";
import { MiamiReward } from "./MiamiReward";
import s from "./lobby.module.css";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => `${n < 0 ? "" : "+"}${num(n)}`;
const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const FRAME = ["gold", "silver", "bronze"] as const;

/** Midnight Eastern after the cycle's last day, as a timestamp. */
function cycleEndsAt(end: string): number {
  const noon = new Date(`${end}T12:00:00Z`);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(noon));
  return noon.getTime() + (24 - hour) * 3600_000;
}

export function Countdown({ end }: { end: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const left = now === null ? null : Math.max(0, Math.floor((cycleEndsAt(end) - now) / 1000));
  const parts: [string, number][] = [["DAYS", 86400], ["HRS", 3600], ["MIN", 60], ["SEC", 1]];
  return (
    <div className={s.countdown}>
      {parts.map(([label, size], i) => (
        <div className={s.box} key={label}>
          <b>{left === null ? "--" : Math.floor(i ? (left % parts[i - 1][1]) / size : left / size)}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

/** The student portal's orbit rank card: one ring per tier, the dot is the rep. */
function Orbit({ rep }: { rep: RepRow }) {
  const radii = [48, 76, 104, 132];
  const tier = TIERS[rep.tier];
  const next = TIERS[rep.tier + 1];
  const progress = next ? Math.max(0, (rep.points - tier.min) / (next.min - tier.min)) : 1;
  const angle = ((-90 + Math.min(1, progress) * 340) * Math.PI) / 180;
  const r = radii[rep.tier];
  return (
    <div style={{ textAlign: "center" }}>
      <svg width="100%" viewBox="0 0 290 290" style={{ maxWidth: 290, display: "block", margin: "0 auto" }} role="img" aria-label={`${rep.name} is ${tier.name}`}>
        {TIERS.map((t, i) => (
          <circle key={t.name} cx="145" cy="145" r={radii[i]} fill="none" stroke={t.color} strokeWidth={i <= rep.tier ? 2.5 : 1.5}
            opacity={i <= rep.tier ? 0.9 : 0.18} strokeDasharray={i <= rep.tier ? undefined : "4,5"} />
        ))}
        <circle cx="145" cy="145" r="16" fill="#fbbf24" />
        <circle cx={145 + r * Math.cos(angle)} cy={145 + r * Math.sin(angle)} r={8 + rep.tier * 2} fill={tier.color}>
          <animate attributeName="opacity" values="1;.55;1" dur="2.4s" repeatCount="indefinite" />
        </circle>
      </svg>
      <div style={{ color: tier.color, fontWeight: 800, fontSize: "1.25em" }}>{tier.emblem} {tier.name}</div>
      <div className={s.sub}>{next ? `${num(next.min - rep.points)} pts to ${next.name}` : "A-Player: better lead routing and first pick of fresh leads"}</div>
    </div>
  );
}

/** Confetti when a rep shows up in a higher tier than this screen last saw. */
function useTierUps(board: Board | null) {
  const [burst, setBurst] = useState<{ id: number; names: string[] } | null>(null);
  useEffect(() => {
    if (!board) return;
    const key = `lobby-tiers-${board.cycle.start}`;
    let seen: Record<string, number> = {};
    try {
      seen = JSON.parse(localStorage.getItem(key) ?? "{}");
    } catch {}
    const up = board.reps.filter((r) => r.tier > (seen[r.id] ?? 0));
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(board.reps.map((r) => [r.id, r.tier]))));
    if (!up.length) return;
    const show = setTimeout(() => setBurst({ id: Date.now(), names: up.map((r) => `${r.name} hit ${TIERS[r.tier].name}`) }), 0);
    const hide = setTimeout(() => setBurst(null), 5000);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [board]);
  return burst;
}

export function RankedLobby({
  board,
  variant,
  onClaim,
}: {
  board: Board;
  variant: "page" | "tv" | "panel";
  onClaim?: (opportunityId: string, repId: string) => Promise<string | null>;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [claimer, setClaimer] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const burst = useTierUps(board);
  const tv = variant === "tv";
  const rep = board.reps.find((r) => r.id === picked) ?? board.reps[0];
  const week = board.weeks.at(-1);
  const days = rep ? [...new Set([...Object.keys(rep.daily), ...Object.keys(rep.dailyDials ?? {})])].sort().slice(-7) : [];
  const spiffLeader = board.reps.find((r) => r.id === board.spiff?.leaderId);
  const p = board.points;
  const ways: [string, string, string][] = [
    [`+${p.cashPoints} / $${p.cashStep}`, "Cash collected. The big multiplier.", "#f43f5e"],
    [`+${p.highTicketClose}`, "High ticket close", "#eab308"],
    [`+${p.revivedClose}`, "Revived Lead Close (7+ days quiet, then dialed and closed)", "#38bdf8"],
    [`+${p.compliance} / day`, "EOD + post-call notes on time, every lead noted, dispositioned and owned", "#a855f7"],
    [`+${p.showed}`, "A call you booked shows", "#22c55e"],
    [`+${p.speedToLead}`, "First dial within 5 minutes of the lead hitting the CRM", "#22d3ee"],
    [`+${p.booked}`, "High ticket call booked", "#22c55e"],
    [`+${p.reopen}`, "Reopen spiff: revive a cold deal", "#38bdf8"],
    [`+${p.lowTicketClose}`, "Low ticket close", "#eab308"],
    [`+${p.connected}`, `Connected conversation (${CONNECTED_SECONDS}s+)`, "#f59e0b"],
    [`+${p.dials150}`, "150 dials in a day", "#f59e0b"],
    [`+${p.dials300}`, "300 dials in a day", "#f97316"],
  ];
  // Smallest reward first (user, 2026-12-02). The badge text starts with its point value.
  ways.sort((a, b) => parseInt(a[0].slice(1), 10) - parseInt(b[0].slice(1), 10));

  async function claim(id: string) {
    if (!onClaim) return;
    if (!claimer) return setNote("Pick your name first.");
    setBusy(id);
    setNote((await onClaim(id, claimer)) ?? `Claimed. Dial it and get it booked or closed within ${CLAIM_DAYS} days.`);
    setBusy("");
  }

  return (
    <div className={`${s.root} ${variant === "panel" ? s.flat : s.full} ${tv ? s.tv : ""}`}>
      {burst && (
        <>
          {Array.from({ length: 90 }, (_, i) => (
            <i key={`${burst.id}-${i}`} className={s.confetti}
              style={{ left: `${(i * 37) % 100}%`, background: ["#22d3ee", "#22c55e", "#eab308", "#f43f5e", "#a855f7"][i % 5], animationDelay: `${(i % 15) / 10}s` }} />
          ))}
          <div className={`${s.card} ${s.spiff}`}><b>🎉 {burst.names.join(" · ")}</b></div>
        </>
      )}

      <div className={s.head}>
        <div>
          <div className={s.eyebrow}>Remote Sales HQ</div>
          <div className={s.title}>Ranked Lobby</div>
          <div className={s.sub}>
            {short(board.cycle.start)} to {short(board.cycle.end)} · updated {new Date(board.updatedAt).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET
          </div>
        </div>
        <div>
          <div className={s.countLabel}>Monthly board resets in</div>
          <Countdown end={board.cycle.end} />
        </div>
      </div>

      {board.quarter && <MiamiReward quarter={board.quarter} text={board.rewardText} compact={tv} />}

      {board.unattributed.length > 0 && (
        <div className={`${s.card} ${s.alert}`}>
          <b>⚠️ {board.unattributed.length} Airtable close(s) or payment(s) not matched to a rep. Nobody is getting these points.</b>
          <div className={s.sub}>Fix the rep name on the form, or add it under name matching: {board.unattributed.map((u) => `${u.name} (${u.stage}${u.cash ? `, ${money(u.cash)}` : ""})`).join(" · ")}</div>
        </div>
      )}

      {board.spiff && (
        <div className={`${s.card} ${s.spiff}`}>
          <div className={s.label}>🎯 This week&apos;s spiff</div>
          <b>{board.spiff.text}</b>
          {spiffLeader && <span> · leading: <b>{spiffLeader.name}</b> ({board.spiff.metric === "cash" ? money(board.spiff.value) : num(board.spiff.value)})</span>}
        </div>
      )}

      {!board.reps.length && <div className={s.card}>Nobody on the board yet this cycle. The first dial takes #1.</div>}
      {board.reps.map((r) => {
        const tier = TIERS[r.tier];
        const frame = FRAME[r.rank - 1] ? s[FRAME[r.rank - 1]] : "";
        const stats: [string, string][] = [
          ["Cash", money(r.cash)],
          ["Dials", num(r.dials)],
          ["5-min", num(r.speedWins)],
          ["Booked", num(r.booked)],
          ["Showed", num(r.showed)],
          ["Closes", num(r.lowCloses + r.highCloses)],
        ];
        return (
          <button key={r.id} type="button" onClick={() => setPicked(r.id)} className={`${s.row} ${frame} ${rep?.id === r.id && !tv ? s.picked : ""}`}>
            <div className={s.rank}>{r.rank}</div>
            <div>
              <div className={s.name}>{r.name}</div>
              <div className={s.badges}>
                <span className={s.badge} style={{ color: tier.color }}>{tier.emblem} {tier.name}</span>
                {r.tier === TIERS.length - 1 && <span className={s.badge} style={{ color: "#fde047" }}>⭐ A-PLAYER · first pick of fresh leads</span>}
                {r.streak > 0 && <span className={s.badge} style={{ color: "#fb923c" }}>🔥 {r.streak} day EOD streak</span>}
              </div>
              {(r.deductions?.length ?? 0) > 0 && (
                <div className={s.flagText} title={r.deductions.map((d) => `${short(d.day)} -${d.points}: ${d.what}`).join("\n")}>
                  ➖ {num(r.deductions.reduce((sum, d) => sum + d.points, 0))} pts deducted
                </div>
              )}
              {r.flags.length > 0 && (
                <div className={s.flagText} title={r.flags.map((f) => `${f.deal}: ${f.dials} dial(s)`).join("\n")}>
                  🚩 {r.flags.length} lost under {MIN_DIALS_BEFORE_LOST} dials
                </div>
              )}
            </div>
            <div className={s.points}>{num(r.points)}</div>
            <div className={s.statGroup}>
              {stats.map(([label, value]) => (
                <div className={s.stat} key={label}><small>{label}</small>{value}</div>
              ))}
            </div>
          </button>
        );
      })}

      <div className={s.two} style={{ marginTop: 14 }}>
        {rep && !tv && (
          <div className={s.card}>
            <div className={s.label}>Rank card · {rep.name}</div>
            <Orbit rep={rep} />
            <div className={s.chips} style={{ marginTop: 12 }}>
              {TIERS.map((t) => <span key={t.name} className={s.badge} style={{ color: t.color }}>{t.emblem} {t.name} {num(t.min)}+</span>)}
            </div>
          </div>
        )}
        {rep && !tv && (
          <div className={s.card}>
            <div className={s.label}>Day by day · {rep.name}</div>
            <table className={s.table}>
              <tbody>
                {days.length === 0 && <tr><td>No points yet.</td></tr>}
                {[...days].reverse().map((d) => <tr key={d}><td>{short(d)}</td><td>{num(rep.dailyDials?.[d] ?? 0)} dials</td><td>{signed(rep.daily[d] ?? 0)} pts</td></tr>)}
              </tbody>
            </table>
            <div className={s.label} style={{ marginTop: 14 }}>Where the points came from</div>
            <table className={s.table}>
              <tbody>{Object.entries(rep.breakdown).sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k}><td>{k}</td><td>{num(v)}</td></tr>)}</tbody>
            </table>
            {(rep.deductions?.length ?? 0) > 0 && (
              <>
                <div className={s.label} style={{ marginTop: 14 }}>Deductions · fix these</div>
                <div style={{ maxHeight: 220, overflowY: "auto" }}>
                  {rep.deductions.map((d, i) => <div key={i} className={s.flagText}>{short(d.day)} · -{d.points} · {d.what}</div>)}
                </div>
              </>
            )}
            {rep.lastVerdict && (
              <div className={s.sub} style={{ marginTop: 10 }}>
                {rep.lastVerdict.verdict.ok ? `✅ ${short(rep.lastVerdict.day)}: EOD and CRM clean` : `❌ ${short(rep.lastVerdict.day)} did not pay: ${rep.lastVerdict.verdict.missing.join(", ")}`}
              </div>
            )}
          </div>
        )}
      </div>

      <div className={s.card}>
        <div className={s.label}>Week by week · every 7 days of the cycle</div>
        <div className={s.scroll}>
          <table className={s.table}>
            <thead><tr><th>Rep</th>{board.weeks.map((w) => <th key={w.start}>{w.label}{w === week ? " (now)" : ""}<br />{short(w.start)}</th>)}</tr></thead>
            <tbody>{board.reps.map((r) => <tr key={r.id}><td>{r.name}</td>{board.weeks.map((w) => <td key={w.start}>{num(w.points[r.id] ?? 0)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </div>

      {!tv && (
        <>
          <div className={s.card}>
            <div className={s.label}>🧊 Cold deals · claim one, revive it, get +{p.reopen}, and +{p.revivedClose} if it closes after 7+ days quiet</div>
            {onClaim && (
              <select className={s.input} style={{ maxWidth: 260, marginBottom: 10 }} value={claimer} onChange={(e) => setClaimer(e.target.value)} aria-label="Your name">
                <option value="">I am...</option>
                {board.reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            )}
            {note && <div className={s.sub} style={{ marginBottom: 8 }}>{note}</div>}
            {board.cold.length === 0 ? (
              <div className={s.sub}>No cold deals right now.</div>
            ) : (
              <div className={s.scroll} style={{ maxHeight: 420, overflowY: "auto" }}>
                <table className={`${s.table} ${s.cold}`}>
                  <thead><tr><th>Deal</th><th>Where</th><th>Was with</th><th>Dials</th><th>Quiet for</th><th /></tr></thead>
                  <tbody>
                    {board.cold.map((c) => (
                      <tr key={c.id}>
                        <td>{c.name}</td><td data-label="Where">{c.stage}</td><td data-label="Was with">{c.owner}</td><td data-label="Dials">{c.dials}</td>
                        <td data-label="Quiet for">{c.lastDialDays === null ? "never dialed" : `${c.lastDialDays}d`}</td>
                        <td>{c.claim ? <span className={s.sub}>{c.claim.rep} · until {short(c.claim.expires.slice(0, 10))}</span> : onClaim && <button type="button" className={s.btn} disabled={busy === c.id} onClick={() => claim(c.id)}>Claim</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className={s.card}>
            <div className={s.label}>How to earn points</div>
            <div className={s.earn}>
              {ways.map(([pts, what, color]) => <div key={what} className={s.way} style={{ ["--c" as string]: color }}><b>{pts}</b><div>{what}</div></div>)}
            </div>
            <div className={s.label} style={{ marginTop: 16 }}>How to lose points · everything is due by 3 AM Eastern</div>
            <div className={s.earn}>
              {([[p.missedEod, "Missed or late EOD"], [p.missedNote, "Each missed or late post-call note"], [p.crmNotUpdated, "Each closed lead not marked won in GoHighLevel"]] as const).map(([pts, what]) => (
                <div key={what} className={s.way} style={{ ["--c" as string]: "#ef4444" }}><b>-{pts}</b><div>{what}</div></div>
              ))}
            </div>
            <div className={s.sub} style={{ marginTop: 10 }}>♻️ File a missed EOD or post-call note late and you get {Math.round(LATE_REFUND * 100)}% of those points back.</div>
            <div className={s.sub} style={{ marginTop: 6 }}>🚩 Closing out a lead as lost with under {MIN_DIALS_BEFORE_LOST} dials puts a red flag on your row.</div>
          </div>
        </>
      )}
    </div>
  );
}
