/** Bronson's Cortana days and AI Store Unlock buyers since the front end's first sale, cached. */
import { cortanaBuyers, cortanaDay, type CortanaDay } from "@/lib/collectors";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { FRONT_END_FROM } from "@/lib/front-end-metrics";
import { cortanaFields } from "@/lib/scorecard-sync";
import { staleWhileRevalidate } from "@/lib/swr-cache";

const DAY = 24 * 60 * 60;

export type CortanaData = { days: [string, CortanaDay][]; buyers: Awaited<ReturnType<typeof cortanaBuyers>> };

/** Everything Cortana knows since the first sale. The last three finished days and today are always read live; older ones are kept for a day. */
export async function readCortana(): Promise<CortanaData> {
  const today = easternDateString();
  const recent = addDaysToDateString(today, -3);
  const dates: string[] = [];
  for (let d = FRONT_END_FROM; d <= today; d = addDaysToDateString(d, 1)) dates.push(d);
  const days: CortanaData["days"] = [];
  for (let i = 0; i < dates.length; i += 4) {
    days.push(
      ...(await Promise.all(
        dates.slice(i, i + 4).map(async (d): Promise<[string, CortanaDay]> => [
          d,
          d >= recent ? await cortanaDay(d) : await staleWhileRevalidate(`bronson-cortana-day-v2-${d}`, () => cortanaDay(d), DAY, 30 * DAY),
        ]),
      )),
    );
  }
  const [older, latest] = await Promise.all([
    staleWhileRevalidate("bronson-cortana-buyers", () => cortanaBuyers(FRONT_END_FROM), DAY, 2 * DAY),
    cortanaBuyers(recent > FRONT_END_FROM ? recent : FRONT_END_FROM),
  ]);
  return { days, buyers: [...new Map([...older, ...latest].map((b) => [b.id, b])).values()] };
}

export const cortanaData = () => staleWhileRevalidate("bronson-front-end-cortana-v2", readCortana, 5 * 60, DAY);

/** Front end cash per day that Cortana credits to Meta Ads. Empty if Cortana can't be read, so the totals still load. */
export async function frontEndAdCash(): Promise<Map<string, number>> {
  try {
    return new Map((await cortanaData()).days.map(([date, d]) => [date, d.sources.filter((s) => s.source.trim().toLowerCase() === "meta ads").reduce((n, s) => n + s.orderCash, 0)]));
  } catch (e) {
    console.error("Front end ad cash", e);
    return new Map();
  }
}

/** Ad spend and paid / organic leads per day since Cortana took over, today included. Empty if Cortana can't be read, so the other sources show. */
export async function getCortanaDays(): Promise<Map<string, { spend: number; paid: number; organic: number }>> {
  try {
    return new Map(
      (await cortanaData()).days
        .filter(([, d]) => d.sources.length)
        .map(([date, d]) => {
          const f = cortanaFields(d);
          return [date, { spend: f["Ad Spend Meta"] ?? 0, paid: f["Leads (Paid)"] ?? 0, organic: f["Leads (Organic)"] ?? 0 }];
        }),
    );
  } catch (e) {
    console.error("Cortana days", e);
    return new Map();
  }
}
