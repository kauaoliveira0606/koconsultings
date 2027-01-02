"use client";

import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { AttributionSection } from "@/components/dashboard/AttributionSection";
import { MetricGroups } from "@/components/dashboard/MetricGroups";
import { RateColumns } from "@/components/dashboard/RateColumns";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import { useSectionData } from "@/lib/use-section-data";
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
};

type Props = {
  offer: Offer;
  range: RangeState;
  metrics: AffiliateMetrics | undefined;
  goals: GoalsConfig | undefined;
};

type SourceRates = {
  optIns: number;
  connected: number;
  rate: number | null;
  peopleClosed: number | null;
  closeRate: number | null;
  /** Everybody with a 1+ min call, any country. */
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
                  subtext: offer === "bronson" ? "Meta Ads leads in Cortana since Dec 31; Leads table before." : "From Cortana, or the daily form on days it has none.",
                  status: kpiStatus(metrics?.optInsPaid, goals?.optInsPaid, "higher"),
                  goal: kpiLabel(goals?.optInsPaid, "higher", "number"),
                },
                {
                  label: "Opt-Ins (Organic)",
                  value: metrics?.optInsOrganic,
                  format: "number",
                  subtext: offer === "bronson" ? "Every other source in Cortana since Dec 31; Leads table before." : "From Cortana, or the daily form on days it has none.",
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
                  subtext: offer === "bronson" ? "Ad spend ÷ paid leads, all campaigns in Cortana." : "Cortana or the daily form; if blank, ad spend ÷ paid opt-ins.",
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
                { label: "Signups", value: metrics?.base44Signups, format: "number", subtext: offer === "bronson" ? "Affiliate PCN, filled at 4 AM since Dec 31; daily form before." : "Affiliate PCN since Dec 31; daily form before." },
                { label: "Cash Collected", value: metrics?.base44Cash, format: "currency", subtext: offer === "bronson" ? "Affiliate PCN, filled at 4 AM since Dec 31; daily form before." : "Affiliate PCN since Dec 31; daily form before." },
                // Base44 is the only tool whose monthly / yearly split is tracked (user, 2027-01-01).
                {
                  label: "Yearly Split",
                  value: planSplit?.yearlyShare,
                  format: "percent",
                  subtext: planSplit
                    ? `${planSplit.yearly} yearly · ${planSplit.monthly} monthly${planSplit.unknown ? ` · ${planSplit.unknown} with no plan logged` : ""}.`
                    : "Yearly ÷ all Base44 deals on the Affiliate PCN.",
                  status: kpiStatus(planSplit?.yearlyShare, goals?.yearlyShare?.min, "higher"),
                  goal: kpiLabel(goals?.yearlyShare?.min, "higher", "percent"),
                },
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
            {
              title: "Connection Rate USA (Opt-Ins, Paid)",
              value: paidOptIns?.rate,
              formula: "Paid opt-ins with a 1+ min call ÷ paid opt-ins, US and Canada numbers only. Buyers not included.",
              status: kpiStatus(paidOptIns?.rate, goals?.connectionRate?.min, "higher"),
              goal: kpiLabel(goals?.connectionRate?.min, "higher", "percent"),
              inputs: [
                { label: "Connected", value: paidOptIns?.connected, note: connectionRate ? `Tracked since ${connectionRate.trackingStart}.` : undefined },
                { label: "Paid Opt-Ins", value: paidOptIns?.optIns },
              ],
            },
            {
              title: "Connection Rate USA (Opt-Ins, Organic)",
              value: connectionRate?.organic.rate,
              formula: "Organic leads with a 1+ min call ÷ organic opt-ins, US and Canada numbers only.",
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
          byRepPath={`${apiPath}/by-rep`}
          brandLabel="Base 44"
          theme="deepspace"
          goal={goals?.attributionRate?.min}
        />
      </DashboardSection>
      {offer === "bronson" ? (
        <DashboardSection title="Affiliate Attribution (Shopify)">
          <AttributionSection
            apiPath={`${apiPath}?tool=shopify`}
            brandLabel="Shopify"
            theme="deepspace"
            note="Shopify sales on the partner site ÷ Shopify deals logged in Affiliate PCN. Shopify starts as a free trial, so a deal counts 4 days after it was logged, and its sale is matched back to the day it was logged."
          />
        </DashboardSection>
      ) : null}
      <DashboardSection title="Affiliate Attribution (GoHighLevel)">
        <AttributionSection
          apiPath={`${apiPath}?tool=gohighlevel`}
          brandLabel="GoHighLevel"
          theme="deepspace"
          note="GoHighLevel sales on the partner site ÷ GoHighLevel deals logged in Affiliate PCN. Updates daily, counted through yesterday."
        />
      </DashboardSection>
    </>
  );
}
