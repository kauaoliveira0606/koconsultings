"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import type { Metrics, TrackerResponse } from "@/lib/affiliate-tracker";

/* ------------------------------------------------------------------ brand */

const RED = "#DC2626";
const RED_LIGHT = "#EF4444";

const CLIENT_STYLE: Record<string, { color: string; logo: string }> = {
  "ad-ventur": { color: "#F97316", logo: "/brand/bronson-logo.png" },
  setterhq: { color: "#60A5FA", logo: "/brand/aaron-logo.png" },
};
const BRAND_COLOR: Record<string, string> = { base44: "#F472B6", wix: "#FACC15", gohighlevel: "#34D399" };
const ATTRIBUTION_GOAL = 0.9;

function KoGrowthMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="16" fill={RED} />
      <rect x="15" y="14" width="8" height="36" fill="#fff" />
      <path d="M23 35 41 50" stroke="#fff" strokeWidth="8" />
      <path d="M23 33 40 20" stroke="#fff" strokeWidth="8" />
      <path d="M33 13h17v17z" fill="#fff" />
    </svg>
  );
}

/* ------------------------------------------------------------------ dates */

type Preset = "today" | "yesterday" | "week" | "month" | "last_month" | "year" | "all" | "day" | "custom";
const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "year", label: "This Year" },
  { key: "all", label: "All Time" },
  { key: "day", label: "Pick a Day" },
  { key: "custom", label: "Custom" },
];

type Range = { start: string | null; end: string | null };

function resolve(preset: Preset, day: string, cStart: string, cEnd: string): Range {
  const today = easternDateString();
  switch (preset) {
    case "today":
      return { start: today, end: today };
    case "yesterday": {
      const y = addDaysToDateString(today, -1);
      return { start: y, end: y };
    }
    case "day":
      return { start: day || today, end: day || today };
    case "week": {
      // Monday to today, like the portal's weekly payouts.
      const dow = new Date(today + "T12:00:00Z").getUTCDay();
      return { start: addDaysToDateString(today, -((dow + 6) % 7)), end: today };
    }
    case "month":
      return { start: today.slice(0, 8) + "01", end: today };
    case "year":
      return { start: today.slice(0, 5) + "01-01", end: today };
    case "last_month": {
      const lastPrev = addDaysToDateString(today.slice(0, 8) + "01", -1);
      return { start: lastPrev.slice(0, 8) + "01", end: lastPrev };
    }
    case "custom":
      return cStart && cEnd ? { start: cStart <= cEnd ? cStart : cEnd, end: cStart <= cEnd ? cEnd : cStart } : { start: null, end: null };
    default:
      return { start: null, end: null };
  }
}

/** The same number of days right before the range ("vs previous period"). */
function previous(r: Range): Range | null {
  if (!r.start || !r.end) return null;
  const days = Math.round((Date.parse(r.end) - Date.parse(r.start)) / 86400000) + 1;
  return { start: addDaysToDateString(r.start, -days), end: addDaysToDateString(r.start, -1) };
}

/* ------------------------------------------------------------------ format */

const money = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const pct = (v: number | null) => (v === null || !Number.isFinite(v) ? "—" : `${(v * 100).toFixed(0)}%`);
const num = (v: number) => v.toLocaleString("en-US");
const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;
const fmtDay = (d: string, withYear = true) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
function periodText(r: Range): string {
  if (!r.start || !r.end) return "All time";
  if (r.start === r.end) return fmtDay(r.start);
  const sameYear = r.start.slice(0, 4) === r.end.slice(0, 4);
  return `${fmtDay(r.start, !sameYear)} – ${fmtDay(r.end)}`;
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error || `Request failed (${res.status})`);
  return j;
};

/* ------------------------------------------------------------------ pieces */

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <button
            key={o.key}
            onClick={() => onChange(o.key)}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition ${
              active ? "bg-[#DC2626] text-white shadow-lg shadow-[#DC2626]/30" : "text-white hover:bg-white/10"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Delta({ now, before, isMoney }: { now: number; before: number | undefined; isMoney?: boolean }) {
  if (before === undefined) return null;
  if (before === 0 && now === 0) return <span className="text-sm font-semibold text-white">Same as previous period</span>;
  if (before === 0) return <span className="text-sm font-semibold text-emerald-400">▲ Up from {isMoney ? "$0" : "0"} previous period</span>;
  const change = (now - before) / before;
  const up = change >= 0;
  return (
    <span className={`text-sm font-semibold ${up ? "text-emerald-400" : "text-red-400"}`}>
      {up ? "▲" : "▼"} {Math.abs(change * 100).toFixed(0)}% vs previous period ({isMoney ? money(before) : num(before)})
    </span>
  );
}

function Kpi({ label, value, explain, children }: { label: string; value: string; explain: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
      <div className="text-xs font-bold tracking-[0.18em] text-white uppercase">{label}</div>
      <div className="mt-2 text-4xl font-black tracking-tight text-white tabular-nums">{value}</div>
      <div className="mt-2 text-sm leading-snug text-white">{explain}</div>
      {children}
    </div>
  );
}

function Bar({ value, goal, color }: { value: number | null; goal?: number; color: string }) {
  const w = Math.max(0, Math.min(1, value ?? 0)) * 100;
  return (
    <div className="relative mt-3 h-2.5 rounded-full bg-white/10">
      <div className="h-2.5 rounded-full" style={{ width: `${w}%`, background: color }} />
      {goal !== undefined && <div className="absolute -top-1 h-[18px] w-0.5 rounded bg-[#fff]" style={{ left: `${goal * 100}%` }} title={`Goal ${pct(goal)}`} />}
    </div>
  );
}

function SplitBar({ parts }: { parts: { label: string; value: number; color: string; sub: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-white/10">
        {total > 0 && parts.map((p) => <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {parts.map((p) => (
          <div key={p.label}>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
              {p.label}
            </div>
            <div className="mt-0.5 text-xl font-black text-white tabular-nums">{money(p.value)}</div>
            <div className="text-sm text-white">{p.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ClientLogo({ account, size = 44 }: { account: string; size?: number }) {
  const s = CLIENT_STYLE[account];
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#fff]" style={{ width: size, height: size }}>
      {s ? <Image src={s.logo} alt="" width={size - 6} height={size - 6} className="object-contain" /> : null}
    </span>
  );
}

function attributionLine(m: Metrics): string {
  if (!m.attribution.hasPcn) return "No close log to compare against.";
  if (!m.attribution.closes) return `No closes logged through ${fmtDay(m.attribution.through, false)}.`;
  return `${num(m.attribution.portalPurchases)} of ${num(m.attribution.closes)} logged closes showed up on the portal (through ${fmtDay(m.attribution.through, false)}).`;
}

function ClientCard({ row, prev }: { row: TrackerResponse["byAccount"][number]; prev?: Metrics }) {
  const color = CLIENT_STYLE[row.key]?.color ?? RED;
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-6">
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
      <div className="flex items-center gap-4">
        <ClientLogo account={row.key} size={48} />
        <div>
          <div className="text-xl font-black text-white">{row.client ?? row.label}</div>
          <div className="text-sm text-white">Portal account: {row.label}</div>
        </div>
      </div>

      <div className="mt-6 text-xs font-bold tracking-[0.18em] text-white uppercase">Cash earned</div>
      <div className="mt-1 text-5xl font-black tracking-tight text-white tabular-nums">{money(row.cash)}</div>
      <div className="mt-1">
        <Delta now={row.cash} before={prev?.cash} isMoney />
      </div>

      <div className="mt-6 grid grid-cols-3 gap-3">
        {[
          { l: "Purchases", v: num(row.purchases) },
          { l: "Signups", v: num(row.signups) },
          { l: "Signup → Buy", v: pct(row.conversion) },
        ].map((x) => (
          <div key={x.l} className="rounded-xl bg-white/[0.05] p-3">
            <div className="text-xs font-semibold text-white">{x.l}</div>
            <div className="mt-1 text-2xl font-black text-white tabular-nums">{x.v}</div>
          </div>
        ))}
      </div>

      <div className="mt-6">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-bold text-white">Attribution</span>
          <span className="text-2xl font-black text-white tabular-nums">{pct(row.attribution.rate)}</span>
        </div>
        <Bar value={row.attribution.rate} goal={ATTRIBUTION_GOAL} color={(row.attribution.rate ?? 0) >= ATTRIBUTION_GOAL ? "#34D399" : color} />
        <div className="mt-2 text-sm text-white">
          {attributionLine(row)} Goal {pct(ATTRIBUTION_GOAL)}.
        </div>
      </div>

      <div className="mt-6">
        <div className="mb-3 text-sm font-bold text-white">Plans</div>
        <SplitBar
          parts={[
            { label: "Monthly", value: row.monthly.cash, color, sub: plural(row.monthly.purchases, "purchase") },
            { label: "Yearly", value: row.yearly.cash, color: "#ffffff", sub: plural(row.yearly.purchases, "purchase") },
          ]}
        />
      </div>

      <div className="mt-6 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3">
        <span className="text-sm font-bold text-white">Reversals</span>
        <span className="text-sm font-semibold text-white tabular-nums">
          {num(row.reversals.count)} · {money(row.reversals.cash)} taken back
        </span>
      </div>
    </div>
  );
}

function CashChart({ data, accounts }: { data: TrackerResponse; accounts: string[] }) {
  const series = data.series;
  const [hover, setHover] = useState<number | null>(null);
  if (!series.length) return <div className="py-16 text-center text-white">No sales in this range.</div>;
  const W = 1000;
  const H = 260;
  const pad = { l: 56, r: 8, t: 10, b: 28 };
  const max = Math.max(1, ...series.map((s) => accounts.reduce((t, a) => t + (s.byAccount[a] ?? 0), 0)));
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const top = step * 4;
  const innerH = H - pad.t - pad.b;
  const bw = (W - pad.l - pad.r) / series.length;
  const every = Math.max(1, Math.ceil(series.length / 8));
  const label = (d: string) =>
    data.seriesUnit === "month"
      ? new Date(d + "-15T12:00:00Z").toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" })
      : fmtDay(d, false);
  const name = (a: string) => data.accounts.find((x) => x.key === a)?.client ?? a;
  const h = hover !== null ? series[hover] : null;
  return (
    <div>
      <div className="mb-2 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white">
        {h ? (
          <>
            <b>{label(h.date)}</b>
            {accounts.map((a) => (
              <span key={a} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: CLIENT_STYLE[a]?.color }} />
                {name(a)}: <b>{money(h.byAccount[a] ?? 0)}</b>
              </span>
            ))}
            <span>
              {plural(h.purchases, "purchase")} · {plural(h.signups, "signup")}
            </span>
          </>
        ) : (
          accounts.map((a) => (
            <span key={a} className="flex items-center gap-1.5 font-semibold">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: CLIENT_STYLE[a]?.color }} />
              {name(a)}
            </span>
          ))
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" onMouseLeave={() => setHover(null)} role="img" aria-label="Cash over time">
        {[0, 1, 2, 3, 4].map((i) => {
          const v = step * i;
          const y = pad.t + innerH * (1 - v / top);
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="rgba(255,255,255,0.12)" strokeDasharray={i ? "3 4" : undefined} />
              <text x={pad.l - 8} y={y} textAnchor="end" dominantBaseline="middle" fontSize="13" fill="#fff">
                {v >= 1000 ? `$${+(v / 1000).toFixed(1)}K` : `$${Math.round(v)}`}
              </text>
            </g>
          );
        })}
        {series.map((s, i) => {
          let y = pad.t + innerH;
          const x = pad.l + i * bw;
          return (
            <g key={s.date} onMouseEnter={() => setHover(i)}>
              <rect x={x} y={pad.t} width={bw} height={innerH} fill={hover === i ? "rgba(255,255,255,0.07)" : "transparent"} />
              {accounts.map((a) => {
                const v = s.byAccount[a] ?? 0;
                const hh = (innerH * v) / top;
                y -= hh;
                return v > 0 ? (
                  <rect key={a} x={x + bw * 0.18} y={y} width={Math.max(1.5, bw * 0.64)} height={hh} rx={Math.min(3, bw * 0.2)} fill={CLIENT_STYLE[a]?.color} />
                ) : null;
              })}
              {(i % every === 0 || i === series.length - 1) && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="13" fill="#fff">
                  {label(s.date)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Panel({ title, sub, children, className = "" }: { title: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-white/[0.04] p-6 ${className}`}>
      <h2 className="text-lg font-black text-white">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-white">{sub}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ page */

export default function AffiliateTrackerPage() {
  const [preset, setPreset] = useState<Preset>("month");
  const [day, setDay] = useState("");
  const [cStart, setCStart] = useState("");
  const [cEnd, setCEnd] = useState("");
  const [client, setClient] = useState("all");
  const [brand, setBrand] = useState("all");

  const range = useMemo(() => resolve(preset, day, cStart, cEnd), [preset, day, cStart, cEnd]);
  const prevRange = useMemo(() => previous(range), [range]);
  const qs = (r: Range | null) => {
    const q = new URLSearchParams({ account: client, brand });
    if (r?.start) q.set("start", r.start);
    if (r?.end) q.set("end", r.end);
    return `/api/agency/affiliates?${q}`;
  };
  const { data, error } = useSWR<TrackerResponse>(qs(range), fetcher, { keepPreviousData: true, refreshInterval: 5 * 60_000 });
  const { data: prev } = useSWR<TrackerResponse>(prevRange ? qs(prevRange) : null, fetcher, { keepPreviousData: true });

  const t = data?.totals;
  const p = prevRange ? prev?.totals : undefined;
  const shownAccounts = (data?.byAccount ?? []).map((a) => a.key);
  const clientName = client === "all" ? "Bronson + Aaron" : data?.accounts.find((a) => a.key === client)?.client ?? client;
  const brandName = brand === "all" ? "All brands" : data?.byBrand.find((b) => b.brand === brand)?.label ?? brand;
  const failing = data?.sources.filter((s) => !s.ok) ?? [];
  const inputCls = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-sm font-semibold text-white [color-scheme:dark]";

  return (
    <div className="relative -m-4 min-h-screen sm:-m-6 lg:-m-8">
      {/* Full-bleed KO Growth backdrop, same as the hiring page. */}
      <div className="pointer-events-none fixed inset-0 z-0 bg-[#000]">
        <div className="absolute top-[-12rem] left-1/2 h-[36rem] w-[70rem] -translate-x-1/2 rounded-full bg-[#DC2626]/15 blur-[140px]" />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <KoGrowthMark className="h-12 w-12 drop-shadow-[0_8px_30px_rgba(220,38,38,0.45)]" />
            <div className="leading-none">
              <div className="text-2xl font-black tracking-tight text-white">
                KO <span style={{ color: RED_LIGHT }}>GROWTH</span>
              </div>
              <div className="mt-1.5 text-sm font-bold tracking-[0.25em] text-white uppercase">Affiliate Tracker</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-2 rounded-full border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-1 text-sm font-semibold text-white">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#DC2626] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#DC2626]" />
              </span>
              Live
              {data && (
                <span className="font-normal">
                  · updated {new Date(data.fetchedAt).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })} ET
                </span>
              )}
            </span>
            <Link href="/agency" className="rounded-full border border-white/15 px-3 py-1 text-sm font-semibold text-white hover:bg-white/10">
              ← Agency
            </Link>
          </div>
        </header>

        {/* Filters */}
        <div className="sticky top-0 z-20 -mx-4 mt-6 border-b border-white/10 bg-[#000]/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              value={client}
              onChange={setClient}
              options={[
                { key: "all", label: "Both Clients" },
                ...(data?.accounts ?? []).map((a) => ({
                  key: a.key,
                  label: (
                    <>
                      <ClientLogo account={a.key} size={20} />
                      {a.client}
                    </>
                  ),
                })),
              ]}
            />
            <Segmented
              value={brand}
              onChange={setBrand}
              options={[
                { key: "all", label: "All Brands" },
                ...(data?.brands ?? ["base44", "wix", "gohighlevel"]).map((b) => ({
                  key: b,
                  label: (
                    <>
                      <span className="h-2 w-2 rounded-full" style={{ background: BRAND_COLOR[b] ?? "#fff" }} />
                      {data?.byBrand.find((x) => x.brand === b)?.label ?? b}
                    </>
                  ),
                })),
              ]}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Segmented value={preset} onChange={setPreset} options={PRESETS} />
            {preset === "day" && <input type="date" value={day || easternDateString()} onChange={(e) => setDay(e.target.value)} className={inputCls} />}
            {preset === "custom" && (
              <div className="flex items-center gap-2">
                <input type="date" aria-label="From" value={cStart} onChange={(e) => setCStart(e.target.value)} className={inputCls} />
                <span className="text-sm font-semibold text-white">to</span>
                <input type="date" aria-label="To" value={cEnd} onChange={(e) => setCEnd(e.target.value)} className={inputCls} />
              </div>
            )}
          </div>
        </div>

        {failing.length > 0 && (
          <div className="mt-6 rounded-xl border border-amber-400/50 bg-amber-400/10 p-4 text-sm text-white">
            {failing.map((s) => (
              <div key={s.source}>
                <b>{s.source}:</b> {s.message}
              </div>
            ))}
          </div>
        )}
        {error && !data && <div className="mt-6 rounded-xl border border-red-500/50 bg-red-500/10 p-4 text-sm text-white">{String(error.message)}</div>}

        {/* Headline */}
        <section className="mt-8">
          <p className="text-base font-semibold text-white">
            {clientName} · {brandName} · {periodText(range)}
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-2">
            <div className="text-6xl font-black tracking-tight text-white tabular-nums sm:text-7xl">{t ? money(t.cash) : "…"}</div>
            <div className="pb-2">
              <div className="text-lg font-bold text-white">cash earned</div>
              {t && <Delta now={t.cash} before={p?.cash} isMoney />}
            </div>
          </div>
        </section>

        {t && (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Purchases" value={num(t.purchases)} explain="Paid sales the portal tracked.">
              <div className="mt-2">
                <Delta now={t.purchases} before={p?.purchases} />
              </div>
            </Kpi>
            <Kpi label="Signups" value={num(t.signups)} explain="Free signups through our links.">
              <div className="mt-2">
                <Delta now={t.signups} before={p?.signups} />
              </div>
            </Kpi>
            <Kpi label="Signup → Purchase" value={pct(t.conversion)} explain="Purchases for every signup in this period." />
            <Kpi label="Attribution" value={pct(t.attribution.rate)} explain={attributionLine(t)}>
              <Bar value={t.attribution.rate} goal={ATTRIBUTION_GOAL} color={(t.attribution.rate ?? 0) >= ATTRIBUTION_GOAL ? "#34D399" : RED} />
            </Kpi>
          </div>
        )}

        {data && (
          <Panel className="mt-6" title={`Cash by ${data.seriesUnit === "month" ? "month" : "day"}`} sub="Hover a bar to see each client's cash that day.">
            <CashChart data={data} accounts={shownAccounts} />
          </Panel>
        )}

        {data && (
          <div className={`mt-6 grid gap-6 ${data.byAccount.length > 1 ? "lg:grid-cols-2" : ""}`}>
            {data.byAccount.map((row) => (
              <ClientCard key={row.key} row={row} prev={prevRange ? prev?.byAccount.find((x) => x.key === row.key) : undefined} />
            ))}
          </div>
        )}

        {data && t && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Panel title="By brand" sub="Where the cash came from.">
              <div className="space-y-5">
                {data.byBrand.map((b) => (
                  <div key={b.brand}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="flex items-center gap-2 text-base font-bold text-white">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: BRAND_COLOR[b.brand] ?? "#fff" }} />
                        {b.label}
                      </span>
                      <span className="text-base font-black text-white tabular-nums">{money(b.cash)}</span>
                    </div>
                    <Bar value={t.cash ? b.cash / t.cash : 0} color={BRAND_COLOR[b.brand] ?? "#fff"} />
                    <div className="mt-1.5 text-sm text-white">
                      {plural(b.purchases, "purchase")} · {plural(b.signups, "signup")} · {pct(b.conversion)} signup → buy
                      {b.reversals.count ? ` · ${num(b.reversals.count)} reversed` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="Monthly vs yearly" sub="How buyers are paying.">
              <SplitBar
                parts={[
                  { label: "Monthly plans", value: t.monthly.cash, color: RED, sub: plural(t.monthly.purchases, "purchase") },
                  { label: "Yearly plans", value: t.yearly.cash, color: "#ffffff", sub: plural(t.yearly.purchases, "purchase") },
                ]}
              />
              <div className="mt-6 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3">
                <span className="text-sm font-bold text-white">Reversals</span>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {num(t.reversals.count)} · {money(t.reversals.cash)} taken back (not in cash)
                </span>
              </div>
            </Panel>
          </div>
        )}

        {data && (
          <Panel className="mt-6" title="Every purchase" sub={(() => {
              const rev = data.recent.filter((e) => e.reversed).length;
              const base = data.recent.length === 200 ? "Newest 200 in this range" : `${plural(data.recent.length, "purchase")} in this range`;
              return rev ? `${base}, ${num(rev)} of them reversed (crossed out, not in cash).` : `${base}.`;
            })()}>
            <div className="max-h-[560px] overflow-auto pr-1">
              {data.recent.length === 0 && <div className="py-10 text-center text-white">No purchases in this range.</div>}
              <ul className="divide-y divide-white/10">
                {data.recent.map((e) => (
                  <li key={e.id} className="flex items-center gap-4 py-3">
                    <ClientLogo account={e.account} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white">{e.accountLabel}</span>
                        <span className="rounded-full px-2 py-0.5 text-xs font-bold text-[#000]" style={{ background: BRAND_COLOR[e.brand] ?? "#fff" }}>
                          {e.brandLabel}
                        </span>
                        {e.billing && (
                          <span className="rounded-full border border-white/20 px-2 py-0.5 text-xs font-semibold text-white capitalize">{e.billing}</span>
                        )}
                        {e.plan && <span className="text-sm text-white capitalize">{e.plan}</span>}
                      </div>
                      <div className="mt-0.5 text-sm text-white">{fmtDay(e.date)}</div>
                    </div>
                    <div className="text-right">
                      <div className={`text-lg font-black tabular-nums ${e.reversed ? "text-red-400 line-through" : "text-white"}`}>{money(e.cash)}</div>
                      <div className={`text-xs font-bold uppercase ${e.reversed ? "text-red-400" : "text-emerald-400"}`}>{e.reversed ? "Reversed" : "Tracked"}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </Panel>
        )}

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 pb-4 text-sm text-white">
          <span>Cash = commission on purchases that weren&apos;t reversed. Attribution never counts today (the portal runs a few hours behind).</span>
          <span className="font-semibold">© {new Date().getFullYear()} KO Growth</span>
        </footer>
      </div>
    </div>
  );
}
