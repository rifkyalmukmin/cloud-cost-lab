import { BudgetContent } from "@/components/budget/budget-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function BudgetPage() {
  return (
    <PageFrame
      kicker="Guardrail"
      title="Budget"
      description="Current spend and the month-end projection against the monthly limit."
    >
      <BudgetContent />
    </PageFrame>
  );
}
