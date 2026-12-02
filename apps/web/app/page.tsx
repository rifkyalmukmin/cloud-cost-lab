import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function Home() {
  return (
    <PageFrame
      kicker="Overview"
      title="This month at a glance"
      description="Spend, month-end projection, and estimated savings from the cost API."
    >
      <DashboardContent />
    </PageFrame>
  );
}
