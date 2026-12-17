"use client";

import { HeroStat } from "@/components/dashboard/HeroStat";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import type { BronsonWhopResponse } from "@/lib/bronson-whop";
import { formatStatValue } from "@/lib/format";
import { useSectionData } from "@/lib/use-section-data";

const API = "/api/bronson/overview/whop";
const PANEL = "min-w-0 rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-5 backdrop-blur-sm";
const PANEL_TITLE = "mb-4 text-sm font-semibold text-white";
const HEAD = "px-3 py-2.5 text-[13px] font-semibold text-white";

const shortDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Said instead of numbers when Whop can't be read, so a failure never looks like zero sales. */
function problem(data: BronsonWhopResponse | undefined, error: unknown): string | null {
  if (data && !data.configured) return "Whop isn't connected to the dashboard here, so these numbers can't load.";
  if (error && !data) return "Whop didn't answer. Refresh in a minute.";
  return null;
}

/** Bronson AI's live recurring revenue, from its Whop subscriptions. */
export function BronsonAiMrr({ range, period }: { range: RangeState; period: string | null }) {
  const { data, error } = useSectionData<BronsonWhopResponse>(API, range);
  const issue = problem(data, error);
  if (issue) return <p className="text-sm text-amber-300">{issue}</p>;
  const ai = data?.ai;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <HeroStat size="md" label="MRR" value={ai?.mrr} format="currency" period="Right now" sub="What active members pay every 30 days" />
      <HeroStat
        size="md"
        label="Active Members"
        value={ai?.active}
        format="number"
        period="Right now"
        sub={ai?.cancelling ? `${ai.cancelling} set to cancel at the end of their month` : "Paying on Whop"}
      />
      <HeroStat size="md" label="New Members" value={ai?.started} format="number" period={period} sub={`${ai?.ended ?? 0} ended in the same dates`} />
      <HeroStat size="md" label="Whop Cash" value={ai?.cash} format="currency" period={period} sub="First payments and renewals, after refunds" />
    </div>
  );
}

/** Templates and SOPs sold on their own, tracked like order bumps. */
export function AddOnOrders({ range, period }: { range: RangeState; period: string | null }) {
  const { data, error } = useSectionData<BronsonWhopResponse>(API, range);
  const issue = problem(data, error);
  if (issue) return <p className="text-sm text-amber-300">{issue}</p>;
  const a = data?.addOns;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <HeroStat size="md" label="Orders" value={a?.orders} format="number" period={period} sub="Every template and SOP bought" />
        <HeroStat
          size="md"
          label="Cash Collected"
          value={a?.cash}
          format="currency"
          period={period}
          sub={a?.refunds ? `After ${a.refunds} refund${a.refunds === 1 ? "" : "s"}` : "After refunds"}
        />
        <HeroStat size="md" label="Buyers" value={a?.buyers} format="number" period={period} sub="Different people who bought" />
        <HeroStat size="md" label="Average Order" value={a?.avgOrder} format="currency" period={period} sub="Cash ÷ orders" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={PANEL}>
          <div className={PANEL_TITLE}>By Product</div>
          <table className="w-full border-collapse text-sm text-white">
            <thead>
              <tr>
                <th className={`${HEAD} text-left`}>Product</th>
                <th className={`${HEAD} text-right`}>Orders</th>
                <th className={`${HEAD} text-right`}>Cash</th>
              </tr>
            </thead>
            <tbody>
              {(a?.products ?? []).map((p) => (
                <tr key={p.id} className="border-t border-white/[0.06]">
                  <td className="px-3 py-2.5 font-medium">{p.title}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{p.orders}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatStatValue(p.cash, "currency")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!a ? <p className="text-sm text-white">Loading...</p> : null}
        </div>

        <div className={PANEL}>
          <div className={PANEL_TITLE}>Orders</div>
          {!a ? (
            <p className="text-sm text-white">Loading...</p>
          ) : a.list.length === 0 ? (
            <p className="text-sm text-white">No template or SOP orders in these dates.</p>
          ) : (
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full border-collapse text-sm text-white">
                <thead className="sticky top-0 bg-[var(--panel-bg)]">
                  <tr>
                    <th className={`${HEAD} text-left`}>Date</th>
                    <th className={`${HEAD} text-left`}>Buyer</th>
                    <th className={`${HEAD} text-right`}>Cash</th>
                  </tr>
                </thead>
                <tbody>
                  {a.list.map((o) => (
                    <tr key={o.id} className="border-t border-white/[0.06]">
                      <td className="whitespace-nowrap px-3 py-2.5">{shortDate(o.date)}</td>
                      <td className="px-3 py-2.5">
                        <span className="font-medium">{o.buyer ?? "No name on Whop"}</span>
                        <span className="block text-xs">{o.product}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatStatValue(o.amount, "currency")}
                        {o.refunded ? <span className="block text-xs text-amber-300">Refunded</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <p className="text-sm text-[var(--text-strong)]">
        Straight from Whop: every product except Ecom MBA, the masterclass, Adventur LLC, Bronson AI and the $27 VIP upgrade (counted under VIP). New products show up on their own. Counts in Total Cash Collected, with a 2.4% transaction fee and no sales commission.
      </p>
    </div>
  );
}
