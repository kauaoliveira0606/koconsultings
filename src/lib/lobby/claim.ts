/** A rep claims a cold deal. The bonus pays only if they dial it and it books or closes within the window. */
import { CLAIM_DAYS, MAX_ACTIVE_CLAIMS } from "./rules";
import { addClaim, getClaims, latestSnapshot, saveSnapshot } from "./store";

export async function claimDeal(body: { opportunityId?: string; repId?: string }): Promise<Response> {
  const fail = (error: string) => Response.json({ error }, { status: 400 });
  const snapshot = await latestSnapshot();
  const deal = snapshot?.board.cold.find((c) => c.id === body.opportunityId);
  const rep = snapshot?.board.reps.find((r) => r.id === body.repId);
  if (!snapshot || !deal || !rep) return fail("That deal or rep is no longer on the board. Refresh and try again.");
  if (deal.ownerId === rep.id) return fail("This one was yours. Another rep has to revive it.");
  const claims = await getClaims();
  const live = claims.filter((c) => Date.now() - Date.parse(c.at) < CLAIM_DAYS * 86400000);
  if (deal.claim || live.some((c) => c.opportunityId === deal.id)) return fail("Already claimed.");
  const mine = snapshot.board.cold.filter((c) => c.claim?.repId === rep.id).length;
  if (mine >= MAX_ACTIVE_CLAIMS) return fail(`You already hold ${MAX_ACTIVE_CLAIMS} claims. Work those first.`);
  const at = new Date().toISOString();
  await addClaim({ opportunityId: deal.id, repId: rep.id, ownerId: deal.ownerId, at, deal: deal.name, rep: rep.name });
  deal.claim = { repId: rep.id, rep: rep.name, expires: new Date(Date.parse(at) + CLAIM_DAYS * 86400000).toISOString() };
  await saveSnapshot(snapshot.board, snapshot.log);
  return Response.json({ ok: true, board: snapshot.board });
}
