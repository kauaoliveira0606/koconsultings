import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AaronShell } from "./AaronShell";
import { AaronSidebar } from "./AaronSidebar";
import { RangeProvider } from "@/lib/range-context";

export const metadata: Metadata = {
  title: "Aaron",
  description: "Aaron dashboard",
  icons: { icon: "/icon.png" },
  openGraph: { images: [] },
  twitter: { images: [] },
};

export default function AaronLayout({ children }: { children: ReactNode }) {
  return (
    <RangeProvider initialPreset="this_month">
      <AaronShell>
        <AaronSidebar />
        <main className="flex-1 overflow-x-hidden px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
      </AaronShell>
    </RangeProvider>
  );
}
