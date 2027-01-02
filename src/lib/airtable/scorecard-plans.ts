import { AirtableError, airtableListAll, airtableListFresh, airtableReload, type AirtableRecord } from "@/lib/airtable/client";
import { OFFERS } from "@/lib/accountability";
import { easternDateString } from "@/lib/date-range";
import type { RowPlan, RowTarget, RowTargets } from "@/lib/scorecard-targets";

/** "Scorecard Plans" in each offer's base: one row per metric, written only by the Scorecard tab. */
const TABLES = {
  bronson: { baseId: "appiMw8gpaLv2WITA", tableId: "tbldvlzmpJmXJX5TX" },
  aaron: { baseId: "appuxfqSlDCFgNzn0", tableId: "tblP1qNkPlDZzDuI7" },
} as const;

export type PlanOffer = keyof typeof TABLES;

type Fields = {
  "Metric Key"?: string;
  "Target Edited"?: boolean;
  Target?: number;
  Better?: string;
  Plan?: string;
  Who?: string;
  "Back To Green By"?: string;
};

export type ScorecardEdits = { targets: RowTargets; plans: Record<string, RowPlan> };

function parse(records: AirtableRecord<Fields>[]): ScorecardEdits {
  const out: ScorecardEdits = { targets: {}, plans: {} };
  for (const { fields: f } of records) {
    const key = f["Metric Key"]?.trim();
    if (!key) continue;
    if (f["Target Edited"]) out.targets[key] = { goal: f.Target ?? null, direction: f.Better === "Lower" ? "lower" : "higher" };
    const plan = { text: f.Plan?.trim() ?? "", who: f.Who?.trim() ?? "", by: f["Back To Green By"]?.slice(0, 10) ?? null };
    if (plan.text || plan.who || plan.by) out.plans[key] = plan;
  }
  return out;
}

/**
 * `fresh` skips the cache, so the Scorecard shows a save right away. If Airtable
 * doesn't answer, the last copy is used, and with none the built-in targets are.
 */
export async function getScorecardEdits(offer: PlanOffer, fresh = false): Promise<ScorecardEdits> {
  const { baseId, tableId } = TABLES[offer];
  if (fresh) {
    try {
      return parse(await airtableListFresh<Fields>(baseId, tableId));
    } catch (err) {
      console.error(`Scorecard plans (${offer}), fresh read`, err);
    }
  }
  try {
    return parse(await airtableListAll<Fields>(baseId, tableId));
  } catch (err) {
    console.error(`Scorecard plans (${offer})`, err);
    return { targets: {}, plans: {} };
  }
}

/** Saves the target, the plan, or both; whatever isn't passed stays as it was. */
export async function saveScorecardEdit(offer: PlanOffer, key: string, label: string, edit: { target?: RowTarget; plan?: RowPlan }) {
  const { baseId, tableId } = TABLES[offer];
  const pat = process.env.AIRTABLE_PAT;
  if (!pat) throw new AirtableError("Missing AIRTABLE_PAT environment variable", 500);
  const fields = {
    "Metric Key": key,
    Metric: label,
    Updated: easternDateString(),
    ...(edit.target && {
      "Target Edited": true,
      Target: edit.target.goal,
      Better: edit.target.direction === "lower" ? "Lower" : "Higher",
    }),
    ...(edit.plan && { Plan: edit.plan.text, Who: edit.plan.who, "Back To Green By": edit.plan.by }),
  };
  const res = await fetch(`https://api.airtable.com/v0/${baseId}/${tableId}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    body: JSON.stringify({ performUpsert: { fieldsToMergeOn: ["Metric Key"] }, records: [{ fields }] }),
    cache: "no-store",
  });
  if (!res.ok) throw new AirtableError(`Saving the scorecard plan failed (${res.status})`, res.status);
  // The save is done; a failed cache refresh only means other tabs catch up a minute later.
  await airtableReload(baseId, tableId).catch((err) => console.error("Scorecard plans reload", err));
}

/** Not on the rosters (those are reps only), but ads and pages are theirs to fix. */
const NOT_REPS: Record<PlanOffer, string[]> = { bronson: ["Bronson", "Kaua"], aaron: ["Aaron", "Kaua"] };

/** Who a plan can be given to: everyone Active on the offer's Team Roster, plus the people above. */
export async function getPlanTeam(offer: PlanOffer): Promise<string[]> {
  const { baseId, rosterTableId } = OFFERS[offer];
  const rows = await airtableListAll<{ Name?: string; Active?: boolean }>(baseId, rosterTableId);
  return [...new Set([...NOT_REPS[offer], ...rows.filter((r) => r.fields.Active).map((r) => r.fields.Name?.trim() ?? "")])].filter(Boolean).sort();
}
