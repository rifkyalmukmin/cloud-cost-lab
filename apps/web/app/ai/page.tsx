import { AdvisorContent } from "@/components/ai/advisor-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function AdvisorPage() {
  return (
    <PageFrame
      kicker="Read only"
      title="Cost advisor"
      description="Asks the API to explain spend, spikes, and priority. It cannot change infrastructure."
    >
      <AdvisorContent />
    </PageFrame>
  );
}
