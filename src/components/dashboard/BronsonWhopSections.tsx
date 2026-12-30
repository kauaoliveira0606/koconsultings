"use client";

import { HeroStat } from "@/components/dashboard/HeroStat";
import type { RangeState } from "@/components/dashboard/RangeFilterBar";
import type { BronsonWhopResponse } from "@/lib/bronson-whop";
import { useSectionData } from "@/lib/use-section-data";

const API = "/api/bronson/overview/whop";

/** Said instead of numbers when Whop can't be read, so a failure never looks like zero sales. */
function problem(data: BronsonWhopResponse | undefined, error: unknown): string | null {
  if (data && !data.configured) return "Whop isn't connected to the dashboard here, so these numbers can't load.";
  if (error && !data) return "Whop didn't answer. Refresh in a minute.";
  return null;
}

/** Bronson AI's live recurring revenue, from its Whop subscriptions. */
export function BronsonAiMrr({ range, period }: { range: RangeState; period: string | null }) {
  const { data, error } = useSectionData<BronsonWhopResponse>(API, range);
  const issue = problem(data, error);
  if (issue) return <p className="text-sm text-amber-300">{issue}</p>;
  const ai = data?.ai;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <HeroStat size="md" label="MRR" value={ai?.mrr} format="currency" period="Right now" sub="What active members pay every 30 days" />
      <HeroStat
        size="md"
        label="Active Members"
        value={ai?.active}
        format="number"
        period="Right now"
        sub={ai?.cancelling ? `${ai.cancelling} set to cancel at the end of their month` : "Paying on Whop"}
      />
      <HeroStat size="md" label="New Members" value={ai?.started} format="number" period={period} sub={`${ai?.ended ?? 0} ended in the same dates`} />
      <HeroStat size="md" label="Whop Cash" value={ai?.cash} format="currency" period={period} sub="First payments and renewals, after refunds" />
    </div>
  );
}
