import { AdvisorContent } from "@/components/ai/advisor-content";

export default function AdvisorPage() {
  return (
    <main className="flex-1 p-4 sm:p-6 max-w-7xl mx-auto w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">AI Cloud Cost Advisor</h1>
        <p className="text-sm text-muted-foreground">
          Read-only. The advisor explains cost data and cannot change infrastructure.
        </p>
      </div>
      <AdvisorContent />
    </main>
  );
}
