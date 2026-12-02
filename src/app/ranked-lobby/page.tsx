import type { Metadata } from "next";
import { LobbyView } from "./LobbyView";

export const metadata: Metadata = {
  title: "Remote Sales HQ Ranked Lobby",
  description: "Remote Sales HQ sales leaderboard",
  robots: { index: false, follow: false },
  icons: { icon: "/brand/aaron-logo.png" },
  openGraph: { title: "Remote Sales HQ Ranked Lobby", images: [] },
  twitter: { images: [] },
};

/** The team's link: /ranked-lobby?k=KEY (add &tv=1 for the office screen). */
export default async function Page({ searchParams }: { searchParams: Promise<{ k?: string; tv?: string }> }) {
  const { k = "", tv } = await searchParams;
  return <LobbyView k={k} tv={tv === "1"} />;
}
