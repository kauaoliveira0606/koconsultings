"use client";

import { HeroStat } from "@/components/dashboard/HeroStat";
import { kpiLabel, kpiStatus } from "@/components/dashboard/kpi-goal";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { AARON_FRONT_END_METRICS, FRONT_END_METRICS, frontEndGoal, type FrontEndStats } from "@/lib/front-end-metrics";
import type { GoalsConfig } from "@/lib/goals";
import { rowTarget } from "@/lib/scorecard-targets";
import { useSectionData } from "@/lib/use-section-data";

/** The $20 front end and what is sold right after it: Bronson's AI Store Unlock, Aaron's Remote Sales Playbook. */
export function FrontEndSection({ offer = "bronson", range, period, goals }: { offer?: "bronson" | "aaron"; range: RangeState; period: string | null; goals: GoalsConfig | undefined }) {
  const { data, error } = useSectionData<FrontEndStats>(`/api/${offer}/overview/front-end`, range);
  return (
    <DashboardSection title="Front End">
      {error && !data ? (
        <p className="text-sm text-amber-300">{offer === "bronson" ? "Cortana" : "Airtable"} didn&apos;t answer. Refresh in a minute.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {(offer === "bronson" ? FRONT_END_METRICS : AARON_FRONT_END_METRICS).map((m) => {
            const builtIn = frontEndGoal(m.key);
            const g = rowTarget(goals?.rowTargets, `frontEnd.${m.key}`, builtIn ?? { goal: null, direction: null });
            return (
              <HeroStat
                key={m.key}
                size="md"
                label={m.field}
                value={data?.[m.key]}
                format={m.format}
                period={period}
                sub={m.sub}
                status={kpiStatus(data?.[m.key], g.goal, g.direction, g.redAt)}
                goal={kpiLabel(g.goal, g.direction, m.format)}
              />
            );
          })}
        </div>
      )}
    </DashboardSection>
  );
}
