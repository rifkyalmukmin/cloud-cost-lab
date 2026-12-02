import { PageFrame } from "@/components/layout/page-frame";
import { UtilizationContent } from "@/components/utilization/utilization-content";

export default function UtilizationPage() {
  return (
    <PageFrame
      kicker="Efficiency"
      title="Utilization"
      description="How hard each resource works, next to what it costs."
    >
      <UtilizationContent />
    </PageFrame>
  );
}
