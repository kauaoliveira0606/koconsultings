import { getPlanTeam, saveScorecardEdit, type PlanOffer } from "@/lib/airtable/scorecard-plans";
import type { RowPlan, RowTarget } from "@/lib/scorecard-targets";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const bad = (error: string) => Response.json({ error }, { status: 400 });

function readTarget(v: unknown): RowTarget | null {
  const t = v as Partial<RowTarget> | null;
  if (!t || (t.direction !== "higher" && t.direction !== "lower")) return null;
  if (t.goal !== null && (typeof t.goal !== "number" || !Number.isFinite(t.goal))) return null;
  return { goal: t.goal, direction: t.direction };
}

function readPlan(v: unknown): RowPlan | null {
  const p = v as Partial<RowPlan> | null;
  if (!p || typeof p.text !== "string" || typeof p.who !== "string") return null;
  if (p.by !== null && (typeof p.by !== "string" || !DAY.test(p.by))) return null;
  return { text: p.text.trim().slice(0, 5000), who: p.who.trim().slice(0, 100), by: p.by };
}

/** Saves a metric's target and plan from the Scorecard tab; GET lists who can own one. */
export function scorecardPlanRoute(offer: PlanOffer) {
  async function GET() {
    return Response.json({ team: await getPlanTeam(offer) });
  }
  async function POST(request: Request) {
    const b = (await request.json().catch(() => null)) as { key?: unknown; label?: unknown; target?: unknown; plan?: unknown } | null;
    if (!b || typeof b.key !== "string" || !/^[\w.]{1,60}$/.test(b.key)) return bad("Unknown metric.");
    const target = b.target === undefined ? undefined : readTarget(b.target);
    const plan = b.plan === undefined ? undefined : readPlan(b.plan);
    if (target === null) return bad("The target must be a number.");
    if (plan === null) return bad("Check the plan and the date.");
    if (!target && !plan) return bad("Nothing to save.");
    await saveScorecardEdit(offer, b.key, typeof b.label === "string" ? b.label.slice(0, 120) : b.key, { target, plan });
    return Response.json({ ok: true });
  }
  return { GET, POST };
}
