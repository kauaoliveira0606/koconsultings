"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import type { RefundEntry } from "@/lib/airtable/refunds";
import { easternDateString } from "@/lib/date-range";

const FIELDS: { key: keyof RefundEntry; label: string; dollars: boolean }[] = [
  { key: "refundCount", label: "Refund Count", dollars: false },
  { key: "refundDollars", label: "Refund Dollars ($)", dollars: true },
  { key: "chargebackCount", label: "Chargeback Count", dollars: false },
  { key: "chargebackDollars", label: "Chargeback Dollars ($)", dollars: true },
];
type Draft = Partial<Record<keyof RefundEntry, string>>;

const inputClass =
  "w-full rounded-md border border-[var(--panel-border)] bg-[var(--panel-bg)] px-3 py-2 text-sm text-[var(--text-strong)]";

const fetcher = async (url: string): Promise<{ entry: RefundEntry | null }> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

/** Daily refunds and chargebacks. Saving a day again replaces that day's numbers. */
export function RefundForm({ apiPath, refreshPrefix }: { apiPath: string; refreshPrefix: string }) {
  const today = easternDateString(new Date());
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState<Draft>({});
  const [status, setStatus] = useState<{ saving?: boolean; saved?: boolean; error?: string }>({});
  const { mutate: refresh } = useSWRConfig();
  const { data, error, mutate } = useSWR(date ? `${apiPath}?date=${date}` : null, fetcher, { revalidateOnFocus: false });
  const saved = data?.entry ?? null;
  const shown = (key: keyof RefundEntry) => draft[key] ?? (saved ? String(saved[key]) : "");

  async function save() {
    setStatus({ saving: true });
    try {
      const entry = Object.fromEntries(FIELDS.map((f) => [f.key, Number(shown(f.key) || 0)]));
      const res = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, ...entry }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setStatus({ error: body?.error ?? "Couldn't save, try again." });
        return;
      }
      await mutate();
      setDraft({});
      setStatus({ saved: true });
      refresh((key) => typeof key === "string" && key.startsWith(refreshPrefix));
    } catch {
      setStatus({ error: "Couldn't save, try again." });
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-5"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <label className="text-sm text-[var(--text-muted)]">
          <span className="mb-1 block">Date</span>
          <input
            type="date"
            required
            max={today}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setDraft({});
              setStatus({});
            }}
            className={inputClass}
          />
        </label>
        {FIELDS.map((f) => (
          <label key={f.key} className="text-sm text-[var(--text-muted)]">
            <span className="mb-1 block">{f.label}</span>
            <input
              type="number"
              min="0"
              step={f.dollars ? "0.01" : "1"}
              inputMode={f.dollars ? "decimal" : "numeric"}
              placeholder="0"
              value={shown(f.key)}
              onChange={(e) => {
                setDraft({ ...draft, [f.key]: e.target.value });
                setStatus({});
              }}
              className={inputClass}
            />
          </label>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!data || status.saving}
          className="rounded-md bg-[var(--btn-active-bg)] px-4 py-2 text-sm font-medium text-[var(--btn-active-fg)] disabled:opacity-40"
        >
          {status.saving ? "Saving..." : saved ? "Update" : "Submit"}
        </button>
        <span role="status" className={`text-sm ${status.error ? "text-[var(--cell-red-text)]" : "text-[var(--text-muted)]"}`}>
          {status.error ??
            (status.saved
              ? "Saved."
              : error
                ? "Couldn't load this day. Refresh the page."
                : saved
                  ? "Already submitted for this day. Saving again replaces it."
                  : "")}
        </span>
      </div>
    </form>
  );
}
