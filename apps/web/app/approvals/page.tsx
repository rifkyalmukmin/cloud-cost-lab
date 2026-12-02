import { ApprovalsContent } from "@/components/approvals/approvals-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function ApprovalsPage() {
  return (
    <PageFrame
      kicker="Control"
      title="Approvals"
      description="A person approves a recommendation before it is marked implemented. The actor is the API principal."
    >
      <ApprovalsContent />
    </PageFrame>
  );
}
