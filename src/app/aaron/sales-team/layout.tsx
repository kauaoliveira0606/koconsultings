import type { Metadata } from "next";
import type { ReactNode } from "react";

/** Open without a login, but kept out of search engines. */
export const metadata: Metadata = { title: "Remote Sales HQ Ranked Lobby", robots: { index: false, follow: false } };

export default function SalesTeamLayout({ children }: { children: ReactNode }) {
  return children;
}
