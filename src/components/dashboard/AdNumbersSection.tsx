"use client";

import { HeroStat } from "@/components/dashboard/HeroStat";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import type { StatFormat } from "@/lib/format";
import type { GoalsConfig } from "@/lib/goals";
import { useSectionData } from "@/lib/use-section-data";

/** `key` is the Airtable Scorecard column the 4 AM job fills with the same number. */
const METRICS: {
  key: string;
  label: string;
  format: StatFormat;
  sub: string;
  goal?: "costPerLeadMeta" | "adFrequency" | "cpm" | "linkClickThroughRate" | "landingPageConnectRate" | "hookRate" | "holdRate";
}[] = [
  { key: "Leads (Paid)", label: "Leads (Paid)", format: "number", sub: "All Meta campaigns." },
  { key: "Leads (Organic)", label: "Leads (Organic)", format: "number", sub: "Every source except Meta Ads." },
  { key: "Cost per Lead (Meta)", label: "Cost Per Lead (Meta)", format: "currency", sub: "Ad spend ÷ paid leads.", goal: "costPerLeadMeta" },
  { key: "Frequency", label: "Frequency", format: "ratio", sub: "Campaign level, daily average.", goal: "adFrequency" },
  { key: "CPM's", label: "CPM", format: "currency", sub: "Ad spend per 1,000 impressions.", goal: "cpm" },
  { key: "LCTR", label: "LCTR", format: "percent", sub: "Link clicks ÷ impressions.", goal: "linkClickThroughRate" },
  { key: "Cost per link click", label: "Cost Per Link Click", format: "currency", sub: "Ad spend ÷ link clicks." },
  { key: "Landing Page Connect Rate", label: "Landing Page Connect Rate", format: "percent", sub: "Landing page views ÷ link clicks.", goal: "landingPageConnectRate" },
  { key: "Hook rate", label: "Hook Rate", format: "percent", sub: "3-second views ÷ impressions.", goal: "hookRate" },
  { key: "Hold Rate", label: "Hold Rate", format: "percent", sub: "ThruPlays ÷ 3-second views.", goal: "holdRate" },
];

/** Aaron's are Cortana's, or the daily form's on days it has none. */
const AARON_SUBS: Record<string, string> = {
  "Leads (Paid)": "From Cortana, or the daily form on days it has none.",
  "Leads (Organic)": "From Cortana, or the daily form on days it has none.",
  "Cost per Lead (Meta)": "Ad spend ÷ paid leads.",
  Frequency: "Daily average.",
};

/** Ad and lead numbers: Bronson's from Cortana, totalled across every campaign; Aaron's too once his is connected, the daily form until then. */
export function AdNumbersSection({ offer = "bronson", range, period, goals }: { offer?: "bronson" | "aaron"; range: RangeState; period: string | null; goals: GoalsConfig | undefined }) {
  const { data, error } = useSectionData<Record<string, number | null>>(`/api/${offer}/overview/ads`, range);
  return (
    <>
      {error && !data ? (
        <p className="text-sm text-amber-300">{offer === "bronson" ? "Cortana" : "Airtable"} didn&apos;t answer. Refresh in a minute.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {METRICS.map((m) => {
            const g = m.goal ? goals?.[m.goal] : null;
            const [target, direction, redAt] = !g ? [null, null, null] : "max" in g ? [g.max, "lower" as const, g.redAbove ?? null] : [g.min, "higher" as const, g.redBelow ?? null];
            const value = data ? (data[m.key] ?? null) : undefined;
            return (
              <HeroStat
                key={m.key}
                size="md"
                label={m.label}
                value={value}
                format={m.format}
                period={period}
                sub={offer === "aaron" ? (AARON_SUBS[m.key] ?? `${m.sub} Daily average.`) : m.sub}
                status={kpiStatus(value, target, direction, redAt)}
                goal={kpiLabel(target, direction, m.format)}
              />
            );
          })}
        </div>
      )}
    </>
  );
}
