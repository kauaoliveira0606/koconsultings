"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";

type Expense = {
  id: string;
  tool: string;
  cost: number;
  month: string;
  paidByMe: boolean;
  carriedFrom?: string;
  baseline?: boolean;
};
type ExpensesResponse = { bronson: Expense[]; aaron: Expense[] };
type Offer = keyof ExpensesResponse;

const OFFERS: { key: Offer; label: string; dot: string }[] = [
  { key: "bronson", label: "Bronson", dot: "#f97316" },
  { key: "aaron", label: "Aaron", dot: "#38bdf8" },
];

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request to ${url} failed (${res.status})`);
  return res.json();
};

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

const sum = (list: Expense[] | undefined) => (list ?? []).reduce((t, e) => t + e.cost, 0);
const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const cell = "border border-[var(--panel-border)]";
const input =
  "w-full bg-transparent px-3 py-2 text-[var(--text-strong)] outline-none placeholder:text-[var(--text-muted)] focus:bg-white/10 disabled:opacity-50";

/**
 * The software sheet: every tool per client, edited in place and split 50/50.
 * A new month starts as a copy of the last one, and every save refreshes the
 * profit numbers on the Agency page.
 */
export function AgencyExpenses() {
  const [month, setMonth] = useState(currentMonth);
  const { data } = useSWR<ExpensesResponse>(`/api/agency/expenses?month=${month}`, fetcher);
  const { mutate } = useSWRConfig();
  const refreshAll = () => mutate((k) => typeof k === "string" && k.startsWith("/api/agency/"));
  const total = data ? sum(data.bronson) + sum(data.aaron) : null;
  const arrow =
    "rounded-md border border-[var(--panel-border)] px-2 py-1 text-[var(--text-muted)] hover:text-[var(--text-strong)] disabled:opacity-30";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-strong)]">Software expenses</h2>
          <p className="text-sm text-[var(--text-strong)]">
            {total === null ? "Loading..." : `${usd(total)} this month, your half ${usd(total / 2)}. Click any cell to change it.`}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} className={arrow} aria-label="Previous month">
            ‹
          </button>
          <span className="min-w-[9rem] text-center font-medium text-[var(--text-strong)]">{monthLabel(month)}</span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            disabled={month >= currentMonth()}
            className={arrow}
            aria-label="Next month"
          >
            ›
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {OFFERS.map((offer) => (
          <OfferSheet key={`${offer.key}-${month}`} offer={offer} month={month} expenses={data?.[offer.key]} onChange={refreshAll} />
        ))}
      </div>
    </div>
  );
}

function OfferSheet({
  offer,
  month,
  expenses,
  onChange,
}: {
  offer: (typeof OFFERS)[number];
  month: string;
  expenses: Expense[] | undefined;
  onChange: () => Promise<unknown>;
}) {
  const [tool, setTool] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const rows = expenses?.filter((e) => !e.baseline) ?? [];
  const estimate = expenses?.find((e) => e.baseline);
  const carriedFrom = rows.find((e) => e.carriedFrom)?.carriedFrom;
  const total = sum(expenses);
  const owed = sum(rows.filter((e) => e.paidByMe)) - sum(rows) / 2;
  const canAdd = tool.trim() !== "" && /\d/.test(cost) && !busy;

  async function send(method: "POST" | "PATCH" | "DELETE", body: object) {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/api/agency/expenses", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offer: offer.key, month, ...body }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await onChange();
      return true;
    } catch {
      setError(true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (canAdd && (await send("POST", { tool: tool.trim(), cost }))) {
      setTool("");
      setCost("");
    }
  }

  /** Saves a cell when you leave it; an empty or failed edit goes back to the saved value. */
  async function saveCell(el: HTMLInputElement, e: Expense, field: "tool" | "cost") {
    const saved = field === "tool" ? e.tool : e.cost.toFixed(2);
    const value = el.value.trim();
    if (value === saved) return;
    const valid = field === "tool" ? value !== "" : /\d/.test(value);
    if (!valid || !(await send("PATCH", { id: e.id, [field]: value }))) el.value = saved;
  }

  return (
    <div className="rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-5 backdrop-blur-sm">
      <div className="flex items-center gap-2 font-bold text-[var(--text-strong)]">
        <span className="h-2 w-2 rounded-full" style={{ background: offer.dot }} />
        {offer.label}
      </div>
      <p className="mt-1 text-sm text-[var(--text-strong)]">
        {!expenses
          ? "Loading..."
          : estimate
            ? `No tools entered, so a ${usd(estimate.cost)} estimate counts. Add a tool to replace it.`
            : carriedFrom
              ? `Copied from ${monthLabel(carriedFrom)}. Edits here don't change ${monthLabel(carriedFrom)}.`
              : `Saved for ${monthLabel(month)}.`}
      </p>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[30rem] border-collapse text-sm text-[var(--text-strong)] tabular-nums">
          <thead>
            <tr className="bg-white/5 text-left">
              <th className={`${cell} px-3 py-2`}>Tool</th>
              <th className={`${cell} w-28 px-3 py-2`}>Cost</th>
              <th className={`${cell} w-28 px-3 py-2`}>Paid by</th>
              <th className={`${cell} w-28 px-3 py-2`}>Your half</th>
              <th className={`${cell} w-10`} aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                {(["tool", "cost"] as const).map((field) => {
                  const value = field === "tool" ? e.tool : e.cost.toFixed(2);
                  return (
                    <td key={field} className={cell}>
                      <input
                        key={value}
                        defaultValue={value}
                        disabled={busy}
                        inputMode={field === "cost" ? "decimal" : undefined}
                        aria-label={field === "cost" ? `${e.tool} cost` : "Tool name"}
                        onBlur={(ev) => saveCell(ev.currentTarget, e, field)}
                        onKeyDown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()}
                        className={input}
                      />
                    </td>
                  );
                })}
                <td className={cell}>
                  <select
                    value={e.paidByMe ? "me" : "client"}
                    disabled={busy}
                    aria-label={`Who paid ${e.tool}`}
                    onChange={(ev) => send("PATCH", { id: e.id, paidByMe: ev.target.value === "me" })}
                    className={input}
                  >
                    <option value="me" className="text-black">You</option>
                    <option value="client" className="text-black">{offer.label}</option>
                  </select>
                </td>
                <td className={`${cell} px-3 py-2`}>{usd(e.cost / 2)}</td>
                <td className={`${cell} text-center`}>
                  <button
                    type="button"
                    onClick={() => send("DELETE", { id: e.id })}
                    disabled={busy}
                    className="px-2 py-1 hover:text-red-400 disabled:opacity-40"
                    aria-label={`Remove ${e.tool}`}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
            <tr>
              <td className={cell}>
                <input value={tool} onChange={(ev) => setTool(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && add()} placeholder="Add a tool" aria-label="New tool" className={input} />
              </td>
              <td className={cell}>
                <input value={cost} onChange={(ev) => setCost(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && add()} placeholder="0.00" inputMode="decimal" aria-label="New tool cost" className={input} />
              </td>
              <td className={cell} colSpan={3}>
                <button type="button" onClick={add} disabled={!canAdd} className="w-full px-3 py-2 text-left font-semibold disabled:opacity-40">
                  {busy ? "Saving..." : "Add"}
                </button>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-white/5 font-bold">
              <td className={`${cell} px-3 py-2`}>Total</td>
              <td className={`${cell} px-3 py-2`}>{usd(total)}</td>
              <td className={cell} />
              <td className={`${cell} px-3 py-2`}>{usd(total / 2)}</td>
              <td className={cell} />
            </tr>
          </tfoot>
        </table>
      </div>
      {rows.length > 0 ? (
        <p className="mt-3 text-sm font-semibold text-[var(--text-strong)]">
          {Math.abs(owed) < 0.005
            ? "Software is even this month."
            : owed > 0
              ? `${offer.label} owes you ${usd(owed)} for software.`
              : `You owe ${offer.label} ${usd(-owed)} for software.`}
        </p>
      ) : null}
      {error && <p className="mt-2 text-sm text-[var(--cell-red-text)]">Couldn&apos;t save, try again.</p>}
    </div>
  );
}
