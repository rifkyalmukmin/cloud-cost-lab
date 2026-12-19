import { PoliciesContent } from "@/components/policies/policies-content";

export default function PoliciesPage() {
  return (
    <main className="flex-1 p-4 sm:p-6 max-w-7xl mx-auto w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Policies</h1>
        <p className="text-sm text-muted-foreground">
          Read-only governance checks. Each resource is rated PASS, WARNING, or VIOLATION;
          nothing is changed automatically.
        </p>
      </div>
      <PoliciesContent />
    </main>
  );
}
