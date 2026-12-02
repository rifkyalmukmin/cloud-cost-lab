import { PageFrame } from "@/components/layout/page-frame";
import { PoliciesContent } from "@/components/policies/policies-content";

export default function PoliciesPage() {
  return (
    <PageFrame
      kicker="Governance"
      title="Policies"
      description="Each resource is checked against the guardrail rules. A violation is a finding, not an automatic change."
    >
      <PoliciesContent />
    </PageFrame>
  );
}
