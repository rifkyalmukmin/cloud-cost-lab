import { PageFrame } from "@/components/layout/page-frame";
import { RecommendationsContent } from "@/components/recommendations/recommendations-content";

export default function RecommendationsPage() {
  return (
    <PageFrame
      kicker="Optimize"
      title="Recommendations"
      description="Evidence-based opportunities. Overlapping rules are counted once per resource."
    >
      <RecommendationsContent />
    </PageFrame>
  );
}
