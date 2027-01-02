import type { ReactNode } from "react";

/** Everything about one offer under one large heading, so the three never mix. */
export function OfferGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-16 border-t border-[var(--panel-border)] pt-8">
      <h2 className="mb-6 text-2xl font-bold tracking-tight text-[var(--text-strong)]">{title}</h2>
      <div>{children}</div>
    </div>
  );
}
