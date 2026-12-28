"use client";

import { StatCard } from "@/components/dashboard/StatCard";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { RevenueBreakdown, addCash } from "@/components/dashboard/RevenueBreakdown";
import { OfferSplitSection } from "@/components/dashboard/OfferSplitSection";
import { SalesCycleSection } from "@/components/dashboard/SalesCycleSection";
import type { SalesCycleResponse } from "@/lib/sales-cycle";
import { AffiliateFunnelSections, AffiliateHealthSections, PlanSplitPanel } from "@/components/dashboard/AffiliateSections";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import { MetricGroups } from "@/components/dashboard/MetricGroups";
import { HeroStat } from "@/components/dashboard/HeroStat";
import { rangePeriodLabel } from "@/lib/range-label";
import { RateColumns } from "@/components/dashboard/RateColumns";
import { LiveCashToday } from "@/components/dashboard/LiveCashToday";
import { RangeFilterBar } from "@/components/dashboard/RangeFilterBar";
import { useSharedRange } from "@/lib/range-context";
import { useSectionData } from "@/lib/use-section-data";
import { formatStatValue } from "@/lib/format";
import type { GoalsConfig } from "@/lib/goals";

type MetricsResponse = {
  totalCashCollected: number | null;
  trueCashCollected: number | null;
  collectedPerBookedCallHT: number | null;
  cashCollectedPerOptInPaid: number | null;
  netCash: number | null;
  frontEndRoas: number | null;
  netRoas: number | null;
  processingFees: number | null;
  financingFees: number | null;
  financedCash: number | null;
  lowTicketCommission: number | null;
  highTicketCommission: number | null;
  adsActive: boolean;

  cashCollectedLowTicket: number | null;
  attributedCashLowTicket: number | null;
  cashCollectedLowTicketPaid: number | null;
  cashCollectedLowTicketOrganic: number | null;
  cashCollectedHighTicket: number | null;
  cashCollectedHighTicketPaid: number | null;
  cashCollectedHighTicketOrganic: number | null;
  adSpend: number | null;

  optInsPaid: number | null;
  optInsOrganic: number | null;
  optInDays: number | null;
  landingPageConnectRate: number | null;
  optInRate: number | null;
  base44Signups: number | null;
  base44Cash: number | null;
  costPerLeadPaid: number | null;

  pickups: number | null;
  dials: number | null;
  pickupRate: number | null;
  softwarePitched: number | null;
  pitchRate: number | null;
  sales: number | null;
  averageOrderValueLowTicket: number | null;
  averageOrderValueHighTicket: number | null;
  closeRateLowTicket: number | null;
  peopleClosed: number | null;
  connectionRate: number | null;

  highTicketCallsBooked: number | null;
  highTicketCallsShowed: number | null;
  highTicketShowRate: number | null;
  highTicketPitched: number | null;
  highTicketClosed: number | null;
  highTicketCloseRate: number | null;
  highTicketBookingRateFromLowTicket: number | null;
  highTicketPitchRate: number | null;
  softwareClosed: number | null;
  highTicketCallsPitched: number | null;
  newHighTicketCallsBooked: number | null;
  revenueHighTicket: number | null;

  cacLowTicketPaid: number | null;
  cacHighTicketPaid: number | null;
  leadToCloseRate: number | null;
  costPerCallHT: number | null;
  pnlCosts?: number | null;
  pnlMargin?: number | null;
  netCpaPaid?: number | null;
  disqualifiedCalls?: number | null;
  dqRate?: number | null;
  costPerLiveCallHT: number | null;
  costPerCallTracked?: boolean;
  avgDaysToClose: number | null;

  vslViews: number | null;
  vslPlayRate: number | null;
  vslEngagementRate: number | null;
  htVslViews: number | null;
  htVslPlayRate: number | null;
  htVslEngagementRate: number | null;
  funnelConversionRatePaid: number | null;
  funnelConversionRateOrganic: number | null;

  refundCount: number | null;
  refundDollars: number | null;
  chargebackCount: number | null;
  chargebackDollars: number | null;
  refundChargebackDollars: number | null;
  cashAfterRefunds: number | null;
  refundChargebackRate: number | null;
};

export default function OverviewPage() {
  const { range, setRange } = useSharedRange();
  const period = rangePeriodLabel(range);
  const { data: salesCycle } = useSectionData<SalesCycleResponse>("/api/aaron/overview/sales-cycle", range);

  const { data: metrics } = useSectionData<MetricsResponse>("/api/aaron/overview/metrics", range);
  const { data: goals } = useSectionData<GoalsConfig>("/api/aaron/goals", range);

  const adsActive = metrics?.adsActive ?? false;
  // Paid ROAS counts ALL paid cash: affiliate and high ticket, as split on the form.
  const paidCash = addCash(
    metrics?.cashCollectedLowTicketPaid,
    metrics?.cashCollectedHighTicketPaid
  );
  const paidRoas =
    paidCash !== null && metrics?.adSpend ? paidCash / metrics.adSpend : null;
  const notActive = "Not Active";

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[var(--text-strong)]">Overview</h1>
        <RangeFilterBar value={range} onChange={setRange} />
      </div>
      <DashboardSection title="Live Cash Today">
        <LiveCashToday apiPath="/api/aaron/overview/live-cash" />
      </DashboardSection>

      {/* TIER 1 — KEYSTONE METRICS as hero cards: the numbers that answer "scale or pull the brake" */}
      <DashboardSection title="Keystone Metrics">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <HeroStat
            label="Total Cash Collected"
            value={metrics?.totalCashCollected}
            format="currency"
            period={period}
            status={kpiStatus(metrics?.totalCashCollected, goals?.totalCashCollected, "higher")}
            goal={kpiLabel(goals?.totalCashCollected, "higher", "currency")}
            sub="Collected, not booked"
          />
          <HeroStat
            label="True Cash Collected"
            value={metrics?.trueCashCollected}
            format="currency"
            period={period}
            sub="Affiliate cash counted only if the portal tracked it"
          />
          <HeroStat
            label="Net Cash"
            value={metrics?.netCash}
            format="currency"
            period={period}
            sub="After ad spend, commissions and fees"
          />
          <HeroStat
            label="Paid ROAS"
            value={paidRoas}
            format="ratio"
            period={period}
            override={!adsActive ? notActive : undefined}
            status={adsActive ? kpiStatus(paidRoas, goals?.roasTotal?.min, "higher") : null}
            goal={adsActive ? kpiLabel(goals?.roasTotal?.min, "higher", "ratio") : null}
            sub="Paid cash ÷ ad spend"
          />
          <HeroStat
            label="Ad Spend"
            value={metrics?.adSpend}
            format="currency"
            period={period}
            sub="Meta, from the daily form"
          />
          <HeroStat
            size="md"
            label="Cash After Refunds"
            value={metrics?.cashAfterRefunds}
            format="currency"
            sub="Total cash collected − refunds and chargebacks"
          />
          <HeroStat
            size="md"
            label="Front-End ROAS"
            value={metrics?.frontEndRoas}
            format="ratio"
            override={!adsActive ? notActive : undefined}
            sub="Paid cash after fees ÷ ad spend"
          />
          <HeroStat
            size="md"
            label="Net ROAS"
            value={metrics?.netRoas}
            format="ratio"
            override={!adsActive ? notActive : undefined}
            sub="After fees and commissions"
          />
          <HeroStat
            size="md"
            label="Net CPA (Paid)"
            value={metrics?.netCpaPaid}
            format="currency"
            override={!adsActive ? notActive : undefined}
            sub="(Ad spend + commissions + fees) ÷ paid affiliate sales"
          />
          <HeroStat
            size="md"
            label="DQ Rate"
            value={metrics?.dqRate}
            format="percent"
            sub="Disqualified calls ÷ calls showed"
          />
          <HeroStat
            size="md"
            label="Cash / Booked Call (HT)"
            value={metrics?.collectedPerBookedCallHT}
            format="currency"
            sub="High ticket cash ÷ calls booked"
          />
          <HeroStat
            size="md"
            label="Attributed Affiliate Cash"
            value={metrics?.attributedCashLowTicket}
            format="currency"
            sub={`Portal tracked · ${formatStatValue(metrics?.cashCollectedLowTicket, "currency")} logged`}
          />
          <HeroStat
            size="md"
            label="Cost Per Booked Call (Paid)"
            value={metrics?.costPerCallHT}
            format="currency"
            override={!adsActive ? notActive : metrics?.costPerCallTracked === false ? "N/A" : undefined}
            sub="Ad spend ÷ paid calls booked · tracked from Oct 28"
          />
          <HeroStat
            size="md"
            label="Cost Per Live Call (Paid)"
            value={metrics?.costPerLiveCallHT}
            format="currency"
            override={!adsActive ? notActive : metrics?.costPerCallTracked === false ? "N/A" : undefined}
            sub="Ad spend ÷ paid calls that showed · tracked from Oct 28"
          />
          <HeroStat
            size="md"
            label="Show Rate"
            value={metrics?.highTicketShowRate}
            format="percent"
            status={kpiStatus(metrics?.highTicketShowRate, goals?.showRate?.min, "higher")}
            goal={kpiLabel(goals?.showRate?.min, "higher", "percent")}
            sub="Calls showed ÷ calls booked"
          />
          <HeroStat
            size="md"
            label="Close Rate"
            value={metrics?.highTicketCloseRate}
            format="percent"
            status={kpiStatus(metrics?.highTicketCloseRate, goals?.highTicketCloseRate?.min, "higher")}
            goal={kpiLabel(goals?.highTicketCloseRate?.min, "higher", "percent")}
            sub="HT deals closed ÷ calls showed"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-[var(--text-muted)]">
          <span>
            Affiliate commission this range:{" "}
            <span className="font-semibold text-[var(--text)]">
              {formatStatValue(metrics?.lowTicketCommission, "currency")}
            </span>
          </span>
          <span>
            High Ticket commission this range:{" "}
            <span className="font-semibold text-[var(--text)]">
              {formatStatValue(metrics?.highTicketCommission, "currency")}
            </span>
          </span>
          <span>
            Processing fees (2.5% of high ticket cash):{" "}
            <span className="font-semibold text-[var(--text)]">
              {formatStatValue(metrics?.processingFees, "currency")}
            </span>
          </span>
          <span>
            Financing fees (15% of {formatStatValue(metrics?.financedCash, "currency")} financed):{" "}
            <span className="font-semibold text-[var(--text)]">
              {formatStatValue(metrics?.financingFees, "currency")}
            </span>
          </span>
        </div>
      </DashboardSection>

      {/* PNL: cash in minus what came off it. */}
      <DashboardSection title="PNL">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard label="Cash Collected" value={metrics?.totalCashCollected} format="currency" subtext="Affiliate + high ticket." />
          <StatCard label="Ad Spend" value={metrics?.adSpend} format="currency" subtext="Meta, from the daily form." />
          <StatCard
            label="Commissions"
            value={(metrics?.lowTicketCommission ?? 0) + (metrics?.highTicketCommission ?? 0)}
            format="currency"
            subtext="Affiliate 10% + high ticket 15%."
          />
          <StatCard
            label="Fees"
            value={(metrics?.processingFees ?? 0) + (metrics?.financingFees ?? 0)}
            format="currency"
            subtext="Processing + financing."
          />
          <StatCard label="Net Profit" value={metrics?.netCash} format="currency" subtext="Cash − ad spend − commissions − fees." />
          <StatCard label="Profit Margin" value={metrics?.pnlMargin} format="percent" subtext="Net profit ÷ cash collected." />
        </div>
      </DashboardSection>

      {/* TIER 2 — REVENUE BREAKDOWN */}
      <DashboardSection title="Revenue Breakdown">
        <RevenueBreakdown
          lowTicketOrganic={metrics?.cashCollectedLowTicketOrganic}
          lowTicketPaid={metrics?.cashCollectedLowTicketPaid}
          highTicketOrganic={metrics?.cashCollectedHighTicketOrganic}
          highTicketPaid={metrics?.cashCollectedHighTicketPaid}
          revenueHighTicket={metrics?.revenueHighTicket}
          adSpend={metrics?.adSpend}
        />
      </DashboardSection>

      {/* LOW TICKET (Base44): opt-ins, then the setter funnel from dial to close. */}
      <AffiliateFunnelSections offer="aaron" range={range} metrics={metrics} goals={goals} />

      {/* UNIT ECONOMICS: what a customer costs against what they pay, per ticket. */}
      <DashboardSection title="Unit Economics">
        <MetricGroups
          groups={[
            {
              title: "Affiliate",
              metrics: [
                {
                  label: "CAC (Paid)",
                  value: metrics?.cacLowTicketPaid,
                  format: "currency",
                  override: !adsActive ? notActive : undefined,
                  subtext: "Ad spend ÷ affiliate sales from paid.",
                  // Good while a customer costs less than they pay (user, 2026-10-27): green at or under the
                  // affiliate AOV, red over it, no yellow; not a fixed $100.
                  status: adsActive
                    ? kpiStatus(metrics?.cacLowTicketPaid, metrics?.averageOrderValueLowTicket, "lower", metrics?.averageOrderValueLowTicket ?? null)
                    : null,
                  goal: adsActive ? kpiLabel(metrics?.averageOrderValueLowTicket, "lower", "currency") : null,
                },
                {
                  label: "Cash Collected / Opt-In (Paid)",
                  value: metrics?.cashCollectedPerOptInPaid,
                  format: "currency",
                  subtext: "Affiliate paid cash ÷ paid opt-ins.",
                },
                {
                  label: "AOV",
                  value: metrics?.averageOrderValueLowTicket,
                  format: "currency",
                  subtext: "Affiliate cash ÷ affiliate sales.",
                },
              ],
            },
            {
              title: "High Ticket",
              metrics: [
                {
                  label: "CAC (Paid)",
                  value: metrics?.cacHighTicketPaid,
                  format: "currency",
                  subtext: "Ad spend ÷ high ticket deals closed from paid.",
                },
                {
                  label: "AOV",
                  value: metrics?.averageOrderValueHighTicket,
                  format: "currency",
                  subtext: "High ticket cash ÷ high ticket deals closed.",
                },
                {
                  label: "Cost Per Call",
                  value: metrics?.costPerCallHT,
                  format: "currency",
                  override: !adsActive ? notActive : metrics?.costPerCallTracked === false ? "N/A" : undefined,
                  subtext: "Ad spend ÷ paid calls booked (Calendly, lead tagged paid).",
                },
                {
                  label: "Cost Per Live Call",
                  value: metrics?.costPerLiveCallHT,
                  format: "currency",
                  override: !adsActive ? notActive : metrics?.costPerCallTracked === false ? "N/A" : undefined,
                  subtext: "Ad spend ÷ paid calls that showed (Post Call Note after booking, not a no show).",
                },
              ],
            },
            {
              title: "Conversion",
              metrics: [
                {
                  label: "Lead-To-Close Rate",
                  value: metrics?.leadToCloseRate,
                  format: "percent",
                  subtext: "Individual people closed ÷ tracked leads.",
                },
                {
                  label: "Time To Close (Avg Days)",
                  value: salesCycle?.avgDays,
                  format: "number",
                  subtext: "Days from first opt-in to first close. Same as Avg Sales Cycle below.",
                },
                {
                  label: "Ascension Rate",
                  value: salesCycle?.ascensionRate,
                  format: "percent",
                  subtext: "Affiliate buyers in this range who have since closed high ticket ÷ affiliate buyers in this range. Matched by email.",
                },
              ],
            },
          ]}
        />
      </DashboardSection>

      {/* TIER 5 — HIGH-TICKET BACKEND */}
      <DashboardSection title="High-Ticket Backend">
        <RateColumns
          columns={[
            {
              title: "Show Rate",
              value: metrics?.highTicketShowRate,
              formula: "Calls Showed ÷ Calls Booked.",
              status: kpiStatus(metrics?.highTicketShowRate, goals?.showRate?.min, "higher"),
              goal: kpiLabel(goals?.showRate?.min, "higher", "percent"),
              inputs: [
                { label: "Calls Showed", value: metrics?.highTicketCallsShowed, note: "High Ticket Closer's EOD log." },
                { label: "Calls Booked", value: metrics?.highTicketCallsBooked, note: "High Ticket Closer's EOD log." },
              ],
            },
            {
              title: "Close Rate",
              value: metrics?.highTicketCloseRate,
              formula: "HT Deals Closed ÷ Calls Showed.",
              status: kpiStatus(metrics?.highTicketCloseRate, goals?.highTicketCloseRate?.min, "higher"),
              goal: kpiLabel(goals?.highTicketCloseRate?.min, "higher", "percent"),
              inputs: [
                { label: "Closed (HT)", value: metrics?.highTicketClosed, note: "Closed (PIF) or Payment Plan." },
                { label: "Calls Showed", value: metrics?.highTicketCallsShowed },
              ],
            },
            {
              title: "High Ticket Booking Pitch Rate",
              value: metrics?.highTicketPitchRate,
              formula: "Software Closes ÷ Pitched High Ticket Calls.",
              inputs: [
                { label: "Software Closes", value: metrics?.softwareClosed, note: "Setters' Affiliate EOD." },
                { label: "Pitched High Ticket Calls", value: metrics?.highTicketCallsPitched, note: "Setters' Affiliate EOD." },
              ],
            },
            {
              title: "Booking Rate (From Affiliate)",
              value: metrics?.highTicketBookingRateFromLowTicket,
              formula: "New High Ticket Calls Booked ÷ Software Closes.",
              inputs: [
                { label: "New HT Calls Booked", value: metrics?.newHighTicketCallsBooked, note: "Setters' Affiliate EOD." },
                { label: "Software Closes", value: metrics?.softwareClosed, note: "Setters' Affiliate EOD." },
              ],
            },
          ]}
        />

        <PlanSplitPanel offer="aaron" range={range} goals={goals} />
      </DashboardSection>

      <DashboardSection title="Offer Split & PIF Rate">
        <OfferSplitSection apiPath="/api/aaron/overview/offer-split" range={range} />
      </DashboardSection>

      <DashboardSection title="Sales Cycle">
        <SalesCycleSection apiPath="/api/aaron/overview/sales-cycle" range={range} period={period} />
      </DashboardSection>

      <AffiliateHealthSections offer="aaron" range={range} metrics={metrics} goals={goals} />

      <DashboardSection title="Refund / Chargeback">
        <MetricGroups
          groups={[
            {
              title: "Rate",
              metrics: [
                {
                  label: "Refund / Chargeback Rate",
                  value: metrics ? (metrics.refundChargebackRate ?? 0) : undefined,
                  format: "percent",
                  subtext: "(Refund $ + chargeback $) ÷ total cash collected.",
                },
              ],
            },
            {
              title: "Refunds",
              metrics: [
                { label: "Count", value: metrics ? (metrics.refundCount ?? 0) : undefined, format: "number" },
                { label: "Dollars", value: metrics ? (metrics.refundDollars ?? 0) : undefined, format: "currency" },
              ],
            },
            {
              title: "Chargebacks",
              metrics: [
                { label: "Count", value: metrics ? (metrics.chargebackCount ?? 0) : undefined, format: "number" },
                { label: "Dollars", value: metrics ? (metrics.chargebackDollars ?? 0) : undefined, format: "currency" },
              ],
            },
          ]}
        />
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          {metrics && !metrics.refundCount && !metrics.chargebackCount && !metrics.refundChargebackDollars
            ? "No refunds or chargebacks logged in this range. "
            : ""}
          From the Refunds table in Airtable.
        </p>
      </DashboardSection>


    </div>
  );
}
