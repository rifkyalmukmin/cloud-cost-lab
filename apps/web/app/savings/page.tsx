import { SavingsContent } from "@/components/savings/savings-content";

export default function SavingsPage() {
  return (
    <main className="flex-1 p-4 sm:p-6 max-w-7xl mx-auto w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Savings</h1>
        <p className="text-sm text-muted-foreground">
          Potential savings are estimates. Realized savings appear only after a verified
          before-and-after cost.
        </p>
      </div>
      <SavingsContent />
    </main>
  );
}
