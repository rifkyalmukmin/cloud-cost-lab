import { PageFrame } from "@/components/layout/page-frame";
import { SystemContent } from "@/components/system/system-content";

export default function SystemPage() {
  return (
    <PageFrame
      kicker="Operations"
      title="System"
      description="API health, whether billing data is loaded, how old that data is, and the project service level objectives."
    >
      <SystemContent />
    </PageFrame>
  );
}
