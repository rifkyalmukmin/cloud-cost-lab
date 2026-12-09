import { PageFrame } from "@/components/layout/page-frame";
import { ReportsContent } from "@/components/reports/reports-content";

export default function ReportsPage() {
  return (
    <PageFrame
      kicker="Report"
      title="Weekly report"
      description="Seven days of cost, anomalies in that window, the month-to-date budget, and open savings. Potential savings stay estimates."
    >
      <ReportsContent />
    </PageFrame>
  );
}
