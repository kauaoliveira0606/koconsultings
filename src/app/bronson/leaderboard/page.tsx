"use client";

/**
 * Bronson's Leaderboard tab (user, 2026-12-15): the same Ranked Lobby, rewards and rules as Aaron's
 * Sales Team tab, scored from Bronson's own Airtable forms and GoHighLevel. Reward quarters end
 * March 31, then every calendar quarter. The lobby is built for a dark page, so the tab gets one.
 */
import { LobbyPanel } from "@/components/lobby/LobbyPanel";

export default function LeaderboardPage() {
  return (
    <div data-lobby="" className="-mx-4 -my-6 min-h-screen px-4 py-6 sm:-mx-6 sm:px-6 lg:-mx-10 lg:-my-8 lg:px-10 lg:py-8" style={{ background: "#0a0e16", color: "#ffffff" }}>
      <LobbyPanel offer="bronson" />
    </div>
  );
}
