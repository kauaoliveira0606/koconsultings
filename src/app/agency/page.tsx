"use client";

import Image from "next/image";
import { RangeFilterBar } from "@/components/dashboard/RangeFilterBar";
import { CashVsSpendChart } from "@/components/dashboard/CashVsSpendChart";
import { AgencyCashCalendar } from "@/components/dashboard/AgencyCashCalendar";
import { AgencyExpenses } from "@/components/dashboard/AgencyExpenses";
import { KoGrowthHeader, KoPanel, KO_RED } from "@/components/brand/KoGrowth";
import { useSharedRange } from "@/lib/range-context";
import { useSectionData } from "@/lib/use-section-data";
import { rangePeriodLabel } from "@/lib/range-label";

type ClientMetrics = {
  cash: number;
  adSpend: number;
  salesTeamPayout: number;
  expenses: number;
  fees: number;
  refunds: number;
  profit: number;
  agencyProfit: number;
  salesManagerCut: number;
  personalProfit: number;
};

type SplitInfo = {
  paidCash: number;
  paidCosts: number;
  paidProfit: number;
  paidRate: number;
  paidRateMixed: boolean;
  paidShare: number;
  organicNet: number;
  organicRate: number;
  paidLoss: number;
  organicShare: number;
  expenses: number;
  expenseShare: number | null;
  expenseCost: number;
};

type MetricsResponse = {
  pacing: {
    monthStart: string;
    through: string;
    daysElapsed: number;
    daysTotal: number;
    cashToDate: number;
    cash: number;
    myProfitToDate: number;
    bronsonShare: number;
    aaronShare: number;
    andyShare: number;
    myProfit: number;
  } | null;
  totalCashCollected: number;
  totalAdSpend: number;
  totalProfit: number;
  totalSalesTeamPayout: number;
  totalExpenses: number;
  totalFees: number;
  totalRefunds: number;
  totalAgencyProfit: number;
  salesManagerCut: number;
  myProfit: number;
  bronsonReimbursement: number;
  bronsonTotalOwed: number;
  bronsonSplit: {
    paidCash: number;
    paidCosts: number;
    paidProfit: number;
    paidShare: number;
    organicNet: number;
    paidLoss: number;
    organicShare: number;
    expenses: number;
    expenseCost: number;
  };
  splits: { aaron: SplitInfo; andy: SplitInfo };
  andyConnected: boolean;
  blendedRoas: number | null;
  clients: {
    bronson: ClientMetrics;
    aaron: ClientMetrics;
    andy: ClientMetrics;
  };
  byDay: { date: string; cash: number; adSpend: number }[];
};

const CLIENTS = {
  bronson: { name: "Bronson", logo: "/brand/bronson-logo.png", color: "#F97316" },
  aaron: { name: "Aaron", logo: "/brand/aaron-logo.png", color: "#60A5FA" },
  andy: { name: "Andy", logo: null, color: "#34D399" },
} as Record<string, { name: string; logo: string | null; color: string }>;

/* ------------------------------------------------------------------ format */

const money = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const minus = (v: number | undefined) => (v === undefined ? "—" : `−${money(Math.abs(v))}`);
const signed = (v: number | undefined) => (v === undefined ? "—" : v < 0 ? `−${money(Math.abs(v))}` : money(v));

/* ------------------------------------------------------------------ pieces */

function Logo({ src, name, color, size = 44 }: { src: string | null; name: string; color: string; size?: number }) {
  if (!src)
    return (
      <span className="flex shrink-0 items-center justify-center rounded-xl text-xl font-black text-[#000]" style={{ width: size, height: size, background: color }}>
        {name.charAt(0)}
      </span>
    );
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#fff]" style={{ width: size, height: size }}>
      <Image src={src} alt="" width={size - 6} height={size - 6} className="object-contain" />
    </span>
  );
}

const pctLabel = (r: number) => `${+(r * 100).toFixed(1)}%`;

/** Paid × % and organic × % legs for a profit-split client, with the losing-month note. */
function SplitLegs({ name, split, paidNote }: { name: string; split: SplitInfo | undefined; paidNote?: string }) {
  return (
    <div className="mt-5">
      <div className="mb-2 text-sm font-bold text-[#fff]">How your {name} share is worked out</div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-white/[0.04] p-3">
          <div className="text-xs font-semibold text-[#fff]">
            Paid profit × {split ? pctLabel(split.paidRate) : "—"}
            {split?.paidRateMixed ? " (some months)" : ""}
          </div>
          <div className="mt-1 text-xl font-black text-[#fff] tabular-nums">{signed(split?.paidShare)}</div>
          <div className="mt-1 text-sm text-[#fff]">
            {money(split?.paidCash)} paid cash, {minus(split?.paidCosts)} costs = {signed(split?.paidProfit)}
          </div>
        </div>
        <div className="rounded-xl bg-white/[0.04] p-3">
          <div className="text-xs font-semibold text-[#fff]">Organic profit × {split ? pctLabel(split.organicRate) : "—"}</div>
          <div className="mt-1 text-xl font-black text-[#fff] tabular-nums">{signed(split?.organicShare)}</div>
          <div className="mt-1 text-sm text-[#fff]">{signed(split?.organicNet)} organic cash after its payouts and fees</div>
        </div>
      </div>
      {split && split.expenseShare !== null && split.expenses > 0 ? (
        <div className="mt-3 rounded-xl bg-white/[0.04] px-4 py-2.5 text-sm text-[#fff]">
          Expenses split {pctLabel(split.expenseShare)}: {money(split.expenses)} in bills, your half{" "}
          <span className="font-bold text-red-400">{minus(split.expenseCost)}</span> comes off your share.
        </div>
      ) : null}
      {split && split.paidLoss < 0 ? (
        <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-[#fff]">
          Paid ran at a loss ({signed(split.paidLoss)}): no paid share, and the loss comes off organic before the {pctLabel(split.organicRate)}.
        </div>
      ) : null}
      {paidNote ? <div className="mt-3 text-sm text-[#fff]">{paidNote}</div> : null}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
      <div className="text-xs font-bold tracking-[0.18em] text-[#fff] uppercase">{label}</div>
      <div
        className={`mt-2 text-3xl font-black tracking-tight tabular-nums sm:text-4xl ${
          tone === "bad" ? "text-red-400" : tone === "good" ? "text-emerald-400" : "text-[#fff]"
        }`}
      >
        {value}
      </div>
      {sub ? <div className="mt-2 text-sm leading-snug text-[#fff]">{sub}</div> : null}
    </div>
  );
}

type Step = { label: string; value: number | undefined; kind: "start" | "minus" | "total"; note?: string };

/** Cash at the top, each cost taken off, the totals in bold: where every dollar went. */
function Waterfall({ steps, base }: { steps: Step[]; base: number }) {
  return (
    <div className="space-y-3">
      {steps.map((s) => {
        const v = s.value ?? 0;
        const w = base > 0 ? Math.min(1, Math.abs(v) / base) * 100 : 0;
        const negativeTotal = s.kind === "total" && v < 0;
        const color = s.kind === "minus" ? "rgba(248,113,113,0.55)" : s.kind === "start" ? "#ffffff" : negativeTotal ? "#f87171" : KO_RED;
        return (
          <div key={s.label} className={s.kind === "total" ? "rounded-xl bg-white/[0.05] px-3 py-2.5" : "px-3"}>
            <div className="flex items-baseline justify-between gap-4">
              <span className={`text-[#fff] ${s.kind === "minus" ? "text-sm font-semibold" : "text-base font-black"}`}>
                {s.kind === "minus" ? "− " : s.kind === "total" ? "= " : ""}
                {s.label}
              </span>
              <span
                className={`tabular-nums ${
                  s.kind === "minus" ? "text-sm font-bold text-red-400" : negativeTotal ? "text-lg font-black text-red-400" : "text-lg font-black text-[#fff]"
                }`}
              >
                {s.kind === "minus" ? minus(s.value) : signed(s.value)}
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-white/10">
              <div className="h-2 rounded-full" style={{ width: `${w}%`, background: color }} />
            </div>
            {s.note ? <div className="mt-1 text-sm text-[#fff]">{s.note}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

function Line({ label, value, bold, bad }: { label: string; value: string; bold?: boolean; bad?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 ${bold ? "border-t border-white/10 pt-2.5 font-black" : ""}`}>
      <span className={`text-[#fff] ${bold ? "" : "text-sm"}`}>{label}</span>
      <span className={`tabular-nums ${bad ? "text-red-400" : "text-[#fff]"} ${bold ? "" : "text-sm font-semibold"}`}>{value}</span>
    </div>
  );
}

function ClientCard({
  client,
  c,
  children,
}: {
  client: string;
  c: ClientMetrics | undefined;
  children?: React.ReactNode;
}) {
  const meta = CLIENTS[client];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-6">
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: meta.color }} />
      <div className="flex items-center gap-4">
        <Logo src={meta.logo} name={meta.name} color={meta.color} size={48} />
        <div className="text-xl font-black text-[#fff]">{meta.name}</div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div>
          <div className="text-xs font-bold tracking-[0.18em] text-[#fff] uppercase">Cash collected</div>
          <div className="mt-1 text-3xl font-black tracking-tight text-[#fff] tabular-nums">{money(c?.cash)}</div>
        </div>
        <div>
          <div className="text-xs font-bold tracking-[0.18em] text-[#fff] uppercase">Your share</div>
          <div className={`mt-1 text-3xl font-black tracking-tight tabular-nums ${(c?.agencyProfit ?? 0) < 0 ? "text-red-400" : "text-[#fff]"}`}>
            {signed(c?.agencyProfit)}
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-xl bg-white/[0.04] px-4 py-2">
        <Line label="Cash collected" value={money(c?.cash)} />
        <Line label="Ad spend" value={minus(c?.adSpend)} bad />
        <Line label="Sales team payouts" value={minus(c?.salesTeamPayout)} bad />
        <Line label="Expenses" value={minus(c?.expenses)} bad />
        <Line label="Fees" value={minus(c?.fees)} bad />
        {c?.refunds ? <Line label="Refunds + chargebacks" value={minus(c.refunds)} bad /> : null}
        <Line label="Profit" value={signed(c?.profit)} bold bad={(c?.profit ?? 0) < 0} />
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ page */

export default function AgencyPage() {
  const { range, setRange } = useSharedRange();
  const period = rangePeriodLabel(range);
  const { data } = useSectionData<MetricsResponse>("/api/agency/overview/metrics", range);
  const pace = data?.pacing ?? null;
  const paceMonth = pace
    ? new Date(`${pace.monthStart}T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" })
    : null;
  // The sales manager left after September 2026: only show the cut when the range has one.
  const hasCut = !!data && data.salesManagerCut !== 0;
  const split = data?.bronsonSplit;

  const steps: Step[] = data
    ? [
        { label: "Cash collected", value: data.totalCashCollected, kind: "start" },
        { label: "Ad spend", value: data.totalAdSpend, kind: "minus" },
        { label: "Sales team payouts", value: data.totalSalesTeamPayout, kind: "minus" },
        { label: "Expenses", value: data.totalExpenses, kind: "minus" },
        { label: "Fees", value: data.totalFees, kind: "minus", note: "2.5% processing on low ticket, high ticket and VIP, plus 15% on financed deals (from Oct 2026)." },
        ...(data.totalRefunds ? ([{ label: "Refunds + chargebacks", value: data.totalRefunds, kind: "minus", note: "Bronson, from his Scorecard form." }] as Step[]) : []),
        { label: "Total profit", value: data.totalProfit, kind: "total" },
        { label: "Clients' part of the profit", value: data.totalProfit - data.totalAgencyProfit, kind: "minus", note: "Each client keeps the rest under their own profit-share deal." },
        { label: "Agency profit", value: data.totalAgencyProfit, kind: "total" },
        ...(hasCut
          ? ([
              { label: "Sales manager cut", value: data.salesManagerCut, kind: "minus" },
              { label: "My profit", value: data.myProfit, kind: "total" },
            ] as Step[])
          : []),
      ]
    : [];

  return (
    <div>
      <KoGrowthHeader page="Agency HQ" links={[{ href: "/agency/affiliates", label: "Affiliate Tracker →" }]} />

      {/* Dates, pinned while scrolling */}
      <div className="sticky top-0 z-20 -mx-4 mt-6 border-b border-white/10 bg-[#000]/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <RangeFilterBar value={range} onChange={setRange} />
      </div>

      {/* Headline */}
      <section className="mt-8">
        <p className="text-base font-semibold text-[#fff]">Bronson + Aaron + Andy · {period ?? "All time"}</p>
        <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-2">
          <div className={`text-6xl font-black tracking-tight tabular-nums sm:text-7xl ${(data?.myProfit ?? 0) < 0 ? "text-red-400" : "text-[#fff]"}`}>
            {data ? signed(data.myProfit) : "…"}
          </div>
          <div className="pb-2">
            <div className="text-lg font-bold text-[#fff]">your take-home</div>
            {data ? (
              <div className="text-sm text-[#fff]">
                from {money(data.totalCashCollected)} collected{data.blendedRoas ? ` · ${data.blendedRoas.toFixed(2)}x ROAS` : ""}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Key numbers */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Cash collected" value={money(data?.totalCashCollected)} sub="Every client combined." />
        <Stat label="Total profit" value={signed(data?.totalProfit)} sub="After ad spend, payouts, expenses, fees and refunds." tone={(data?.totalProfit ?? 0) < 0 ? "bad" : undefined} />
        <Stat label="Agency profit" value={signed(data?.totalAgencyProfit)} sub="KO Growth's share, by each client's deal." tone={(data?.totalAgencyProfit ?? 0) < 0 ? "bad" : undefined} />
        <Stat
          label="Bronson owes you"
          value={money(data?.bronsonTotalOwed)}
          sub={data ? `Your Bronson share + ${money(data.bronsonReimbursement)} in bills you paid for him.` : undefined}
        />
      </div>

      {/* Waterfall */}
      <KoPanel className="mt-6" title="Where the money went" sub="Start with every dollar collected, take off each cost, and what's left is yours.">
        {data ? <Waterfall steps={steps} base={Math.max(data.totalCashCollected, 1)} /> : <div className="py-10 text-center text-[#fff]">Loading…</div>}
      </KoPanel>

      {/* Clients */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
        <ClientCard client="bronson" c={data?.clients.bronson}>
          <div className="mt-5">
            <div className="mb-2 text-sm font-bold text-[#fff]">How your Bronson share is worked out</div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/[0.04] p-3">
                <div className="text-xs font-semibold text-[#fff]">Paid traffic × 50%</div>
                <div className="mt-1 text-xl font-black text-[#fff] tabular-nums">{signed(split?.paidShare)}</div>
                <div className="mt-1 text-sm text-[#fff]">
                  {money(split?.paidCash)} paid cash, {minus(split?.paidCosts)} costs = {signed(split?.paidProfit)}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-3">
                <div className="text-xs font-semibold text-[#fff]">Organic × 20%</div>
                <div className="mt-1 text-xl font-black text-[#fff] tabular-nums">{signed(split?.organicShare)}</div>
                <div className="mt-1 text-sm text-[#fff]">{money(split?.organicNet)} organic cash after fees and refunds</div>
              </div>
            </div>
            {split && split.expenses > 0 ? (
              <div className="mt-3 rounded-xl bg-white/[0.04] px-4 py-2.5 text-sm text-[#fff]">
                Expenses split 50%: {money(split.expenses)} in bills, your half{" "}
                <span className="font-bold text-red-400">{minus(split.expenseCost)}</span> comes off your share.
              </div>
            ) : null}
            {split && split.paidLoss < 0 ? (
              <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-[#fff]">
                Paid ran at a loss ({signed(split.paidLoss)}): no 50% share, and the loss comes off organic before the 20%.
              </div>
            ) : null}
            <div className="mt-3 flex items-center justify-between rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3">
              <span className="text-sm font-bold text-[#fff]">Bronson owes you</span>
              <span className="text-lg font-black text-[#fff] tabular-nums">{money(data?.bronsonTotalOwed)}</span>
            </div>
            <div className="mt-1.5 text-sm text-[#fff]">
              Your share plus {money(data?.bronsonReimbursement)} of bills you paid yourself (they still come off paid profit first, so you each carry half).
            </div>
            {hasCut && data ? (
              <div className="mt-2 text-sm text-[#fff]">Sales manager cut: {minus(data.clients.bronson.salesManagerCut)} (5% of organic cash + 5% of paid profit, through Sept 2026).</div>
            ) : null}
          </div>
        </ClientCard>

        <ClientCard client="aaron" c={data?.clients.aaron}>
          <SplitLegs name="Aaron" split={data?.splits.aaron} />
        </ClientCard>

        <ClientCard client="andy" c={data?.clients.andy}>
          {data && !data.andyConnected ? (
            <div className="mt-5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-[#fff]">
              Andy&apos;s numbers aren&apos;t connected yet, so his card shows $0. The deal below is already set up and kicks in as soon as his data is.
            </div>
          ) : null}
          <SplitLegs
            name="Andy"
            split={data?.splits.andy}
            paidNote="Paid is 7.5%, and doubles to 15% of that whole month's paid profit once his paid cash passes $100K in the month."
          />
        </ClientCard>
      </div>

      {/* Pace */}
      <KoPanel
        className="mt-6"
        title={`${paceMonth ?? "This month"} pace`}
        sub={
          pace
            ? `Always this month, whatever dates are picked above. ${pace.daysElapsed} of ${pace.daysTotal} days done (through ${pace.through.slice(5).replace("-", "/")}), projected to month end at the same daily rate. Software comes off in full, from the sheet below.`
            : "Starts once the 1st's forms are in."
        }
      >
        {pace ? (
          <>
            <div className="h-2.5 rounded-full bg-white/10">
              <div className="h-2.5 rounded-full bg-[#DC2626]" style={{ width: `${(pace.daysElapsed / pace.daysTotal) * 100}%` }} />
            </div>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <Stat label="My profit pace" value={signed(pace.myProfit)} sub={`${signed(pace.myProfitToDate)} so far`} />
              <Stat label="Cash pace" value={money(pace.cash)} sub={`${money(pace.cashToDate)} so far, every client`} />
              <Stat label="Bronson share pace" value={signed(pace.bronsonShare)} sub="50% paid / 20% organic, projected." />
              <Stat label="Aaron share pace" value={signed(pace.aaronShare)} sub="70% paid / 30% organic, projected." />
              <Stat label="Andy share pace" value={signed(pace.andyShare)} sub="7.5% / 7.5% (15% paid over $100K), projected." />
            </div>
          </>
        ) : null}
      </KoPanel>

      <KoPanel className="mt-6" title="Cash collected vs ad spend" sub="Every client combined, by day.">
        <CashVsSpendChart data={data?.byDay ?? []} />
      </KoPanel>

      <div className="mt-10">
        <AgencyExpenses />
      </div>

      <KoPanel className="mt-10" title="Cash calendar" sub="What came in each day.">
        <AgencyCashCalendar />
      </KoPanel>

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 pb-4 text-sm text-[#fff]">
        <span>Bronson&apos;s affiliate cash is what the affiliate portal actually tracked, not what was logged.</span>
        <span className="font-semibold">© {new Date().getFullYear()} KO Growth</span>
      </footer>
    </div>
  );
}
