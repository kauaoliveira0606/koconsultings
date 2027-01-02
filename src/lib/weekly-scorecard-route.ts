import type { NextRequest } from "next/server";
import { getScorecardEdits, type PlanOffer } from "@/lib/airtable/scorecard-plans";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { applyToGroups } from "@/lib/scorecard-targets";
import type { WeeklyScorecardPayload } from "@/lib/weekly-scorecard";

const HISTORY_WEEKS = 8;

/** Net ROAS needs extra reads: skip them, get the week's total only, or every day too. */
export type NetRoasMode = "off" | "week" | "full";

/**
 * ?weekStart= picks the week. With &history=<row key> it answers with that one
 * metric's value for the 8 weeks ending there instead (the plan panel's chart).
 */
export function weeklyScorecardRoute(
  offer: PlanOffer,
  load: () => Promise<(weekStart: string | null, netRoas: NetRoasMode) => Promise<WeeklyScorecardPayload>>,
) {
  return async function GET(request: NextRequest) {
    const weekStart = request.nextUrl.searchParams.get("weekStart");
    const historyKey = request.nextUrl.searchParams.get("history");

    if (historyKey) {
      const build = await load();
      const last = (await build(weekStart, "off")).weekStart;
      const starts = Array.from({ length: HISTORY_WEEKS }, (_, i) => addDaysToDateString(last, -7 * (HISTORY_WEEKS - 1 - i)));
      const weeks = await Promise.all(
        starts.map(async (start) => {
          const row = (await build(start, historyKey === "netRoas" ? "week" : "off")).groups.flatMap((g) => g.rows).find((r) => r.key === historyKey);
          return { weekStart: start, value: row?.week.value ?? null };
        }),
      );
      return Response.json({ weeks });
    }

    const [build, edits] = await Promise.all([load(), getScorecardEdits(offer, true)]);
    const payload = await build(weekStart, "full");
    const today = easternDateString();
    const completed = payload.dayDates.filter((d) => d < today).length;
    return Response.json({ ...payload, groups: applyToGroups(payload.groups, edits.targets, edits.plans, completed) });
  };
}
