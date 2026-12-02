import { cronAllowed } from "@/lib/collectors";
import { postPayload, postsFor, postText, sendPost, type PostKind } from "@/lib/lobby/report";
import { runLobby } from "@/lib/lobby/run";
import { addDays, et, sundayOf } from "@/lib/lobby/score";
import { getLastPost, saveLastPost } from "@/lib/lobby/store";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Ranked Lobby (vercel.json). Every 30 minutes it re-scores the board.
 * With ?post=1 (11:00 and 12:00 UTC, so one of them is 7 AM Eastern all year) it posts to
 * Discord once a day: the daily recap, plus the week in review on Sundays and the final
 * standings on the 1st. ?dry=1 writes and posts nothing; add &show=daily|weekly|monthly to read that post.
 */
export async function GET(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const dry = query.get("dry") === "1";
  const post = query.get("post") === "1";
  try {
    const now = new Date();
    const { day: today, hour } = et(now);
    if (post && !dry) {
      if (hour !== 7) return Response.json({ skipped: "not 7 AM Eastern" });
      if ((await getLastPost()) === today) return Response.json({ skipped: "already posted today" });
    }
    const kinds = post ? postsFor(today) : [];
    const show = query.get("show") as PostKind | null;
    // The week that just ended on Sundays; a preview shows the week yesterday falls in.
    const weekStart = kinds.includes("weekly") || show === "weekly" ? sundayOf(addDays(today, -1)) : undefined;
    // The morning post reports the cycle yesterday belonged to (final standings on the 1st).
    const { board, week, calls, opps } = await runLobby({ dry, weekStart, reportDay: post ? addDays(today, -1) : undefined });
    if (dry) return Response.json({ calls, opps, board, report: show ? postText(show, board, week) : undefined, payload: show ? postPayload(show, board, week) : undefined });
    if (post) {
      const url = process.env.DISCORD_AARON_LOBBY_WEBHOOK || process.env.DISCORD_AARON_CHAT_WEBHOOK;
      if (!url) throw new Error("Missing DISCORD_AARON_LOBBY_WEBHOOK");
      for (const kind of kinds) await sendPost(url, kind, board, week);
      await saveLastPost(today);
    }
    return Response.json({ ok: true, posted: post, reps: board.reps.length, calls, opps });
  } catch (e) {
    console.error("ranked lobby cron failed", e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
