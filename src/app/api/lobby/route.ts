/** The team's link to the Ranked Lobby (no dashboard login): needs the offer's key in the link. ?o=bronson for Bronson. */
import { isLobbyOffer, LOBBY_CONFIG, type LobbyOffer } from "@/lib/lobby/offers";
import { latestSnapshot } from "@/lib/lobby/store";

export const dynamic = "force-dynamic";

const denied = () => Response.json({ error: "This link is missing its key. Ask your manager for the lobby link." }, { status: 401 });

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const o = query.get("o");
  const offer: LobbyOffer = isLobbyOffer(o) ? o : "aaron";
  const key = process.env[LOBBY_CONFIG[offer].keyEnv];
  if (!key || query.get("k") !== key) return denied();
  const snapshot = await latestSnapshot(offer);
  return Response.json({ board: snapshot?.board ?? null });
}
