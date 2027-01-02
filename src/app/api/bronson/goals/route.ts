import { getScorecardEdits } from "@/lib/airtable/scorecard-plans";
import { getGoals } from "@/lib/goals";
import { withTargets } from "@/lib/scorecard-targets";

// Targets can be edited on the Scorecard tab, so this is read per request (from the one-minute cache).
export const dynamic = "force-dynamic";

export async function GET() {
  const [goals, edits] = await Promise.all([getGoals(), getScorecardEdits("bronson")]);
  return Response.json(withTargets(goals, edits.targets));
}
