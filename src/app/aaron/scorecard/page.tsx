import { PacingSection } from "@/components/dashboard/PacingSection";
import { RecentChanges } from "@/components/dashboard/RecentChanges";
import { RefundForm } from "@/components/dashboard/RefundForm";
import { DashboardSection } from "@/components/dashboard/StatCardGrid";
import { WeeklyScorecardTable } from "@/components/dashboard/WeeklyScorecardTable";

export default function ScorecardPage() {
  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-[var(--text-strong)]">Scorecard</h1>
      <DashboardSection title="Refund / Chargeback">
        <RefundForm apiPath="/api/aaron/refunds" refreshPrefix="/api/aaron/overview/" />
      </DashboardSection>
      <WeeklyScorecardTable apiPath="/api/aaron/overview/weekly-scorecard" savePath="/api/aaron/scorecard-plan" />
      <DashboardSection title="Pacing">
        <PacingSection apiPath="/api/aaron/overview/pacing" />
      </DashboardSection>
      <DashboardSection title="Recent Changes">
        <RecentChanges apiPath="/api/aaron/overview/recent-changes" />
      </DashboardSection>
    </div>
  );
}
