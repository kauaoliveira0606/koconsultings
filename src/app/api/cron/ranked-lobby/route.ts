import { cronAllowed } from "@/lib/collectors";
import { postPayload, postsFor, postText, sendPost, type PostKind } from "@/lib/lobby/report";
import { LOBBY_CONFIG, LOBBY_OFFERS, isLobbyOffer, type LobbyOffer } from "@/lib/lobby/offers";
import { runLobby } from "@/lib/lobby/run";
import { addDays, et, sundayOf } from "@/lib/lobby/score";
import { getLastPost, saveLastPost } from "@/lib/lobby/store";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Ranked Lobby (vercel.json). Every 30 minutes it re-scores the board.
 * With ?post=1 it posts once a day at the offer's postHour Eastern (Aaron 7 AM, Bronson 6 AM; vercel.json fires two hours so one lands on it all year) to
 * Discord once a day: the daily recap, plus the week in review on Sundays and the final
 * standings on the 1st. ?dry=1 writes and posts nothing; add &show=daily|weekly|monthly to read that post.
 */
export async function GET(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const only = query.get("offer");
  // vercel.json runs one offer per call (?offer=aaron / bronson) so each gets the full 5 minutes; no offer = all.
  const offers = isLobbyOffer(only) ? [only] : LOBBY_OFFERS;
  const results: Record<string, unknown> = {};
  for (const offer of offers) results[offer] = await runOne(offer, query);
  const failed = Object.values(results).some((r) => (r as { error?: string }).error);
  return Response.json(offers.length === 1 ? results[offers[0]] : results, { status: failed ? 500 : 200 });
}

async function runOne(offer: LobbyOffer, query: URLSearchParams) {
  const dry = query.get("dry") === "1";
  const post = query.get("post") === "1";
  try {
    const now = new Date();
    const { day: today, hour } = et(now);
    // An offer with no Discord channel yet still gets scored; it just doesn't post.
    const url = LOBBY_CONFIG[offer].discordEnv.map((name) => process.env[name]).find(Boolean);
    const posting = post && !!url;
    if (posting && !dry) {
      if (hour !== LOBBY_CONFIG[offer].postHour) return { skipped: `not ${LOBBY_CONFIG[offer].postHour} AM Eastern` };
      if ((await getLastPost(offer)) === today) return { skipped: "already posted today" };
    }
    const kinds = posting ? postsFor(today) : [];
    const show = query.get("show") as PostKind | null;
    // The week that just ended on Sundays; a preview shows the week yesterday falls in.
    const weekStart = kinds.includes("weekly") || show === "weekly" ? sundayOf(addDays(today, -1)) : undefined;
    // The morning post reports the cycle yesterday belonged to (final standings on the 1st).
    const { board, week, calls, opps, stages } = await runLobby(offer, { dry, weekStart, reportDay: posting ? addDays(today, -1) : undefined });
    if (dry) return { calls, opps, stages, board, report: show ? postText(show, board, week) : undefined, payload: show ? postPayload(show, board, week) : undefined };
    if (posting && url) {
      for (const kind of kinds) await sendPost(url, kind, board, week);
      await saveLastPost(offer, today);
    }
    return { ok: true, posted: posting, reps: board.reps.length, calls, opps };
  } catch (e) {
    console.error(`ranked lobby cron failed (${offer})`, e);
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
