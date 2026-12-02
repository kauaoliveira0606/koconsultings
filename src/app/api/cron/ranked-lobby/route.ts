import { cronAllowed } from "@/lib/collectors";
import { lobbyCard, type CardKind } from "@/lib/lobby/cards";
import { postCard, postsFor } from "@/lib/lobby/report";
import { runLobby } from "@/lib/lobby/run";
import { addDays, et, sundayOf } from "@/lib/lobby/score";
import { getLastPost, saveLastPost } from "@/lib/lobby/store";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Ranked Lobby (vercel.json). Every 30 minutes it re-scores the board.
 * With ?post=1 (11:00 and 12:00 UTC, so one of them is 7 AM Eastern all year) it posts to
 * Discord once a day: the daily recap, plus the week in review on Sundays and the final
 * standings on the 1st. ?dry=1 writes and posts nothing; add &card=daily|weekly|monthly to see the image.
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
    const card = query.get("card") as CardKind | null;
    // The week that just ended on Sundays; a preview shows the week yesterday falls in.
    const weekStart = kinds.includes("weekly") || card === "weekly" ? sundayOf(addDays(today, -1)) : undefined;
    // The morning post reports the cycle yesterday belonged to (final standings on the 1st).
    const { board, week, calls, opps } = await runLobby({ dry, weekStart, reportDay: post ? addDays(today, -1) : undefined });
    if (dry) return card ? lobbyCard(card, board, week, Number(query.get("page")) || 0) : Response.json({ calls, opps, board });
    if (post) {
      const url = process.env.DISCORD_AARON_LOBBY_WEBHOOK || process.env.DISCORD_AARON_CHAT_WEBHOOK;
      if (!url) throw new Error("Missing DISCORD_AARON_LOBBY_WEBHOOK");
      for (const kind of kinds) await postCard(url, kind, board, week);
      await saveLastPost(today);
    }
    return Response.json({ ok: true, posted: post, reps: board.reps.length, calls, opps });
  } catch (e) {
    console.error("ranked lobby cron failed", e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
