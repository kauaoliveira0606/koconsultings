import { getScorecardEdits } from "@/lib/airtable/scorecard-plans";
import { getAaronGoals } from "@/lib/goals-aaron";
import { withTargets } from "@/lib/scorecard-targets";

// Targets can be edited on the Scorecard tab, so this is read per request (from the one-minute cache).
export const dynamic = "force-dynamic";

export async function GET() {
  const [goals, edits] = await Promise.all([getAaronGoals(), getScorecardEdits("aaron")]);
  return Response.json(withTargets(goals, edits.targets));
}
