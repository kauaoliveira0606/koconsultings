import { smsPausedUntil, type RunReport } from "./engine";
import { SmsLimitError } from "./ghl";
import { runNoShowReplies, runNoShowTouches, runPendingSeats } from "./no-show";
import { nextSession, syncRegistrants, type MasterclassOffer } from "./show-rate";

/**
 * One run of an offer's cron (every 5 minutes, vercel.json): syncs masterclass registrants from GHL and runs
 * the no-show engine (texts after the class, saves seats for the next one). The show-up text engine is off for
 * good (user, 2026-12-06): no replies to registrants before class, no day-before callback. Nothing is sent while
 * the no-show switch is OFF (the offer's No-Shows tab).
 */
export async function runShowRateCron(offer: MasterclassOffer, request: Request): Promise<Response> {
  // Same gate as the reactivation crons.
  const secret = process.env.CRON_SECRET;
  const allowed = secret
    ? request.headers.get("authorization") === `Bearer ${secret}`
    : (request.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (!allowed) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  // Zoom is the only source of the date. With no upcoming session the registrant sync waits; the no-show engine still runs.
  const session = await nextSession(offer);
  const report: RunReport & { session: string; errors: string[]; synced?: { added: number; outcomes: number } } = {
    session: session?.label ?? "none in Zoom",
    firstTexts: 0,
    followUps: 0,
    replies: 0,
    skipped: {},
    errors: [],
  };
  // GHL's daily SMS limit was hit: only the steps that send no texts run until it lifts.
  const paused = await smsPausedUntil(offer);
  if (paused) report.skipped[`SMS limit, paused until ${new Date(paused).toISOString()}`] = 1;
  // Each step on its own, so a failed sync never blocks the replies.
  const steps = [
    ...(session
      ? [
          async () => {
            report.synced = await syncRegistrants(offer, session);
          },
        ]
      : []),
    ...(paused ? [] : [() => runNoShowReplies(offer, report)]),
    () => runPendingSeats(offer, report),
    ...(paused ? [] : [() => runNoShowTouches(offer, started + 240_000, report)]),
  ];
  for (const step of steps) {
    try {
      await step();
    } catch (e) {
      if (e instanceof SmsLimitError) {
        report.skipped["SMS limit hit, paused"] = 1;
        continue;
      }
      console.error(`show-rate cron step failed (${offer})`, e);
      report.errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return Response.json(report, { status: report.errors.length ? 500 : 200 });
}
