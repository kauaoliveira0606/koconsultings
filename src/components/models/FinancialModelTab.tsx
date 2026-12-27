"use client";

import { usePathname } from "next/navigation";
import { usePersistedState } from "@/lib/use-persisted-state";
import { AscensionModel } from "./AscensionModel";
import { VslFunnelModel } from "./VslFunnelModel";
import { WebinarFunnelModel } from "./WebinarFunnelModel";
import { ToggleButtons } from "./model-table";

const SUB_TABS = [
  { id: "ascension", label: "Affiliate → High-Ticket Ascension" },
  { id: "vsl", label: "High-Ticket VSL Call Funnel" },
  { id: "webinar", label: "Webinar Funnel" },
] as const;

type SubTab = (typeof SUB_TABS)[number]["id"];

export function FinancialModelTab() {
  const pathname = usePathname();
  // Bronson and Aaron run no webinars (user, 2026-12-27).
  const noWebinar = /^\/(bronson|aaron)\//.test(pathname ?? "");
  const tabs = SUB_TABS.filter((t) => !(noWebinar && t.id === "webinar"));
  const [stored, setSubTab] = usePersistedState<SubTab>(
    `financial-model-subtab:${pathname}`,
    "ascension"
  );
  // A stale or unknown stored value falls back to the first sub-tab.
  const subTab = tabs.some((t) => t.id === stored) ? stored : "ascension";

  return (
    <div>
      <ToggleButtons value={subTab} options={tabs} onChange={setSubTab} />
      {subTab === "ascension" ? <AscensionModel /> : null}
      {subTab === "vsl" ? <VslFunnelModel /> : null}
      {subTab === "webinar" ? <WebinarFunnelModel /> : null}
    </div>
  );
}
