"use client";

import { useEffect, useRef, useState } from "react";
import { cleanLabel, postScorecardEdit } from "@/components/dashboard/scorecard-display";
import type { StatFormat } from "@/lib/format";
import type { GoalDirection, ScorecardRow } from "@/lib/weekly-scorecard";

const UNIT: Record<StatFormat, string> = { percent: "%", currency: "$", duration: "min", ratio: "x", number: "" };

/** Costs and wait times are better low; everything else starts on higher. */
function guessDirection(row: ScorecardRow): GoalDirection {
  return row.goalDirection ?? (/cost|cpa|cac|cpm|spend|speed|frequency/i.test(row.label) ? "lower" : "higher");
}

/** Small window to change one metric's target and which way is good. */
export function TargetEditor({ row, savePath, onClose, onSaved }: { row: ScorecardRow; savePath: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scale = row.format === "percent" ? 100 : 1;
  const [value, setValue] = useState(row.goal === null ? "" : String(Number((row.goal * scale).toFixed(4))));
  const [direction, setDirection] = useState<GoalDirection>(() => guessDirection(row));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const typed = value.trim().replace(/[$,%\s]/g, "");
    const number = typed === "" ? null : Number(typed);
    if (number !== null && !Number.isFinite(number)) return setError("The target must be a number.");
    setSaving(true);
    setError(null);
    try {
      const goal = number === null ? null : Number((number / scale).toFixed(6));
      await postScorecardEdit(savePath, { key: row.key, label: cleanLabel(row.label), target: { goal, direction } });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save, try again.");
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      aria-label={`Target for ${cleanLabel(row.label)}`}
      className="m-auto w-[calc(100%-2rem)] max-w-[400px] rounded-2xl border border-[var(--panel-border)] bg-[var(--panel-solid)] p-0 text-[var(--text)] shadow-2xl backdrop:bg-black/40"
    >
      <form onSubmit={save} className="p-6">
        <h3 className="text-lg font-semibold text-[var(--text-strong)]">{cleanLabel(row.label)}</h3>
        <label className="mt-4 block text-sm font-semibold text-[var(--text-strong)]">
          {row.weekly ? "Target for the full week" : "Target"}
          <span className="mt-1.5 flex items-center gap-2 rounded-xl border border-[var(--panel-border)] bg-white px-3">
            {UNIT[row.format] === "$" ? <span className="text-[var(--text-muted)]">$</span> : null}
            <input
              autoFocus
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="No target"
              className="w-full bg-transparent py-2.5 text-base font-medium outline-none"
            />
            {UNIT[row.format] && UNIT[row.format] !== "$" ? <span className="text-[var(--text-muted)]">{UNIT[row.format]}</span> : null}
          </span>
        </label>
        <div role="radiogroup" aria-label="Which way is better" className="mt-4 grid grid-cols-2 gap-2">
          {(["higher", "lower"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={direction === d}
              onClick={() => setDirection(d)}
              className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${
                direction === d
                  ? "border-transparent bg-[var(--btn-active-bg)] text-[var(--btn-active-fg)]"
                  : "border-[var(--panel-border)] text-[var(--text)] hover:bg-[var(--panel-subtle)]"
              }`}
            >
              {d === "higher" ? "↑ Higher is better" : "↓ Lower is better"}
            </button>
          ))}
        </div>
        {error ? <p role="alert" className="mt-3 text-sm text-[var(--cell-red-text)]">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold text-[var(--text)] hover:bg-[var(--panel-subtle)]">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="rounded-xl bg-[var(--btn-active-bg)] px-4 py-2 text-sm font-semibold text-[var(--btn-active-fg)] disabled:opacity-50">
            {saving ? "Saving..." : "Save target"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
