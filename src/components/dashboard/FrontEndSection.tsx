"use client";

import { HeroStat } from "@/components/dashboard/HeroStat";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { FRONT_END_METRICS, type FrontEndStats } from "@/lib/front-end-metrics";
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
          {FRONT_END_METRICS.map((m) => (
            <HeroStat key={m.key} size="md" label={m.field} value={data?.[m.key]} format={m.format} period={period} sub={m.sub} />
          ))}
        </div>
      )}
    </DashboardSection>
  );
}
