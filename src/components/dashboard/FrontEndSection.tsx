"use client";

import { HeroStat } from "@/components/dashboard/HeroStat";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { FRONT_END_METRICS, frontEndGoal, type FrontEndStats } from "@/lib/front-end-metrics";
import { useSectionData } from "@/lib/use-section-data";

/** The $20 AI Store Unlock and its order bumps, from Cortana and Airtable. */
export function FrontEndSection({ range, period }: { range: RangeState; period: string | null }) {
  const { data, error } = useSectionData<FrontEndStats>("/api/bronson/overview/front-end", range);
  return (
    <DashboardSection title="Front End">
      {error && !data ? (
        <p className="text-sm text-amber-300">Cortana didn&apos;t answer. Refresh in a minute.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {FRONT_END_METRICS.map((m) => {
            const g = frontEndGoal(m.key);
            return (
              <HeroStat
                key={m.key}
                size="md"
                label={m.field}
                value={data?.[m.key]}
                format={m.format}
                period={period}
                sub={m.sub}
                status={kpiStatus(data?.[m.key], g?.goal, g?.direction ?? null, g?.redAt ?? null)}
                goal={kpiLabel(g?.goal, g?.direction ?? null, m.format)}
              />
            );
          })}
        </div>
      )}
    </DashboardSection>
  );
}
