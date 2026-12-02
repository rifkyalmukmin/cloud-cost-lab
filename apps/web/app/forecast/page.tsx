import { ForecastContent } from "@/components/forecast/forecast-content";
import { PageFrame } from "@/components/layout/page-frame";

export default function ForecastPage() {
  return (
    <PageFrame
      kicker="Projection"
      title="Forecast"
      description="A range for the next 30 days. This is a projection, not an exact future cost."
    >
      <ForecastContent />
    </PageFrame>
  );
}
