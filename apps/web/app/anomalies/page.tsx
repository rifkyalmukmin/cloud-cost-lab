import type { Metadata } from "next";
import { AnomaliesContent } from "@/components/anomalies/anomalies-content";

export const metadata: Metadata = {
  title: "Anomalies | Cloud Cost Lab",
};

export default function AnomaliesPage() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Cost Anomalies</h1>
        <p className="text-sm text-muted-foreground">
          Investigate daily net spend that rose above its recent baseline.
        </p>
      </div>
      <AnomaliesContent />
    </main>
  );
}
