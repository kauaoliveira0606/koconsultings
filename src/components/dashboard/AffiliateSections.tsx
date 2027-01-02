"use client";

import { StatCard } from "@/components/dashboard/StatCard";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { AttributionSection } from "@/components/dashboard/AttributionSection";
import { MetricGroups, type MetricGroup } from "@/components/dashboard/MetricGroups";
import { PieSplit } from "@/components/dashboard/PieSplit";
import { RateColumns } from "@/components/dashboard/RateColumns";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import { useSectionData } from "@/lib/use-section-data";
import { formatStatValue } from "@/lib/format";
import type { GoalsConfig } from "@/lib/goals";

/**
 * The low ticket (Base44 affiliate) half of the Overview, shared by Bronson and
 * Aaron: both run low ticket -> high ticket off the same tables.
 */
type Offer = "bronson" | "aaron";

type Num = number | null;
export type AffiliateMetrics = {
  optInsPaid: Num;
  optInsOrganic: Num;
  optInDays?: Num;
  costPerLeadPaid: Num;
  optInRate: Num;
  base44Signups: Num;
  base44Cash: Num;
  pickups: Num;
  dials: Num;
  pickupRate: Num;
  softwarePitched: Num;
  pitchRate: Num;
  sales: Num;
  closeRateLowTicket: Num;
  softwareClosed: Num;
  peopleClosed: Num;
  vslViews: Num;
  vslPlayRate: Num;
  vslEngagementRate: Num;
  htVslViews?: Num;
  htVslPlayRate?: Num;
  htVslEngagementRate?: Num;
  funnelConversionRatePaid: Num;
  funnelConversionRateOrganic: Num;
};

type Props = {
  offer: Offer;
  range: RangeState;
  metrics: AffiliateMetrics | undefined;
  goals: GoalsConfig | undefined;
};

type LeadSourcesResponse = {
  paidLeadsTracked: number;
  organicLeadsTracked: number;
  unattributedCash: number | null;
  unattributedCount: number;
  pcn: {
    totalLogged: number;
    matchedToLead: number;
    paidClosed: number;
    organicClosed: number;
  };
};

type SourceRates = {
  optIns: number;
  connected: number;
  rate: number | null;
  peopleClosed: number | null;
  closeRate: number | null;
  /** Everybody with a 1+ min call, any country (Bronson). */
  reached?: number;
};
type ConnectionRateResponse = { trackingStart: string; buyers?: Pick<SourceRates, "optIns" | "connected" | "rate">; paidOptIns?: Pick<SourceRates, "optIns" | "connected" | "rate">; paid: SourceRates; organic: SourceRates };

type PlanSplitResponse = {
  monthly: number;
  yearly: number;
  unknown: number;
  total: number;
  yearlyShare: number | null;
};

/** Opt-ins, then the setter funnel from dial to close, with paid and organic side by side. */
export function AffiliateFunnelSections({ offer, range, metrics, goals }: Props) {
  const { data: connectionRate } = useSectionData<ConnectionRateResponse>(
    `/api/${offer}/overview/connection-rate`,
    range
  );
  const { data: planSplit } = useSectionData<PlanSplitResponse>(`/api/${offer}/overview/plan-split`, range);
  const paidOptIns = connectionRate?.paidOptIns ?? connectionRate?.paid;
  const totalOptIns = metrics ? (metrics.optInsPaid ?? 0) + (metrics.optInsOrganic ?? 0) : null;
  return (
    <>
      <DashboardSection title="Affiliate Lead Flow">
        <MetricGroups
          groups={[
            {
              title: "Opt-Ins",
              metrics: [
                {
                  label: "Opt-Ins (Paid)",
                  value: metrics?.optInsPaid,
                  format: "number",
                  subtext: offer === "bronson" ? "Meta Ads leads in Cortana since Dec 31; Leads table before." : "Leads table, source = Paid.",
                  status: kpiStatus(metrics?.optInsPaid, goals?.optInsPaid, "higher"),
                  goal: kpiLabel(goals?.optInsPaid, "higher", "number"),
                },
                {
                  label: "Opt-Ins (Organic)",
                  value: metrics?.optInsOrganic,
                  format: "number",
                  subtext: offer === "bronson" ? "Every other source in Cortana since Dec 31; Leads table before." : "Leads table, source = Organic.",
                  status: kpiStatus(metrics?.optInsOrganic, goals?.optInsOrganic, "higher"),
                  goal: kpiLabel(goals?.optInsOrganic, "higher", "number"),
                },
                {
                  label: "Total Leads",
                  value: totalOptIns,
                  format: "number",
                  subtext: "Paid + organic opt-ins.",
                },
                {
                  label: "Average Daily Leads",
                  value: totalOptIns != null && metrics?.optInDays ? totalOptIns / metrics.optInDays : null,
                  format: "number",
                  subtext: metrics?.optInDays
                    ? `Total leads ÷ ${metrics.optInDays} ${metrics.optInDays === 1 ? "day" : "days"} in the selected dates.`
                    : "Total leads ÷ days in the selected dates.",
                },
                {
                  label: "Cost Per Lead (Paid)",
                  value: metrics?.costPerLeadPaid,
                  format: "currency",
                  subtext: offer === "bronson" ? "Ad spend ÷ paid leads, all campaigns in Cortana." : "From the daily form; if blank, ad spend ÷ paid opt-ins.",
                  status: kpiStatus(metrics?.costPerLeadPaid, goals?.costPerLeadMeta?.max, "lower", goals?.costPerLeadMeta?.redAbove ?? null),
                  goal: kpiLabel(goals?.costPerLeadMeta?.max, "lower", "currency"),
                },
                // Bronson's form no longer asks for it (user, 2027-01-01).
                ...(offer === "bronson"
                  ? []
                  : [
                    {
                      label: "Opt-In Rate (Paid)",
                      value: metrics?.optInRate,
                      format: "percent" as const,
                      subtext: "From the daily form.",
                      status: kpiStatus(metrics?.optInRate, goals?.optInRate?.min, "higher", goals?.optInRate?.redBelow ?? null),
                      goal: kpiLabel(goals?.optInRate?.min, "higher", "percent"),
                    },
                    ]),
              ],
            },
            {
              title: "Base44",
              metrics: [
                { label: "Signups", value: metrics?.base44Signups, format: "number", subtext: offer === "bronson" ? "Affiliate PCN, filled at 4 AM since Dec 31; daily form before." : "Daily form, logged per tool since Dec 24." },
                { label: "Cash Collected", value: metrics?.base44Cash, format: "currency", subtext: offer === "bronson" ? "Affiliate PCN, filled at 4 AM since Dec 31; daily form before." : "Daily form, logged per tool since Dec 24." },
                // Base44 is the only tool whose monthly / yearly split is tracked (user, 2027-01-01).
                ...(offer === "bronson"
                  ? [
                      {
                        label: "Yearly Split",
                        value: planSplit?.yearlyShare,
                        format: "percent" as const,
                        subtext: planSplit
                          ? `${planSplit.yearly} yearly · ${planSplit.monthly} monthly${planSplit.unknown ? ` · ${planSplit.unknown} with no plan logged` : ""}.`
                          : "Yearly ÷ all Base44 deals on the Affiliate PCN.",
                        status: kpiStatus(planSplit?.yearlyShare, goals?.yearlyShare?.min, "higher"),
                        goal: kpiLabel(goals?.yearlyShare?.min, "higher", "percent"),
                      },
                    ]
                  : []),
              ],
            },
          ]}
        />
      </DashboardSection>

      {/* TIER 4 — FRONT-END SALES CONVERSION: the setter funnel left to right, dial to close */}
      <DashboardSection title="Affiliate Sales Conversion">
        <RateColumns
          columns={[
            {
              title: "Pickup Rate",
              value: metrics?.pickupRate,
              formula: "Pickups ÷ Dials.",
              inputs: [
                { label: "Pickups", value: metrics?.pickups, note: "Setters' Affiliate EOD." },
                { label: "Dials", value: metrics?.dials },
              ],
            },
            ...(offer === "bronson"
              ? [
                  {
                    title: "Connection Rate USA (Buyers, Paid)",
                    value: connectionRate?.buyers?.rate,
                    formula: "Low ticket buyers with a 1+ min call since buying ÷ low ticket buyers, US and Canada numbers only, from GHL.",
                    status: kpiStatus(connectionRate?.buyers?.rate, goals?.connectionRate?.min, "higher"),
                    goal: kpiLabel(goals?.connectionRate?.min, "higher", "percent"),
                    inputs: [
                      { label: "Connected", value: connectionRate?.buyers?.connected },
                      { label: "Buyers", value: connectionRate?.buyers?.optIns },
                    ],
                  },
                ]
              : []),
            {
              title: offer === "bronson" ? "Connection Rate USA (Opt-Ins, Paid)" : "Connection Rate (Paid)",
              value: paidOptIns?.rate,
              formula: offer === "bronson" ? "Paid opt-ins with a 1+ min call ÷ paid opt-ins, US and Canada numbers only. Buyers not included." : "Paid leads with a 1+ min call ÷ paid opt-ins.",
              status: kpiStatus(paidOptIns?.rate, goals?.connectionRate?.min, "higher"),
              goal: kpiLabel(goals?.connectionRate?.min, "higher", "percent"),
              inputs: [
                { label: "Connected", value: paidOptIns?.connected, note: connectionRate ? `Tracked since ${connectionRate.trackingStart}.` : undefined },
                { label: "Paid Opt-Ins", value: paidOptIns?.optIns },
              ],
            },
            {
              title: offer === "bronson" ? "Connection Rate USA (Opt-Ins, Organic)" : "Connection Rate (Organic)",
              value: connectionRate?.organic.rate,
              formula: offer === "bronson" ? "Organic leads with a 1+ min call ÷ organic opt-ins, US and Canada numbers only." : "Organic leads with a 1+ min call ÷ organic opt-ins.",
              status: kpiStatus(connectionRate?.organic.rate, goals?.connectionRate?.min, "higher"),
              goal: kpiLabel(goals?.connectionRate?.min, "higher", "percent"),
              inputs: [
                { label: "Connected", value: connectionRate?.organic.connected, note: connectionRate ? `Tracked since ${connectionRate.trackingStart}.` : undefined },
                { label: "Organic Opt-Ins", value: connectionRate?.organic.optIns },
              ],
            },
            {
              title: "Affiliate Pitch Rate",
              value: metrics?.pitchRate,
              formula: "Software Pitched ÷ Pickups.",
              inputs: [
                { label: "Software Pitched", value: metrics?.softwarePitched, note: "Setters' Affiliate EOD." },
                { label: "Pickups", value: metrics?.pickups },
              ],
            },
            {
              title: "Close Rate (Affiliate)",
              value: metrics?.closeRateLowTicket,
              formula: "People Closed ÷ Pickups. A buyer who takes several tools counts once.",
              status: kpiStatus(metrics?.closeRateLowTicket, goals?.closeRateLowTicket?.min, "higher"),
              goal: kpiLabel(goals?.closeRateLowTicket?.min, "higher", "percent"),
              inputs: [
                { label: "People Closed", value: metrics?.peopleClosed, note: "Individual buyers on the Affiliate PCNs." },
                { label: "Pickups", value: metrics?.pickups },
                { label: "Deals Closed", value: metrics?.softwareClosed, note: "Every tool sold. Not used in the rate." },
              ],
            },
            {
              title: "Close Rate (Paid)",
              value: connectionRate?.paid.closeRate,
              formula: "Paid people closed ÷ paid leads with a 1+ min call.",
              status: kpiStatus(connectionRate?.paid.closeRate, goals?.closeRateLowTicket?.min, "higher"),
              goal: kpiLabel(goals?.closeRateLowTicket?.min, "higher", "percent"),
              inputs: [
                { label: "People Closed", value: connectionRate?.paid.peopleClosed },
                { label: "Connected", value: connectionRate?.paid.reached ?? connectionRate?.paid.connected },
              ],
            },
            {
              title: "Close Rate (Organic)",
              value: connectionRate?.organic.closeRate,
              formula: "Organic people closed ÷ organic leads with a 1+ min call.",
              status: kpiStatus(connectionRate?.organic.closeRate, goals?.closeRateLowTicket?.min, "higher"),
              goal: kpiLabel(goals?.closeRateLowTicket?.min, "higher", "percent"),
              inputs: [
                { label: "People Closed", value: connectionRate?.organic.peopleClosed },
                { label: "Connected", value: connectionRate?.organic.reached ?? connectionRate?.organic.connected },
              ],
            },
          ]}
        />
      </DashboardSection>
    </>
  );
}

/** What each partner site tracked against what the reps logged. One rate per tool, never mixed. */
export function AffiliateAttribution({ offer, goals }: Pick<Props, "offer" | "goals">) {
  const apiPath = `/api/${offer}/overview/attribution`;
  return (
    <>
      <DashboardSection title="Affiliate Attribution (Base 44)">
        <AttributionSection
          apiPath={apiPath}
          byRepPath={offer === "bronson" ? `${apiPath}/by-rep` : undefined}
          brandLabel="Base 44"
          theme="deepspace"
          goal={goals?.attributionRate?.min}
        />
      </DashboardSection>
      {offer === "bronson" ? (
        <>
          <DashboardSection title="Affiliate Attribution (Shopify)">
            <AttributionSection
              apiPath={`${apiPath}?tool=shopify`}
              brandLabel="Shopify"
              theme="deepspace"
              note="Shopify sales on the partner site ÷ Shopify deals logged in Affiliate PCN. Shopify starts as a free trial, so a deal counts 4 days after it was logged, and its sale is matched back to the day it was logged."
            />
          </DashboardSection>
          <DashboardSection title="Affiliate Attribution (GoHighLevel)">
            <AttributionSection
              apiPath={`${apiPath}?tool=gohighlevel`}
              brandLabel="GoHighLevel"
              theme="deepspace"
              note="GoHighLevel sales on the partner site ÷ GoHighLevel deals logged in Affiliate PCN. Updates daily, counted through yesterday."
            />
          </DashboardSection>
        </>
      ) : null}
    </>
  );
}

/** Funnel conversion, lead sources and portal attribution: the diagnostic half. */
export function AffiliateHealthSections({ offer, range, metrics, goals }: Props) {
  const { data: leadSources } = useSectionData<LeadSourcesResponse>(
    `/api/${offer}/overview/lead-sources`,
    range
  );
  // Bronson's opt-in page and application have no tracked VSL.
  const hasVsl = offer === "aaron";
  return (
    <>
      <DashboardSection title="Affiliate Funnel Health & Lead Sources (Diagnostic Only)">
        <p className="mb-3 text-sm text-[var(--text-muted)]">
          Check this tier when something upstream breaks — not part of the daily glance.
        </p>
        <MetricGroups
          groups={[
            ...(hasVsl
              ? ([
                  {
                    title: "VSL",
                    metrics: [
                      {
                        label: "VSL Views",
                        value: metrics?.vslViews,
                        format: "number",
                        status: kpiStatus(metrics?.vslViews, goals?.vslViews, "higher"),
                        goal: kpiLabel(goals?.vslViews, "higher", "number"),
                      },
                      {
                        label: "Play Rate",
                        value: metrics?.vslPlayRate,
                        format: "percent",
                        subtext: "Plays ÷ views, from VTurb.",
                        status: kpiStatus(metrics?.vslPlayRate, goals?.vslPlayRate?.min, "higher"),
                        goal: kpiLabel(goals?.vslPlayRate?.min, "higher", "percent"),
                      },
                      {
                        label: "Engagement Rate",
                        value: metrics?.vslEngagementRate,
                        format: "percent",
                        subtext: "From VTurb.",
                        status: kpiStatus(metrics?.vslEngagementRate, goals?.vslEngagementRate?.min, "higher"),
                        goal: kpiLabel(goals?.vslEngagementRate?.min, "higher", "percent"),
                      },
                      {
                        label: "Opt-In Rate (Paid)",
                        value: metrics?.optInRate,
                        format: "percent",
                        subtext: "Paid leads ÷ VSL views (the form's value when typed).",
                        status: kpiStatus(metrics?.optInRate, goals?.optInRate?.min, "higher", goals?.optInRate?.redBelow ?? null),
                        goal: [kpiLabel(goals?.optInRate?.min, "higher", "percent"), goals?.optInRate?.redBelow != null ? `under ${formatStatValue(goals.optInRate.redBelow, "percent")} is bad` : null].filter(Boolean).join(", ") || null,
                      },
                    ],
                  },
                  {
                    title: "High Ticket VSL",
                    metrics: [
                      {
                        label: "VSL Views",
                        value: metrics?.htVslViews,
                        format: "number",
                        subtext: "The /apply VSL, from VTurb.",
                      },
                      {
                        label: "Play Rate",
                        value: metrics?.htVslPlayRate,
                        format: "percent",
                        subtext: "Plays ÷ views, from VTurb.",
                      },
                      {
                        label: "Engagement Rate",
                        value: metrics?.htVslEngagementRate,
                        format: "percent",
                        subtext: "From VTurb.",
                      },
                    ],
                  },
                ] satisfies MetricGroup[])
              : []),
            {
              title: "Funnel Conversion",
              metrics: [
                {
                  label: "Paid",
                  value: metrics?.funnelConversionRatePaid,
                  format: "percent",
                  subtext: "Affiliate sales from paid ÷ paid opt-ins.",
                  status: kpiStatus(metrics?.funnelConversionRatePaid, goals?.funnelConversionRate?.min, "higher"),
                  goal: kpiLabel(goals?.funnelConversionRate?.min, "higher", "percent"),
                },
                {
                  label: "Organic",
                  value: metrics?.funnelConversionRateOrganic,
                  format: "percent",
                  subtext: "Affiliate sales from organic ÷ organic opt-ins.",
                  status: kpiStatus(metrics?.funnelConversionRateOrganic, goals?.funnelConversionRate?.min, "higher"),
                  goal: kpiLabel(goals?.funnelConversionRate?.min, "higher", "percent"),
                },
              ],
            },
            {
              title: "Lead Sources",
              metrics: [
                {
                  label: "Paid Leads (Tracked)",
                  value: leadSources?.paidLeadsTracked,
                  format: "number",
                  subtext: offer === "bronson" ? "Meta Ads leads in Cortana since Dec 31; Leads table before." : "Leads table, source = Paid.",
                },
                {
                  label: "Organic Leads (Tracked)",
                  value: leadSources?.organicLeadsTracked,
                  format: "number",
                  subtext: offer === "bronson" ? "Every other source in Cortana since Dec 31; Leads table before." : "Leads table, source = Organic.",
                },
              ],
            },
          ]}
        />
        <div className="mt-4 rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-4 text-sm backdrop-blur-sm">
          <p className="text-[var(--text)]">
            {leadSources ? (
              <>
                <span className="font-semibold">{leadSources.pcn.matchedToLead}</span>/
                {leadSources.pcn.totalLogged} Affiliate PCN calls in this range matched a lead by
                email ({leadSources.pcn.paidClosed} paid closes, {leadSources.pcn.organicClosed}{" "}
                organic closes attributed above).
              </>
            ) : null}
          </p>
          {leadSources?.unattributedCount ? (
            <p className="mt-2 text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text)]">
                {formatStatValue(leadSources.unattributedCash, "currency")}
              </span>{" "}
              from {leadSources.unattributedCount} closed{" "}
              {leadSources.unattributedCount === 1 ? "call" : "calls"}{" "}
              couldn&apos;t be matched to a lead email, so it&apos;s not counted above as Paid or
              Organic.
            </p>
          ) : null}
        </div>
      </DashboardSection>

      <AffiliateAttribution offer={offer} goals={goals} />
    </>
  );
}

/** Yearly / monthly plan split, from the Affiliate PCN. */
export function PlanSplitPanel({ offer, range, goals }: Pick<Props, "offer" | "range" | "goals">) {
  const { data: planSplit } = useSectionData<PlanSplitResponse>(`/api/${offer}/overview/plan-split`, range);
  return (
    <div className="mt-4">
      <div className="mb-2 text-xs font-semibold uppercase text-[var(--text-muted)]">
        Yearly / Monthly Plan Split
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] p-5 backdrop-blur-sm lg:col-span-2">
          {planSplit ? (
            <PieSplit
              unit={["close", "closes"]}
              emptyText="No monthly or yearly plans in this range."
              slices={[
                { key: "monthly", label: "Monthly Plans", value: planSplit.monthly, detail: "Affiliate PCN, Plan? = Monthly." },
                { key: "yearly", label: "Yearly Plans", value: planSplit.yearly, detail: "Affiliate PCN, Plan? = Yearly." },
                ...(planSplit.unknown > 0
                  ? [{ key: "unknown", label: "No Plan Logged", value: planSplit.unknown, detail: "Affiliate PCN with Plan? left blank." }]
                  : []),
              ]}
            />
          ) : (
            <p className="text-sm text-[var(--text-muted)]">Loading...</p>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <StatCard
            label="Yearly Share"
            value={planSplit?.yearlyShare}
            format="percent"
            size="lg"
            subtext="Yearly ÷ total PCN closes."
            status={kpiStatus(planSplit?.yearlyShare, goals?.yearlyShare?.min, "higher")}
            goal={kpiLabel(goals?.yearlyShare?.min, "higher", "percent")}
          />
          <StatCard
            label="Total Closes"
            value={planSplit?.total}
            format="number"
            size="lg"
            subtext="Monthly + Yearly + unclassified."
          />
        </div>
      </div>
    </div>
  );
}
