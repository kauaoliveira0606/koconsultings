/** Bronson's Cortana days and AI Store Unlock buyers since the front end's first sale, and Aaron's days, cached. */
import { cortanaBuyers, cortanaConnected, cortanaDay, type CortanaDay, type CortanaOffer } from "@/lib/collectors";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { FRONT_END_FROM } from "@/lib/front-end-metrics";
import { cortanaFields } from "@/lib/scorecard-sync";
import { staleWhileRevalidate } from "@/lib/swr-cache";

const DAY = 24 * 60 * 60;

export type CortanaData = { days: [string, CortanaDay][]; buyers: Awaited<ReturnType<typeof cortanaBuyers>> };

/** Every day since the first sale. The last three finished days and today are always read live; older ones are kept for a day. */
async function readDays(offer: CortanaOffer): Promise<CortanaData["days"]> {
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
          d >= recent ? await cortanaDay(d, offer) : await staleWhileRevalidate(`${offer}-cortana-day-v2-${d}`, () => cortanaDay(d, offer), DAY, 30 * DAY),
        ]),
      )),
    );
  }
  return days;
}

export async function readCortana(): Promise<CortanaData> {
  const recent = addDaysToDateString(easternDateString(), -3);
  const days = await readDays("bronson");
  const [older, latest] = await Promise.all([
    staleWhileRevalidate("bronson-cortana-buyers", () => cortanaBuyers(FRONT_END_FROM), DAY, 2 * DAY),
    cortanaBuyers(recent > FRONT_END_FROM ? recent : FRONT_END_FROM),
  ]);
  return { days, buyers: [...new Map([...older, ...latest].map((b) => [b.id, b])).values()] };
}

export const cortanaData = () => staleWhileRevalidate("bronson-front-end-cortana-v2", readCortana, 5 * 60, DAY);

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

/** Aaron's days, empty until his Cortana key is on Vercel (CORTANA_AARON_API_KEY) or when Cortana can't be read, so the typed numbers show. `live` skips the cache. */
export async function getAaronCortanaDays(live = false): Promise<Map<string, CortanaDay>> {
  if (!cortanaConnected("aaron")) return new Map();
  try {
    const days = live ? await readDays("aaron") : await staleWhileRevalidate("aaron-cortana-days", () => readDays("aaron"), 5 * 60, DAY);
    return new Map(days.filter(([, d]) => d.sources.length || d.campaigns.length));
  } catch (e) {
    console.error("Aaron Cortana days", e);
    return new Map();
  }
}
