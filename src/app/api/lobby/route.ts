/** The team's link to the Ranked Lobby (no dashboard login): needs the key in the link. */
import { claimDeal } from "@/lib/lobby/claim";
import { latestSnapshot } from "@/lib/lobby/store";

export const dynamic = "force-dynamic";

const allowed = (request: Request) => {
  const key = process.env.AARON_LOBBY_KEY;
  return !!key && new URL(request.url).searchParams.get("k") === key;
};
const denied = () => Response.json({ error: "This link is missing its key. Ask your manager for the lobby link." }, { status: 401 });

export async function GET(request: Request) {
  if (!allowed(request)) return denied();
  const snapshot = await latestSnapshot();
  return Response.json({ board: snapshot?.board ?? null });
}

export async function POST(request: Request) {
  if (!allowed(request)) return denied();
  return claimDeal(await request.json().catch(() => ({})));
}
