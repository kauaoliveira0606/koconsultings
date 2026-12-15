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

/** The team's link: /ranked-lobby?k=KEY (add &tv=1 for the office screen, &o=bronson for Bronson). */
export default async function Page({ searchParams }: { searchParams: Promise<{ k?: string; tv?: string; o?: string }> }) {
  const { k = "", tv, o = "" } = await searchParams;
  return <LobbyView k={k} tv={tv === "1"} o={o} />;
}
