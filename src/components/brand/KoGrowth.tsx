import Link from "next/link";
import type { ReactNode } from "react";

export const KO_RED = "#DC2626";
export const KO_RED_LIGHT = "#EF4444";

/** The KO Growth "K arrow" mark, same as the hiring page. */
export function KoGrowthMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="16" fill={KO_RED} />
      <rect x="15" y="14" width="8" height="36" fill="#fff" />
      <path d="M23 35 41 50" stroke="#fff" strokeWidth="8" />
      <path d="M23 33 40 20" stroke="#fff" strokeWidth="8" />
      <path d="M33 13h17v17z" fill="#fff" />
    </svg>
  );
}

/** Page header for the KO Growth agency pages: logo, page name, live badge, links. */
export function KoGrowthHeader({ page, updated, links }: { page: string; updated?: string | null; links?: { href: string; label: string }[] }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <KoGrowthMark className="h-12 w-12 drop-shadow-[0_8px_30px_rgba(220,38,38,0.45)]" />
        <div className="leading-none">
          <div className="text-2xl font-black tracking-tight text-[#fff]">
            KO <span style={{ color: KO_RED_LIGHT }}>GROWTH</span>
          </div>
          <div className="mt-1.5 text-sm font-bold tracking-[0.25em] text-[#fff] uppercase">{page}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 rounded-full border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-1 text-sm font-semibold text-[#fff]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#DC2626] opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#DC2626]" />
          </span>
          Live{updated ? <span className="font-normal">· updated {updated}</span> : null}
        </span>
        {links?.map((l) => (
          <Link key={l.href} href={l.href} className="rounded-full border border-white/15 px-3 py-1 text-sm font-semibold text-[#fff] hover:border-[#DC2626] hover:bg-[#DC2626]/15">
            {l.label}
          </Link>
        ))}
      </div>
    </header>
  );
}

/** Rounded glass panel with a title and one plain-English line under it. */
export function KoPanel({ title, sub, action, children, className = "" }: { title?: string; sub?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-white/[0.04] p-6 ${className}`}>
      {title ? (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[#fff]">{title}</h2>
            {sub ? <p className="mt-0.5 text-sm text-[#fff]">{sub}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}
