import { BudgetContent } from "@/components/budget/budget-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function BudgetPage() {
  return (
    <PageFrame
      kicker="Guardrail"
      title="Budget"
      description="Set the monthly limit and the warning and critical thresholds. Spend and the month-end projection are compared with that limit."
    >
      <BudgetContent />
    </PageFrame>
  );
}
