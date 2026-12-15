/**
 * The Ranked Lobby API for one offer (Aaron's Sales Team tab, Bronson's Leaderboard tab). Anyone
 * who can open the tab gets the board; settings, the scoring log, refresh and saving need the admin login.
 */
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE, SERVICE_TOKEN, roleFromCookies } from "@/lib/admin-gate";
import { lobbyLink, postText } from "@/lib/lobby/report";
import { DEFAULT_POINTS, SPIFF_METRICS, type Settings } from "@/lib/lobby/rules";
import { runLobby } from "@/lib/lobby/run";
import { getSettings, latestSnapshot, saveSettings } from "@/lib/lobby/store";
import type { LobbyOffer } from "@/lib/lobby/offers";
import type { PipelineInfo } from "@/lib/lobby/ghl";
import type { StageSets } from "@/lib/lobby/offers";

async function isAdmin(request: NextRequest) {
  if (request.cookies.get(ADMIN_COOKIE)?.value === SERVICE_TOKEN) return true;
  return (await roleFromCookies((name) => request.cookies.get(name)?.value)) === "admin";
}

export async function lobbyGet(offer: LobbyOffer, request: NextRequest) {
  if (!(await isAdmin(request))) {
    const snapshot = await latestSnapshot(offer);
    return Response.json({ admin: false, board: snapshot?.board ?? null, link: lobbyLink(offer) });
  }
  return adminView(offer);
}

async function adminView(offer: LobbyOffer, stages?: { stages: StageSets; pipelines: PipelineInfo[] }) {
  const [snapshot, settings] = await Promise.all([latestSnapshot(offer), getSettings(offer)]);
  return Response.json({
    admin: true,
    board: snapshot?.board ?? null,
    log: snapshot?.log ?? [],
    settings,
    link: lobbyLink(offer),
    preview: snapshot ? postText("daily", snapshot.board, null) : "",
    ...(stages ? { ghlStages: stages } : {}),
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
    weeklyBonusStart: input.weeklyBonusStart === undefined ? current.weeklyBonusStart : day(input.weeklyBonusStart),
    spiffText: words(input.spiffText, current.spiffText),
    spiffMetric: input.spiffMetric === undefined ? current.spiffMetric : input.spiffMetric in SPIFF_METRICS ? input.spiffMetric : "",
    rewardText: words(input.rewardText, current.rewardText),
    names: current.names,
    aliases: input.aliases && typeof input.aliases === "object" ? input.aliases : current.aliases,
    requireNotes: typeof input.requireNotes === "boolean" ? input.requireNotes : current.requireNotes,
  };
}

export async function lobbyPost(offer: LobbyOffer, request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  try {
    if (!(await isAdmin(request))) return Response.json({ error: "Admin login required" }, { status: 403 });
    if (body.action === "save") await saveSettings(offer, clean(body.settings ?? {}, await getSettings(offer)));
    else if (body.action !== "refresh") return Response.json({ error: "Unknown action" }, { status: 400 });
    const run = await runLobby(offer, { recheck: body.recheck === true });
    return await adminView(offer, { stages: run.stages, pipelines: run.pipelines });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
