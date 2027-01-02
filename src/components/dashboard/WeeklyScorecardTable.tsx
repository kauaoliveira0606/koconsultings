"use client";

import { useState } from "react";
import useSWR from "swr";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { easternDateString } from "@/lib/date-range";
import { formatStatValue, type StatFormat } from "@/lib/format";
import type { CellStatus, ScorecardGroup, ScorecardRow, WeeklyScorecardPayload } from "@/lib/weekly-scorecard";

/**
 * Bronson and Aaron's weekly scorecard (user, 2027-01-02: cleaner, easier to read).
 * Day numbers stay plain; only the week is judged against the target. Aval keeps
 * the older WeeklyScorecardGrid.
 */

const STATUS: Record<"green" | "yellow" | "red", { label: string; bg: string; text: string }> = {
  green: { label: "On track", bg: "#e3f1e6", text: "#22643a" },
  yellow: { label: "Watch", bg: "#fbefd0", text: "#855106" },
  red: { label: "Needs a plan", bg: "#f8e1dc", text: "#9c3222" },
};

/** One soft color per section, in order. */
const BANDS = [
  { bg: "#e4eff0", text: "#2f6169" },
  { bg: "#e6eaf7", text: "#374a8c" },
  { bg: "#f6ecdc", text: "#80541b" },
  { bg: "#efe7f6", text: "#64418a" },
  { bg: "#f7e6ea", text: "#8d3a51" },
];

const LINE = "border-[color:var(--grid-line,var(--panel-border))]";
const CELL = `border-b border-r last:border-r-0 ${LINE} py-2.5`;
const TEXT = `${CELL} px-3`;
const NUM = `${CELL} px-2 whitespace-nowrap text-right tabular-nums`;

const fetcher = (url: string) => fetch(url).then((r) => r.json());

function isoAddDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function dayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })} ${d.getUTCDate()}`;
}

/** `whole` drops the cents; the full number stays in the cell's tooltip. */
function short(value: number | null, format: StatFormat, whole: boolean): string {
  if (value === null || !Number.isFinite(value)) return "–";
  if (format === "currency" && (whole || value === 0)) {
    return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  }
  return formatStatValue(value, format);
}

/** Cents only matter on small amounts. Decided per row so a row never mixes the two. */
function wholeDollars(row: ScorecardRow): boolean {
  return [row.week.value, row.goal, ...row.days.map((d) => d.value)].some((v) => v !== null && Math.abs(v) >= 100);
}

function targetText(row: ScorecardRow): string {
  if (row.goal === null || row.goalDirection === null) return "";
  return `${row.goalDirection === "higher" ? "≥" : "≤"} ${short(row.goal, row.format, wholeDollars(row))}`;
}

/** How far off target the week is, 0 to 1, so rates and costs compare fairly. */
function miss(row: ScorecardRow): number {
  const v = row.week.value;
  if (v === null || row.goal === null) return 0;
  return row.goalDirection === "higher" ? 1 - v / row.goal : 1 - row.goal / v;
}

/** The red metric furthest off target. A zero usually means "not yet", so it only wins if nothing else is red. */
function worstRow(groups: ScorecardGroup[]): ScorecardRow | null {
  const red = groups.flatMap((g) => g.rows).filter((r) => r.week.status === "red");
  const started = red.filter((r) => r.week.value !== 0);
  return (started.length ? started : red).reduce<ScorecardRow | null>((w, r) => (!w || miss(r) > miss(w) ? r : w), null);
}

const cleanLabel = (label: string) => label.replace(/^↳\s*/, "");

export function WeeklyScorecardTable({ apiPath }: { apiPath: string }) {
  const [weekStart, setWeekStart] = useState<string | null>(null);
  const { data } = useSWR<WeeklyScorecardPayload>(`${apiPath}${weekStart ? `?weekStart=${weekStart}` : ""}`, fetcher, {
    keepPreviousData: true,
  });
  const today = easternDateString();
  const worst = data ? worstRow(data.groups) : null;
  const navButton =
    "rounded-lg border border-[var(--panel-border)] bg-[var(--panel-solid)] px-3 py-1.5 text-sm font-medium text-[var(--text-strong)] hover:bg-[var(--panel-subtle)] disabled:opacity-40";

  return (
    <DashboardSection
      title="Weekly Scorecard"
      action={
        <div className="flex items-center gap-2">
          <button type="button" className={navButton} disabled={!data} onClick={() => data && setWeekStart(isoAddDays(data.weekStart, -7))}>
            ← Prev
          </button>
          <span className="px-1 text-sm font-semibold text-[var(--text-strong)]">{data?.weekLabel ?? "…"}</span>
          <button
            type="button"
            className={navButton}
            disabled={!data || data.isCurrentWeek}
            onClick={() => data && setWeekStart(isoAddDays(data.weekStart, 7))}
          >
            Next →
          </button>
        </div>
      }
    >
      {worst && data ? (
        <div className="mb-4 rounded-2xl border border-[var(--panel-border)] bg-[var(--panel-solid)] px-5 py-4">
          <div className="text-sm font-semibold" style={{ color: STATUS.red.text }}>
            {data.isCurrentWeek ? "Fix this week" : "Furthest off target"}
          </div>
          <div className="mt-0.5 text-lg font-semibold text-[var(--text-strong)]">
            {cleanLabel(worst.label)}: {short(worst.week.value, worst.format, wholeDollars(worst))}, target {short(worst.goal, worst.format, wholeDollars(worst))}
          </div>
        </div>
      ) : null}

      {data ? (
        <div className={`overflow-x-auto rounded-2xl border ${LINE} bg-[var(--panel-solid)]`}>
          <table className="w-full min-w-[1010px] table-fixed border-separate border-spacing-0 text-sm text-[var(--text)]">
            <colgroup>
              <col className="w-[150px] sm:w-[212px]" />
              {data.dayDates.map((d) => (
                <col key={d} className="w-[76px]" />
              ))}
              <col className="w-[98px]" />
              <col className="w-[90px]" />
              <col className="w-[140px]" />
            </colgroup>
            <thead>
              <tr style={{ background: "transparent" }}>
                <th className={`${TEXT} sticky left-0 z-10 bg-[var(--panel-solid)] text-left`}>Metric</th>
                {data.dayDates.map((d) => (
                  <th key={d} className={NUM} style={d === today ? { color: "var(--text-strong)", fontWeight: 700 } : undefined}>
                    {d === today ? "Today" : dayLabel(d)}
                  </th>
                ))}
                <th className={NUM} style={{ color: "var(--text-strong)", fontWeight: 700 }}>
                  {data.isCurrentWeek ? "This week" : "Week"}
                </th>
                <th className={NUM}>Target</th>
                <th className={`${TEXT} text-left`}>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.groups.map((g, i) => (
                <GroupRows key={g.title} group={g} band={BANDS[i % BANDS.length]} columns={data.dayDates.length + 4} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </DashboardSection>
  );
}

function GroupRows({ group, band, columns }: { group: ScorecardGroup; band: (typeof BANDS)[number]; columns: number }) {
  return (
    <>
      <tr>
        <th colSpan={columns} scope="colgroup" className={`border-b ${LINE} px-3 py-2.5 text-left font-semibold`} style={{ background: band.bg, color: band.text }}>
          <span className="sticky left-3">{group.title}</span>
        </th>
      </tr>
      {group.rows.map((row) => {
        const sub = row.label.startsWith("↳");
        const whole = wholeDollars(row);
        return (
          <tr key={row.key}>
            <th
              scope="row"
              className={`${CELL} sticky left-0 z-10 bg-[var(--panel-solid)] pr-3 text-left leading-snug ${
                sub ? "pl-7 font-normal text-[var(--text)]" : "pl-3 font-semibold text-[var(--text-strong)]"
              }`}
            >
              {cleanLabel(row.label)}
            </th>
            {row.days.map((c) => (
              <td key={c.date} className={`${NUM} text-[var(--text-muted)]`} title={c.value === null ? undefined : formatStatValue(c.value, row.format)}>
                {short(c.value, row.format, whole)}
              </td>
            ))}
            <td
              className={`${NUM} bg-[var(--panel-subtle)] text-[15px] font-bold`}
              style={{ color: row.week.status === "red" ? STATUS.red.text : "var(--text-strong)" }}
              title={row.week.value === null ? undefined : formatStatValue(row.week.value, row.format)}
            >
              {short(row.week.value, row.format, whole)}
            </td>
            <td className={NUM}>{targetText(row)}</td>
            <td className={TEXT}>
              <StatusPill status={row.week.status} hasTarget={row.goal !== null && row.goalDirection !== null} />
            </td>
          </tr>
        );
      })}
    </>
  );
}

function StatusPill({ status, hasTarget }: { status: CellStatus; hasTarget: boolean }) {
  if (!status) return <span className="text-[13px] text-[var(--text-muted)]">{hasTarget ? "No data yet" : "No target"}</span>;
  const s = STATUS[status];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-medium" style={{ background: s.bg, color: s.text }}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {s.label}
    </span>
  );
}
