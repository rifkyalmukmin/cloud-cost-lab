import { AnomaliesContent } from "@/components/anomalies/anomalies-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function AnomaliesPage() {
  return (
    <PageFrame
      kicker="Signals"
      title="Cost anomalies"
      description="Days where spend moved well above the rolling baseline. Figures come from the anomaly API."
    >
      <AnomaliesContent />
    </PageFrame>
  );
}
