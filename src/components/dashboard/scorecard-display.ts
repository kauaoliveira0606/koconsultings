import { formatStatValue, type StatFormat } from "@/lib/format";
import type { ScorecardRow } from "@/lib/weekly-scorecard";

export const STATUS: Record<"green" | "yellow" | "red", { label: string; bg: string; text: string }> = {
  green: { label: "On track", bg: "#e3f1e6", text: "#22643a" },
  yellow: { label: "Watch", bg: "#fbefd0", text: "#855106" },
  red: { label: "Needs a plan", bg: "#f8e1dc", text: "#9c3222" },
};

/** `whole` drops the cents; the full number stays in the cell's tooltip. */
export function short(value: number | null, format: StatFormat, whole: boolean): string {
  if (value === null || !Number.isFinite(value)) return "–";
  if (format === "currency" && (whole || value === 0)) {
    return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  }
  return formatStatValue(value, format);
}

/** Cents only matter on small amounts. Decided per row so a row never mixes the two. */
export function wholeDollars(row: ScorecardRow): boolean {
  return [row.week.value, row.goal, ...row.days.map((d) => d.value)].some((v) => v !== null && Math.abs(v) >= 100);
}

export const cleanLabel = (label: string) => label.replace(/^↳\s*/, "");

export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export async function postScorecardEdit(path: string, body: unknown): Promise<void> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return;
  const error = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
  throw new Error(error ?? "Couldn't save, try again.");
}
