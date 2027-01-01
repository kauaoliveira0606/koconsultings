"use client";

import { HeroStat } from "@/components/dashboard/HeroStat";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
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

/** Bronson's ad and lead numbers from Cortana, totalled across every campaign. */
export function AdNumbersSection({ range, period, goals }: { range: RangeState; period: string | null; goals: GoalsConfig | undefined }) {
  const { data, error } = useSectionData<Record<string, number | null>>("/api/bronson/overview/ads", range);
  return (
    <DashboardSection title="Ads">
      {error && !data ? (
        <p className="text-sm text-amber-300">Cortana didn&apos;t answer. Refresh in a minute.</p>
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
                sub={m.sub}
                status={kpiStatus(value, target, direction, redAt)}
                goal={kpiLabel(target, direction, m.format)}
              />
            );
          })}
        </div>
      )}
    </DashboardSection>
  );
}
