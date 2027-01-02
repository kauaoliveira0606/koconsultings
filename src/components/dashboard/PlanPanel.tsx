"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { STATUS, cleanLabel, postScorecardEdit, short, shortDate, wholeDollars } from "@/components/dashboard/scorecard-display";
import { easternDateString } from "@/lib/date-range";
import { cellStatus, type ScorecardRow } from "@/lib/weekly-scorecard";

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

const FIELD = "w-full rounded-xl border border-[var(--panel-border)] bg-white px-3.5 py-3 text-base text-[var(--text-strong)]";

/** Side panel for fixing one metric: the last 8 weeks, and the plan with who and by when. */
export function PlanPanel({
  row,
  weekStart,
  isCurrentWeek,
  scorecardPath,
  savePath,
  onEditTarget,
  onClose,
  onSaved,
}: {
  row: ScorecardRow;
  weekStart: string;
  isCurrentWeek: boolean;
  scorecardPath: string;
  savePath: string;
  onEditTarget: () => void;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saved = row.plan ?? { text: "", who: "", by: null };
  const [text, setText] = useState(saved.text);
  const [who, setWho] = useState(saved.who);
  const [by, setBy] = useState(saved.by ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const { data: team } = useSWR<{ team: string[] }>(savePath, fetcher);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const dirty = text.trim() !== saved.text || who !== saved.who || by !== (saved.by ?? "");
  const names = [...new Set([...(who ? [who] : []), ...(saved.who ? [saved.who] : []), ...(team?.team ?? [])])].sort();
  const whole = wholeDollars(row);
  const daysIn = row.days.filter((d) => d.value !== null).length;

  async function save() {
    setState("saving");
    setError(null);
    try {
      await postScorecardEdit(savePath, { key: row.key, label: cleanLabel(row.label), plan: { text, who, by: by || null } });
      await onSaved();
      setState("saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save, try again.");
      setState("idle");
    }
  }

  function edit<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setState("idle");
    };
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      // A click outside closes it, unless that would throw away typing.
      onClick={(e) => e.target === dialog.current && !dirty && onClose()}
      aria-label={`Plan for ${cleanLabel(row.label)}`}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-[540px] border-l border-[var(--panel-border)] bg-[var(--panel-solid)] p-0 text-[var(--text)] shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex min-h-full flex-col gap-7 p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-2xl font-semibold tracking-tight text-[var(--text-strong)]">{cleanLabel(row.label)}</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 -mt-1 rounded-lg p-2 hover:bg-[var(--panel-subtle)]">
            <X size={22} />
          </button>
        </div>

        <div className="flex flex-wrap gap-x-9 gap-y-4">
          <div>
            <div className="text-sm text-[var(--text-muted)]">{isCurrentWeek ? "This week" : "Week"}</div>
            <div className="text-3xl font-bold tabular-nums" style={{ color: row.week.status ? STATUS[row.week.status].text : "var(--text-strong)" }}>
              {short(row.week.value, row.format, whole)}
            </div>
            <div className="mt-1 text-sm text-[var(--text-muted)]">{daysIn} of 7 days</div>
          </div>
          <div>
            <div className="text-sm text-[var(--text-muted)]">Target</div>
            <button type="button" onClick={onEditTarget} className="block text-left" title="Change the target">
              <span className="block text-3xl font-bold tabular-nums text-[var(--text-strong)] underline decoration-[var(--panel-border)] decoration-2 underline-offset-8">
                {row.goal === null ? "None" : short(row.goal, row.format, whole)}
              </span>
              <span className="mt-1 block text-sm text-[var(--text-muted)]">
                {row.goalDirection === null ? "Set a target" : row.goalDirection === "higher" ? "Higher is better" : "Lower is better"}
              </span>
            </button>
          </div>
          <div>
            <div className="text-sm text-[var(--text-muted)]">Owner</div>
            <div className="mt-1.5 text-base font-medium text-[var(--text-strong)]">{who || "No owner"}</div>
          </div>
        </div>

        <WeeksChart row={row} weekStart={weekStart} scorecardPath={scorecardPath} whole={whole} />

        <label className="block text-sm font-semibold text-[var(--text-strong)]">
          The plan
          <textarea rows={5} value={text} maxLength={5000} onChange={(e) => edit(setText)(e.target.value)} className={`${FIELD} mt-2 font-normal`} />
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-[var(--text-strong)]">
            Who
            <select value={who} onChange={(e) => edit(setWho)(e.target.value)} className={`${FIELD} mt-2 h-[52px] font-medium`}>
              <option value="">Nobody</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold text-[var(--text-strong)]">
            Back to green by
            <input type="date" value={by} min={easternDateString()} onChange={(e) => edit(setBy)(e.target.value)} className={`${FIELD} mt-2 h-[52px] font-medium`} />
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={!dirty || state === "saving"}
            className="rounded-xl bg-[var(--btn-active-bg)] px-5 py-2.5 text-sm font-semibold text-[var(--btn-active-fg)] disabled:opacity-40"
          >
            {state === "saving" ? "Saving..." : "Save plan"}
          </button>
          {state === "saved" && !dirty ? <span role="status" className="text-sm text-[var(--text-muted)]">Saved.</span> : null}
          {error ? <span role="alert" className="text-sm text-[var(--cell-red-text)]">{error}</span> : null}
        </div>
      </div>
    </dialog>
  );
}

const PLOT = 120;

/** One bar per week with the target as a dashed line. The last bar is the week on screen. */
function WeeksChart({ row, weekStart, scorecardPath, whole }: { row: ScorecardRow; weekStart: string; scorecardPath: string; whole: boolean }) {
  const { data, error } = useSWR<{ weeks: { weekStart: string; value: number | null }[] }>(
    `${scorecardPath}?weekStart=${weekStart}&history=${encodeURIComponent(row.key)}`,
    fetcher,
    { revalidateOnFocus: false },
  );
  if (error) return <p className="text-sm text-[var(--text-muted)]">Past weeks didn&apos;t load. Close this and open it again.</p>;
  if (!data) return <div className="grid h-[172px] place-items-center text-sm text-[var(--text-muted)]">Loading past weeks...</div>;

  const values = data.weeks.map((w) => w.value).filter((v): v is number => v !== null);
  const top = Math.max(row.goal ?? 0, ...values, 0) || 1;
  const height = (v: number) => Math.max(3, (Math.max(v, 0) / top) * PLOT);

  return (
    <div role="img" aria-label={`Last 8 weeks: ${data.weeks.map((w) => `${shortDate(w.weekStart)} ${short(w.value, row.format, whole)}`).join(", ")}`}>
      <div className="relative grid grid-cols-8 items-end gap-2" style={{ height: PLOT + 24 }}>
        {row.goal !== null && row.goal > 0 ? (
          <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed" style={{ bottom: (row.goal / top) * PLOT, borderColor: "#3f8a58" }} />
        ) : null}
        {data.weeks.map((w, i) => {
          const last = i === data.weeks.length - 1;
          const status = last ? row.week.status : cellStatus(w.value, row.goal, row.goalDirection, row.redAt ?? null);
          return (
            <div key={w.weekStart} className="relative z-10 flex flex-col items-center">
              <span className="mb-0.5 whitespace-nowrap rounded bg-[var(--panel-solid)] px-0.5 text-xs font-semibold tabular-nums text-[var(--text-strong)]">
                {short(w.value, row.format, whole)}
              </span>
              {w.value === null ? null : (
                <span className="block w-full rounded-t-md" style={{ height: height(w.value), background: status ? STATUS[status].text : "#8a8f98", opacity: last ? 1 : 0.5 }} />
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 grid grid-cols-8 gap-2 text-center text-xs text-[var(--text-muted)]">
        {data.weeks.map((w) => (
          <span key={w.weekStart} className="whitespace-nowrap">
            {shortDate(w.weekStart)}
          </span>
        ))}
      </div>
    </div>
  );
}
