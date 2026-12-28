"use client";

import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { RevenueBreakdown, addCash } from "@/components/dashboard/RevenueBreakdown";
import { OfferSplitSection } from "@/components/dashboard/OfferSplitSection";
import { SalesCycleSection } from "@/components/dashboard/SalesCycleSection";
import type { SalesCycleResponse } from "@/lib/sales-cycle";
import { AddOnOrders, BronsonAiMrr } from "@/components/dashboard/BronsonWhopSections";
import { AffiliateFunnelSections, AffiliateHealthSections, PlanSplitPanel } from "@/components/dashboard/AffiliateSections";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import { MetricGroups } from "@/components/dashboard/MetricGroups";
import { HeroStat } from "@/components/dashboard/HeroStat";
import { rangePeriodLabel } from "@/lib/range-label";
import { RateColumns } from "@/components/dashboard/RateColumns";
import { PaidPnlSection } from "@/components/dashboard/PaidPnlSection";
import { LiveCashToday } from "@/components/dashboard/LiveCashToday";
import { PacePanel } from "@/components/berlin/PacePanel";
import { AlertsBanner } from "@/components/berlin/AlertsBanner";
import { LatestFeedback } from "@/components/berlin/LatestFeedback";
import { RangeFilterBar } from "@/components/dashboard/RangeFilterBar";
import { useSharedRange } from "@/lib/range-context";
import { useSectionData } from "@/lib/use-section-data";
import { formatStatValue } from "@/lib/format";
import type { GoalsConfig } from "@/lib/goals";

type MetricsResponse = {
  /** Templates and SOPs sold on Whop. */
  addOnCashPaid: number | null;
  addOnCashOrganic: number | null;
  totalCashCollected: number | null;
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
  highTicketCancelledCalls: number | null;
  highTicketCallsHeld: number | null;
  highTicketShowRateExCancelled: number | null;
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
  costPerLiveCallHT: number | null;
  avgDaysToClose: number | null;

  vslViews: number | null;
  vslPlayRate: number | null;
  vslEngagementRate: number | null;
  funnelConversionRatePaid: number | null;
  funnelConversionRateOrganic: number | null;

  webinar: { vipCash: number | null; vipCashPaid: number | null };
  bronsonAi: {
    price: number;
    sales: number | null;
    salesPaid: number | null;
    salesOrganic: number | null;
    cash: number | null;
    cashPaid: number | null;
    cashOrganic: number | null;
    churned: number | null;
    netNew: number | null;
    churnRate: number | null;
    lostMonthly: number | null;
    lostYearly: number | null;
    newMonthly: number | null;
  };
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
  const { data: salesCycle } = useSectionData<SalesCycleResponse>("/api/bronson/overview/sales-cycle", range);

  const { data: metrics } = useSectionData<MetricsResponse>("/api/bronson/overview/metrics", range);
  const { data: goals } = useSectionData<GoalsConfig>("/api/bronson/goals", range);

  const adsActive = metrics?.adsActive ?? false;
  // Paid ROAS counts ALL paid cash: affiliate, high ticket, Bronson AI and templates, plus VIP cash in ranges that reach back to the webinars.
  const paidCash = addCash(
    metrics?.cashCollectedLowTicketPaid,
    metrics?.cashCollectedHighTicketPaid,
    metrics?.webinar.vipCashPaid,
    metrics?.bronsonAi?.cashPaid,
    metrics?.addOnCashPaid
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
      <AlertsBanner />
      <LatestFeedback />
      <DashboardSection title="Live Cash Today">
        <LiveCashToday apiPath="/api/bronson/overview/live-cash" />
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
            label="Cash / Booked Call (HT)"
            value={metrics?.collectedPerBookedCallHT}
            format="currency"
            sub="High ticket cash ÷ calls booked"
          />
          <HeroStat
            size="md"
            label="High Ticket Cash"
            value={metrics?.cashCollectedHighTicket}
            format="currency"
            sub={`${formatStatValue(metrics?.cashCollectedHighTicketPaid, "currency")} paid · ${formatStatValue(metrics?.cashCollectedHighTicketOrganic, "currency")} organic`}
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
            override={!adsActive ? notActive : undefined}
            sub="Ad spend ÷ paid calls booked"
          />
          <HeroStat
            size="md"
            label="Cost Per Live Call (Paid)"
            value={metrics?.costPerLiveCallHT}
            format="currency"
            override={!adsActive ? notActive : undefined}
            sub="Ad spend ÷ paid calls that showed"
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
            label="Show Rate (Excl. Cancelled)"
            value={metrics?.highTicketShowRateExCancelled}
            format="percent"
            status={kpiStatus(metrics?.highTicketShowRateExCancelled, goals?.showRate?.min, "higher")}
            goal={kpiLabel(goals?.showRate?.min, "higher", "percent")}
            sub="Calls showed ÷ (booked − cancelled)"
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
            Processing fees (2.5% of high ticket, 2.4% of Bronson AI and templates):{" "}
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

      {/* TIER 2 — REVENUE BREAKDOWN */}
      <DashboardSection title="Revenue Breakdown">
        <RevenueBreakdown
          lowTicketOrganic={metrics?.cashCollectedLowTicketOrganic}
          lowTicketPaid={metrics?.cashCollectedLowTicketPaid}
          highTicketOrganic={metrics?.cashCollectedHighTicketOrganic}
          highTicketPaid={metrics?.cashCollectedHighTicketPaid}
          pastCash={metrics?.webinar.vipCash}
          pastCashPaid={metrics?.webinar.vipCashPaid}
          aiOrganic={metrics?.bronsonAi?.cashOrganic ?? null}
          aiPaid={metrics?.bronsonAi?.cashPaid ?? null}
          templatesOrganic={metrics?.addOnCashOrganic ?? null}
          templatesPaid={metrics?.addOnCashPaid ?? null}
          revenueHighTicket={metrics?.revenueHighTicket}
          adSpend={metrics?.adSpend}
        />
      </DashboardSection>

      {/* LOW TICKET (Base44): opt-ins, then the setter funnel from dial to close. */}
      <AffiliateFunnelSections offer="bronson" range={range} metrics={metrics} goals={goals} />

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
                  override: !adsActive ? notActive : undefined,
                  subtext: "Ad spend ÷ paid calls booked (Calendly, lead tagged paid).",
                },
                {
                  label: "Cost Per Live Call",
                  value: metrics?.costPerLiveCallHT,
                  format: "currency",
                  override: !adsActive ? notActive : undefined,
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
              title: "Show Rate (Excl. Cancelled)",
              value: metrics?.highTicketShowRateExCancelled,
              formula: "Calls Showed ÷ (Calls Booked − Cancelled Calls).",
              status: kpiStatus(metrics?.highTicketShowRateExCancelled, goals?.showRate?.min, "higher"),
              goal: kpiLabel(goals?.showRate?.min, "higher", "percent"),
              inputs: [
                { label: "Calls Showed", value: metrics?.highTicketCallsShowed, note: "Closer EOD log." },
                { label: "Calls Booked", value: metrics?.highTicketCallsBooked, note: "Closer EOD log." },
                { label: "Cancelled", value: metrics?.highTicketCancelledCalls, note: "Closer EOD log." },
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

        <PlanSplitPanel offer="bronson" range={range} goals={goals} />
      </DashboardSection>

      <DashboardSection title="Offer Split & PIF Rate">
        <OfferSplitSection apiPath="/api/bronson/overview/offer-split" range={range} />
      </DashboardSection>

      <DashboardSection title="Sales Cycle">
        <SalesCycleSection apiPath="/api/bronson/overview/sales-cycle" range={range} period={period} />
      </DashboardSection>

      {/* TEMPLATES & SOPS: sold on their own on Whop, tracked like order bumps. */}
      <DashboardSection title="Templates & SOPs">
        <AddOnOrders range={range} period={period} />
      </DashboardSection>

      {/* BRONSON AI: the monthly subscription, its own product. MRR is live from Whop; the rest is the form. */}
      <DashboardSection title="Bronson AI">
        <div className="mb-4">
          <BronsonAiMrr range={range} period={period} />
        </div>
        <MetricGroups
          groups={[
            {
              title: "Sales",
              metrics: [
                { label: "Sold", value: metrics?.bronsonAi?.sales, format: "number", subtext: "New subscriptions, paid + organic." },
                { label: "Sold (Paid)", value: metrics?.bronsonAi?.salesPaid, format: "number" },
                { label: "Sold (Organic)", value: metrics?.bronsonAi?.salesOrganic, format: "number" },
                { label: "Cash Collected", value: metrics?.bronsonAi?.cash, format: "currency", subtext: "Paid + organic." },
                { label: "Cash Collected (Paid)", value: metrics?.bronsonAi?.cashPaid, format: "currency" },
                { label: "Cash Collected (Organic)", value: metrics?.bronsonAi?.cashOrganic, format: "currency" },
                {
                  label: "New Monthly Billing",
                  value: metrics?.bronsonAi?.newMonthly,
                  format: "currency",
                  subtext: "Sold × $97: what the new subscribers add each month.",
                },
              ],
            },
            {
              title: "Churn",
              metrics: [
                { label: "Churned", value: metrics?.bronsonAi?.churned, format: "number", subtext: "Subscribers who cancelled." },
                {
                  label: "Lost Monthly Billing",
                  value: metrics?.bronsonAi?.lostMonthly,
                  format: "currency",
                  subtext: "Churned × $97: what we stop collecting every month.",
                },
                {
                  label: "Lost Over 12 Months",
                  value: metrics?.bronsonAi?.lostYearly,
                  format: "currency",
                  subtext: "Lost monthly billing × 12.",
                },
                {
                  label: "Net New Subscribers",
                  value: metrics?.bronsonAi?.netNew,
                  format: "number",
                  subtext: "Sold − churned.",
                },
                {
                  label: "Churn vs Sold",
                  value: metrics?.bronsonAi?.churnRate,
                  format: "percent",
                  subtext: "Churned ÷ sold in this range.",
                },
              ],
            },
          ]}
        />
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          The four cards on top come straight from Whop. Sold and churned below come from the Marketing Daily Metrics form (the closers&apos; EOD fills the Sold count on days the form left blank). For cash, each day uses the bigger of Whop and the form, never both. It counts in Total Cash Collected, ROAS, Net Cash and the paid / organic splits, with a 2.4% transaction fee and no sales commission.
        </p>
      </DashboardSection>

      <AffiliateHealthSections offer="bronson" range={range} metrics={metrics} goals={goals} />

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

      {/* Owner's own reference, not one of the offer's real stats — kept last. */}
      <PaidPnlSection apiPath="/api/bronson/overview/pnl" range={range} />

      <DashboardSection title="Pace">
        <PacePanel />
      </DashboardSection>
    </div>
  );
}
