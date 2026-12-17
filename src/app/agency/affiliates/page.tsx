"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { HeroStat } from "@/components/dashboard/HeroStat";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { formatStatValue } from "@/lib/format";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import type { Metrics, TrackerResponse } from "@/lib/affiliate-tracker";

type Preset = "today" | "yesterday" | "day" | "wtd" | "mtd" | "ytd" | "last_month" | "all" | "custom";
const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "day", label: "One Day" },
  { key: "wtd", label: "Week to Date" },
  { key: "mtd", label: "Month to Date" },
  { key: "ytd", label: "Year to Date" },
  { key: "last_month", label: "Last Month" },
  { key: "all", label: "All Time" },
  { key: "custom", label: "Custom" },
];

function resolve(preset: Preset, day: string, cStart: string, cEnd: string): { start: string | null; end: string | null } {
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
    case "wtd": {
      // Weeks run Monday to Sunday, like the portal's weekly payouts.
      const dow = new Date(today + "T12:00:00Z").getUTCDay();
      return { start: addDaysToDateString(today, -((dow + 6) % 7)), end: today };
    }
    case "mtd":
      return { start: today.slice(0, 8) + "01", end: today };
    case "ytd":
      return { start: today.slice(0, 5) + "01-01", end: today };
    case "last_month": {
      const firstThis = today.slice(0, 8) + "01";
      const lastPrev = addDaysToDateString(firstThis, -1);
      return { start: lastPrev.slice(0, 8) + "01", end: lastPrev };
    }
    case "custom":
      return cStart && cEnd ? { start: cStart, end: cEnd } : { start: null, end: null };
    default:
      return { start: null, end: null };
  }
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error || `Request failed (${res.status})`);
  return j;
};

const money = (v: number) => formatStatValue(v, "currency");
const pct = (v: number | null) => (v === null ? "—" : formatStatValue(v, "percent"));
const shortDate = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="rounded-full border px-3 py-1.5 text-sm font-medium transition"
      style={
        active
          ? { background: "var(--btn-active-bg)", color: "var(--btn-active-fg)", borderColor: "var(--btn-active-bg)" }
          : { borderColor: "var(--panel-border)", color: "var(--text-strong)", background: "var(--panel-subtle)" }
      }
    >
      {children}
    </button>
  );
}

function attributionText(m: Metrics): string {
  if (!m.attribution.hasPcn) return "No close log for this account, so no attribution rate.";
  return `${m.attribution.portalPurchases} portal purchases ÷ ${m.attribution.closes} closes logged in Affiliate PCN, through ${shortDate(m.attribution.through)} (today never counts).`;
}

function CashBars({ series, unit }: { series: TrackerResponse["series"]; unit: "day" | "month" }) {
  if (!series.length) return null;
  const max = Math.max(1, ...series.map((s) => s.cash));
  const W = 1000;
  const H = 240;
  const pad = { l: 60, r: 10, t: 12, b: 28 };
  const bw = (W - pad.l - pad.r) / series.length;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const every = Math.max(1, Math.ceil(series.length / 10));
  const label = (d: string) =>
    unit === "month"
      ? new Date(d + "-15T12:00:00Z").toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" })
      : new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <div className="rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Cash by period">
        {ticks.map((v) => {
          const y = pad.t + (H - pad.t - pad.b) * (1 - v / max);
          return (
            <g key={v}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="var(--panel-border)" strokeDasharray={v ? "3 3" : undefined} />
              <text x={pad.l - 8} y={y} textAnchor="end" dominantBaseline="middle" fontSize="12" fill="var(--text)">
                {v >= 1000 ? `$${+(v / 1000).toFixed(1)}K` : `$${Math.round(v)}`}
              </text>
            </g>
          );
        })}
        {series.map((s, i) => {
          const h = ((H - pad.t - pad.b) * s.cash) / max;
          const x = pad.l + i * bw;
          return (
            <g key={s.date}>
              <rect x={x + bw * 0.15} y={H - pad.b - h} width={Math.max(1, bw * 0.7)} height={h} rx={2} fill="var(--chart-cash)">
                <title>{`${label(s.date)}: ${money(s.cash)} · ${s.purchases} purchases · ${s.signups} signups`}</title>
              </rect>
              {(i % every === 0 || i === series.length - 1) && (
                <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--text)">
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

type Row = { key: string; name: string; sub?: string | null } & Metrics;

function MetricsTable({ rows, total }: { rows: Row[]; total?: Metrics }) {
  const th = "px-3 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-strong)]";
  const td = "px-3 py-2.5 text-right tabular-nums text-[var(--text-strong)]";
  const line = (r: Row | (Metrics & { key: string; name: string; sub?: string | null }), bold = false) => (
    <tr key={r.key} className={`border-t border-[var(--panel-border)] ${bold ? "font-semibold" : ""}`}>
      <td className="px-3 py-2.5 text-left text-[var(--text-strong)]">
        {r.name}
        {r.sub ? <span className="ml-2 text-xs text-[var(--text)]">{r.sub}</span> : null}
      </td>
      <td className={td}>{money(r.cash)}</td>
      <td className={td}>{r.purchases}</td>
      <td className={td}>{r.signups}</td>
      <td className={td}>{pct(r.conversion)}</td>
      <td className={td}>
        {r.monthly.purchases} · {money(r.monthly.cash)}
      </td>
      <td className={td}>
        {r.yearly.purchases} · {money(r.yearly.cash)}
      </td>
      <td className={td}>
        {r.reversals.count} · {money(r.reversals.cash)}
      </td>
      <td className={td}>{r.attribution.hasPcn ? pct(r.attribution.rate) : "No PCN"}</td>
    </tr>
  );
  return (
    <div className="overflow-x-auto rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)]">
      <table className="w-full min-w-[900px] text-sm">
        <thead>
          <tr>
            <th className={`${th} text-left`}> </th>
            <th className={th}>Cash</th>
            <th className={th}>Purchases</th>
            <th className={th}>Signups</th>
            <th className={th}>Conversion</th>
            <th className={th}>Monthly</th>
            <th className={th}>Yearly</th>
            <th className={th}>Reversals</th>
            <th className={th}>Attribution</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => line(r))}
          {total && rows.length > 1 ? line({ ...total, key: "__total", name: "Total" }, true) : null}
        </tbody>
      </table>
    </div>
  );
}

export default function AffiliateTrackerPage() {
  const [preset, setPreset] = useState<Preset>("mtd");
  const [day, setDay] = useState("");
  const [cStart, setCStart] = useState("");
  const [cEnd, setCEnd] = useState("");
  const [account, setAccount] = useState("all");
  const [brand, setBrand] = useState("all");

  const range = useMemo(() => resolve(preset, day, cStart, cEnd), [preset, day, cStart, cEnd]);
  const q = new URLSearchParams({ account, brand });
  if (range.start) q.set("start", range.start);
  if (range.end) q.set("end", range.end);
  const { data, error } = useSWR<TrackerResponse>(`/api/agency/affiliates?${q}`, fetcher, {
    keepPreviousData: true,
    refreshInterval: 5 * 60_000,
  });

  const period =
    range.start && range.end
      ? range.start === range.end
        ? shortDate(range.start)
        : `${shortDate(range.start)} – ${shortDate(range.end)}`
      : "All Time";
  const t = data?.totals;
  const acct = data?.accounts.find((a) => a.key === account);
  const accountLabel = account === "all" ? "All clients" : acct ? `${acct.client ?? acct.label}${acct.client ? ` (${acct.label})` : ""}` : account;
  const brandText = brand === "all" ? "all brands" : data?.byBrand.find((b) => b.brand === brand)?.label ?? brand;
  const failing = data?.sources.filter((s) => !s.ok) ?? [];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <Link href="/agency" className="text-sm font-medium text-[var(--accent)] hover:underline">
            ← Agency
          </Link>
          <h1 className="mt-2 flex items-center gap-3 text-2xl font-bold text-[var(--text-strong)]">
            Affiliate Tracker
            <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/[0.08] px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Live
            </span>
          </h1>
          <p className="mt-2 text-sm text-[var(--text)]">
            Every client&apos;s affiliate account in one place, straight from the partner portals: Affiliate Consulting (Base44, Wix) and
            Launch Partners (GoHighLevel). Cash is commission on purchases that weren&apos;t reversed. Refreshes every 5 minutes.
          </p>
        </div>
      </div>

      {failing.length > 0 && (
        <div className="mb-6 rounded-lg border border-amber-400/50 bg-amber-400/10 p-4 text-sm text-[var(--text-strong)]">
          {failing.map((s) => (
            <div key={s.source}>
              <b>{s.source}:</b> {s.message}
            </div>
          ))}
        </div>
      )}
      {error && !data && (
        <div className="mb-6 rounded-lg border border-red-400/50 bg-red-400/10 p-4 text-sm text-[var(--text-strong)]">{String(error.message)}</div>
      )}

      <div className="mb-8 space-y-3 rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-xs font-semibold uppercase tracking-wide text-[var(--text-strong)]">Client</span>
          <Pill active={account === "all"} onClick={() => setAccount("all")}>
            All Clients
          </Pill>
          {(data?.accounts ?? []).map((a) => (
            <Pill key={a.key} active={account === a.key} onClick={() => setAccount(a.key)}>
              {a.client ?? a.label}
              <span className="ml-1.5 text-xs opacity-80">{a.client ? a.label : ""}</span>
            </Pill>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-xs font-semibold uppercase tracking-wide text-[var(--text-strong)]">Brand</span>
          <Pill active={brand === "all"} onClick={() => setBrand("all")}>
            All Brands
          </Pill>
          {(data?.brands ?? ["base44", "wix", "gohighlevel"]).map((b) => (
            <Pill key={b} active={brand === b} onClick={() => setBrand(b)}>
              {data?.byBrand.find((x) => x.brand === b)?.label ?? b}
            </Pill>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-xs font-semibold uppercase tracking-wide text-[var(--text-strong)]">Dates</span>
          {PRESETS.map((p) => (
            <Pill key={p.key} active={preset === p.key} onClick={() => setPreset(p.key)}>
              {p.label}
            </Pill>
          ))}
          {preset === "day" && (
            <input
              type="date"
              value={day || easternDateString()}
              onChange={(e) => setDay(e.target.value)}
              className="rounded-md border border-[var(--panel-border)] bg-[var(--panel-subtle)] px-2 py-1 text-sm text-[var(--text-strong)] [color-scheme:dark]"
            />
          )}
          {preset === "custom" && (
            <>
              <input
                type="date"
                aria-label="Start"
                value={cStart}
                onChange={(e) => setCStart(e.target.value)}
                className="rounded-md border border-[var(--panel-border)] bg-[var(--panel-subtle)] px-2 py-1 text-sm text-[var(--text-strong)] [color-scheme:dark]"
              />
              <span className="text-[var(--text-strong)]">to</span>
              <input
                type="date"
                aria-label="End"
                value={cEnd}
                onChange={(e) => setCEnd(e.target.value)}
                className="rounded-md border border-[var(--panel-border)] bg-[var(--panel-subtle)] px-2 py-1 text-sm text-[var(--text-strong)] [color-scheme:dark]"
              />
            </>
          )}
        </div>
      </div>

      <DashboardSection title={`${accountLabel} · ${brandText}`}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <HeroStat label="Cash" value={t?.cash} format="currency" period={period} sub="Commission on purchases, reversals left out." />
          <HeroStat label="Purchases" value={t?.purchases} format="number" period={period} sub="Paid purchases the portal tracked." />
          <HeroStat
            label="Attribution Rate"
            value={t?.attribution.rate ?? null}
            format="percent"
            period={period}
            sub={t ? attributionText(t) : undefined}
          />
          <HeroStat label="Conversion Rate" value={t?.conversion ?? null} format="percent" period={period} sub="Purchases ÷ signups." />
          <HeroStat size="md" label="Signups" value={t?.signups} format="number" sub="Free signups through our links." />
          <HeroStat
            size="md"
            label="Monthly Plans"
            value={t?.monthly.cash}
            format="currency"
            sub={t ? `${t.monthly.purchases} monthly purchases` : undefined}
          />
          <HeroStat
            size="md"
            label="Yearly Plans"
            value={t?.yearly.cash}
            format="currency"
            sub={t ? `${t.yearly.purchases} yearly purchases` : undefined}
          />
          <HeroStat
            size="md"
            label="Reversals"
            value={t?.reversals.count}
            format="number"
            sub={t ? `${money(t.reversals.cash)} in commission taken back` : undefined}
          />
        </div>
      </DashboardSection>

      <DashboardSection title={`Cash by ${data?.seriesUnit === "month" ? "Month" : "Day"}`}>
        {data && data.series.length ? (
          <CashBars series={data.series} unit={data.seriesUnit} />
        ) : (
          <div className="rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-6 text-sm text-[var(--text-strong)]">
            No data in this range.
          </div>
        )}
      </DashboardSection>

      {data && account === "all" && (
        <DashboardSection title="By Client">
          <MetricsTable
            rows={data.byAccount.map((a) => ({ ...a, name: a.client ?? a.label, sub: a.client ? a.label : null }))}
            total={data.totals}
          />
        </DashboardSection>
      )}

      {data && (
        <DashboardSection title="By Brand">
          <MetricsTable rows={data.byBrand.map((b) => ({ ...b, key: b.brand, name: b.label }))} total={brand === "all" ? data.totals : undefined} />
        </DashboardSection>
      )}

      {data && (
        <DashboardSection title={`Purchases (${data.recent.length}${data.recent.length === 200 ? ", newest 200" : ""})`}>
          <div className="max-h-[560px] overflow-auto rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)]">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="sticky top-0 bg-[#0c1734]">
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-strong)]">
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Client</th>
                  <th className="px-3 py-2.5">Brand</th>
                  <th className="px-3 py-2.5">Plan</th>
                  <th className="px-3 py-2.5">Billing</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Commission</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((e) => (
                  <tr key={e.id} className="border-t border-[var(--panel-border)] text-[var(--text-strong)]">
                    <td className="px-3 py-2">{shortDate(e.date)}</td>
                    <td className="px-3 py-2">{e.accountLabel}</td>
                    <td className="px-3 py-2">{e.brandLabel}</td>
                    <td className="px-3 py-2 capitalize">{e.plan ?? "—"}</td>
                    <td className="px-3 py-2 capitalize">{e.billing ?? "—"}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          e.reversed ? "bg-red-500/30 text-white" : "bg-emerald-500/25 text-white"
                        }`}
                      >
                        {e.reversed ? "Reversed" : e.status ? e.status.charAt(0) + e.status.slice(1).toLowerCase() : "Tracked"}
                      </span>
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${e.reversed ? "line-through" : ""}`}>{money(e.cash)}</td>
                  </tr>
                ))}
                {!data.recent.length && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-[var(--text-strong)]">
                      No purchases in this range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </DashboardSection>
      )}

      {data && (
        <p className="mt-6 text-xs text-[var(--text)]">
          {data.sources.map((s) => `${s.source}: ${s.ok ? `${s.message}, ${s.events} events` : "not connected"}`).join(" · ")} · Pulled{" "}
          {new Date(data.fetchedAt).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })} ET
        </p>
      )}
    </div>
  );
}
