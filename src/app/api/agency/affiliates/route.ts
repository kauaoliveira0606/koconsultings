import { buildTracker, loadTracker } from "@/lib/affiliate-tracker";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Affiliate Tracker data. ?start=&end= (YYYY-MM-DD, both optional = all time), ?account=all|<slug>, ?brand=all|<brand>, ?fresh=1 skips the 5-minute cache. */
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const start = DAY.test(p.get("start") ?? "") ? p.get("start") : null;
  const end = DAY.test(p.get("end") ?? "") ? p.get("end") : null;
  try {
    const data = await loadTracker(p.get("fresh") === "1");
    return Response.json(
      buildTracker(data, { start, end, account: p.get("account") || "all", brand: p.get("brand") || "all" })
    );
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
