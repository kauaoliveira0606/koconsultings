/** Bronson's Ranked Lobby on the Leaderboard tab (same lobby, rewards and rules as Aaron's). */
import type { NextRequest } from "next/server";
import { lobbyGet, lobbyPost } from "@/lib/lobby/api";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export const GET = (request: NextRequest) => lobbyGet("bronson", request);
export const POST = (request: NextRequest) => lobbyPost("bronson", request);
