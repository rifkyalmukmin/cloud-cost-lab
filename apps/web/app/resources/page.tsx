import { PageFrame } from "@/components/layout/page-frame";
import { ResourceListContent } from "@/components/resources/resource-list-content";

export default function ResourcesPage() {
  return (
    <PageFrame
      kicker="Inventory"
      title="Resources"
      description="Cloud resources with monthly cost, utilization, and estimated savings."
    >
      <ResourceListContent />
    </PageFrame>
  );
}
