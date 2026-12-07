import { Suspense } from "react";
import { ExplorerContent } from "@/components/cost/explorer-content";
import { PageFrame } from "@/components/layout/page-frame";
import { Skeleton } from "@/components/ui/skeleton";

export default function CostPage() {
  return (
    <PageFrame
      kicker="Explorer"
      title="Cost explorer"
      description="Choose a date range and filter by service, project, or environment. Totals are compared with the previous window of the same length."
    >
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <ExplorerContent />
      </Suspense>
    </PageFrame>
  );
}
