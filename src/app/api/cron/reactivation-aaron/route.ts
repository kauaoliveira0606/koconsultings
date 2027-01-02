import { runReactivationCron } from "@/lib/reactivation-engine/cron";

/**
 * Aaron reactivation engine (old Base44 free kit opt-ins in the GHL
 * Base44 pipeline), every 5 minutes (vercel.json). Same steps for every offer;
 * nothing goes out while the engine is OFF on /aaron/reactivation.
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runReactivationCron("aaron", request);
}
