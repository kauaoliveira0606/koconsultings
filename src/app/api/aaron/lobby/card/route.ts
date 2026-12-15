/** Admin preview of the daily Discord card (the proxy requires the dashboard login). */
import { lobbyCard } from "@/lib/lobby/cards";
import { latestSnapshot } from "@/lib/lobby/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await latestSnapshot("aaron");
  if (!snapshot) return Response.json({ error: "No scores yet" }, { status: 404 });
  return lobbyCard("daily", snapshot.board, null);
}
