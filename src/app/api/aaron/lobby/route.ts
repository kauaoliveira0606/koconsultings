/** Ranked Lobby inside the dashboard (admin login, see src/proxy.ts): board, settings, scoring log, refresh. */
import { claimDeal } from "@/lib/lobby/claim";
import { lobbyLink, morningReport } from "@/lib/lobby/report";
import { DEFAULT_POINTS, SPIFF_METRICS, type Settings } from "@/lib/lobby/rules";
import { runLobby } from "@/lib/lobby/run";
import { getSettings, latestSnapshot, saveSettings } from "@/lib/lobby/store";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET() {
  const [snapshot, settings] = await Promise.all([latestSnapshot(), getSettings()]);
  return Response.json({
    board: snapshot?.board ?? null,
    log: snapshot?.log ?? [],
    settings,
    link: lobbyLink(),
    preview: snapshot ? morningReport(snapshot.board, lobbyLink()) : "",
  });
}

function clean(input: Partial<Settings>, current: Settings): Settings {
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const words = (v: unknown, fallback: string) => (typeof v === "string" ? v.slice(0, 300) : fallback);
  const points = { ...current.points };
  for (const key of Object.keys(DEFAULT_POINTS) as (keyof typeof DEFAULT_POINTS)[]) {
    const n = Number(input.points?.[key]);
    if (input.points?.[key] !== undefined && Number.isFinite(n) && n >= 0) points[key] = n;
  }
  return {
    points,
    cycleStart: input.cycleStart === undefined ? current.cycleStart : day(input.cycleStart),
    cycleEnd: input.cycleEnd === undefined ? current.cycleEnd : day(input.cycleEnd),
    spiffText: words(input.spiffText, current.spiffText),
    spiffMetric: input.spiffMetric === undefined ? current.spiffMetric : input.spiffMetric in SPIFF_METRICS ? input.spiffMetric : "",
    rewardText: words(input.rewardText, current.rewardText),
    names: current.names,
    aliases: input.aliases && typeof input.aliases === "object" ? input.aliases : current.aliases,
    requireNotes: typeof input.requireNotes === "boolean" ? input.requireNotes : current.requireNotes,
  };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    if (body.action === "claim") return await claimDeal(body);
    if (body.action === "save") await saveSettings(clean(body.settings ?? {}, await getSettings()));
    else if (body.action !== "refresh") return Response.json({ error: "Unknown action" }, { status: 400 });
    await runLobby({ recheck: body.recheck === true });
    return await GET();
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
