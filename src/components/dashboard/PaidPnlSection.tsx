"use client";

import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { useSectionData } from "@/lib/use-section-data";
import { formatStatValue } from "@/lib/format";
import type { PaidPnl } from "@/lib/bronson-paid-pnl";

/** One line of the paid-traffic P&L. Costs show in red with a minus sign. */
function PnlCard({
  label,
  value,
  subtext,
  cost = false,
}: {
  label: string;
  value: number | undefined;
  subtext?: string;
  cost?: boolean;
}) {
  const formatted = formatStatValue(value, "currency");
  return (
    <div className="rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-4 backdrop-blur-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </div>
      <div
        className={`mt-2 text-2xl font-bold ${cost ? "text-red-400" : "text-[var(--text-strong)]"}`}
      >
        {cost && value ? `-${formatted}` : formatted}
      </div>
      {subtext ? (
        <div className="mt-1 text-xs text-[var(--text-muted)]">{subtext}</div>
      ) : null}
    </div>
  );
}

/**
 * Overview "PNL" for the selected range: what paid traffic brought in and
 * what came off it, then the same for organic. Low ticket
 * is true (portal-attributed) cash, with the logged figure alongside.
 */
export function PaidPnlSection({
  apiPath,
  range,
  offer = "bronson",
}: {
  offer?: "bronson" | "aaron";
  apiPath: string;
  range: RangeState;
}) {
  const { data } = useSectionData<PaidPnl>(apiPath, range);
  const money = (value: number | undefined) =>
    formatStatValue(value, "currency");
  const aaron = offer === "aaron";
  return (
    <>
      <DashboardSection title="PNL (Paid Traffic)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <PnlCard
            label="Cash Collected"
            value={data?.cash}
            subtext={`Low ticket ${money(data?.paidCashFrontEnd)} + affiliate ${money(data?.paidCashLowTicket)}${aaron ? "" : ` (${money(data?.loggedLowTicketPaid)} logged)`} + high ticket ${money(data?.paidCashHighTicket)}${data && data.paidCashAi + data.paidCashAddOns ? ` + past offers ${money(data.paidCashAi + data.paidCashAddOns)}` : ""}${data?.paidCashVip ? ` + past VIP ${money(data.paidCashVip)}` : ""}.`}
          />
          <PnlCard
            label="Sales Team Commission"
            value={data?.salesTeamCommission}
            subtext="Paid traffic only: 10% of affiliate (no self checkout), high ticket 10% closer + 5% setter if there was one, after fees."
            cost
          />
          <PnlCard label="Ad Spend" value={data?.adSpend} cost />
          <PnlCard
            label="Expenses"
            value={data?.expenses}
            subtext={aaron ? "Monthly bills, split 50/50 on their own. Not taken off the profit here." : "Monthly bills, booked on the 1st."}
            cost
          />
          <PnlCard
            label="Fees"
            value={data?.fees}
            subtext="2.5% processing on low and high ticket, plus 15% on financed high ticket deals. From October 2026."
            cost
          />
          <PnlCard
            label="Refunds + Chargebacks"
            value={data?.refunds}
            subtext="From the Scorecard form, split between paid and organic like the month's cash."
            cost
          />
          <PnlCard
            label="Paid Profit"
            value={data?.profit}
            subtext={aaron ? "Cash minus commission, ad spend, fees and refunds. Your 70% is taken on this." : "Cash minus commission, ad spend, expenses, fees and refunds."}
          />
        </div>
      </DashboardSection>

      <DashboardSection title="PNL (Organic)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <PnlCard
            label="Cash Collected"
            value={data?.organicCash}
            subtext="Affiliate + high ticket, plus any past offers in this range."
          />
          <PnlCard
            label="Fees"
            value={data?.organicFees}
            subtext="2.5% processing on high ticket, plus 15% on financed high ticket deals."
            cost
          />
          {aaron ? null : (
            <PnlCard
              label="Organic After Fees + Refunds"
              value={data ? data.organicCash - data.organicFees - data.organicRefunds : undefined}
              subtext="What your 20% is taken on."
            />
          )}
          <PnlCard
            label="Sales Team Commission"
            value={data?.organicCommission}
            subtext="Organic leads: 10% of affiliate (no self checkout), high ticket 10% closer + 5% setter if there was one, after fees."
            cost
          />
          <PnlCard
            label="Refunds + Chargebacks"
            value={data?.organicRefunds}
            subtext="Organic's share of the month's refunds."
            cost
          />
          <PnlCard
            label="Organic Profit"
            value={data?.organicProfit}
            subtext={aaron ? "Cash minus fees, commission and refunds. Your 30% is taken on this." : "Cash minus fees, commission and refunds."}
          />
          <PnlCard
            label="Affiliate"
            value={data?.organicCashLowTicket}
            subtext={aaron ? "As logged on the daily form." : `${money(data?.loggedLowTicketOrganic)} logged x ${formatStatValue(data?.lowTicketAttributionRate, "percent")} attribution.`}
          />
          <PnlCard label="High Ticket" value={data?.organicCashHighTicket} />
          {data?.organicCashVip ? <PnlCard label="Past VIP" value={data.organicCashVip} subtext="From before Dec 15." /> : null}
          {data && data.organicCashAi + data.organicCashAddOns ? (
            <PnlCard label="Past Offers" value={data.organicCashAi + data.organicCashAddOns} subtext="No longer running." />
          ) : null}
        </div>
      </DashboardSection>
    </>
  );
}
