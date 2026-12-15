import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "The Inner Table Leaderboard", robots: { index: false, follow: false } };

export default function LeaderboardLayout({ children }: { children: ReactNode }) {
  return children;
}
