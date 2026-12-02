import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function CostPage() {
  return (
    <PageFrame
      kicker="Explorer"
      title="Cost explorer"
      description="Daily spend and breakdowns by service, project, and environment."
    >
      <DashboardContent />
    </PageFrame>
  );
}
