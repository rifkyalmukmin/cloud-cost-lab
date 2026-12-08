import { PageFrame } from "@/components/layout/page-frame";
import { SavingsContent } from "@/components/savings/savings-content";

export default function SavingsPage() {
  return (
    <PageFrame
      kicker="Outcomes"
      title="Savings"
      description="Potential savings are estimates. Realized savings appear only after an observed cost is recorded. The audit log lists every lifecycle action."
    >
      <SavingsContent />
    </PageFrame>
  );
}
