"use client";

import type { CSSProperties, ReactNode } from "react";
import { usePathname } from "next/navigation";

/** The Sales Team tab is all Ranked Lobby, so it is dark edge to edge (sidebar too); every other tab stays cream. */
const LOBBY_DARK = {
  "--app-bg": "#0a0e16",
  "--panel-bg": "#111726",
  "--panel-solid": "#111726",
  "--panel-subtle": "rgba(255,255,255,.05)",
  "--panel-border": "rgba(255,255,255,.09)",
  "--accent": "#22d3ee",
  "--btn-active-bg": "#22d3ee",
  "--btn-active-fg": "#000000",
  // No gray text (user rule): secondary text is bright white too.
  "--text-strong": "#ffffff",
  "--text": "#ffffff",
  "--text-muted": "#ffffff",
} as CSSProperties;

export function AaronShell({ children }: { children: ReactNode }) {
  const dark = usePathname()?.startsWith("/aaron/sales-team") ?? false;
  return (
    <div
      data-theme={dark ? "deepspace" : "cream"}
      data-palette={dark ? undefined : "blue"}
      data-lobby={dark ? "" : undefined}
      style={{ ...(dark ? LOBBY_DARK : null), background: "var(--app-bg)" }}
      className="flex min-h-screen flex-col text-[var(--text)] lg:flex-row"
    >
      {children}
    </div>
  );
}
