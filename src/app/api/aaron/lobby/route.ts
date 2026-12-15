/** Aaron's Ranked Lobby on the Sales Team tab; the handlers are shared with Bronson's Leaderboard. */
import type { NextRequest } from "next/server";
import { lobbyGet, lobbyPost } from "@/lib/lobby/api";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export const GET = (request: NextRequest) => lobbyGet("aaron", request);
export const POST = (request: NextRequest) => lobbyPost("aaron", request);
