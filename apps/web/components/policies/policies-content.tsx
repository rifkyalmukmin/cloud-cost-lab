"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiError,
  getPolicies,
  type PolicyCheck,
  type PolicyEvaluation,
  type PolicyResourceResult,
  type PolicyStatus,
} from "@/lib/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: PolicyEvaluation };

type View = "issues" | "all";

const STATUS_STYLE: Record<PolicyStatus, string> = {
  VIOLATION: "border-destructive/60 text-destructive",
  WARNING: "border-amber-500/60 text-amber-700 dark:text-amber-400",
  PASS: "border-border text-muted-foreground",
};

const STATUS_ORDER: Record<PolicyStatus, number> = { VIOLATION: 0, WARNING: 1, PASS: 2 };

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

function StatusBadge({ status }: { status: PolicyStatus }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
      {status}
    </span>
  );
}

function CheckItem({ check }: { check: PolicyCheck }) {
  return (
    <li className="space-y-1 border-t pt-3 first:border-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={check.status} />
        <span className="font-mono text-xs">{check.policy}</span>
      </div>
      <p className="text-sm">{check.message}</p>
      {check.recommendation && (
        <p className="text-sm text-muted-foreground">Recommended: {check.recommendation}</p>
      )}
    </li>
  );
}

function ResourceFindings({ result, view }: { result: PolicyResourceResult; view: View }) {
  const checks = result.policy_results
    .filter((check) => view === "all" || check.status !== "PASS")
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);

  return (
    <Card>
      <CardHeader>
        <h3 className="text-base font-medium">
          <Link href={`/resources/${encodeURIComponent(result.resource_id)}`} className="hover:underline">
            {result.resource_name}
          </Link>
        </h3>
        <p className="text-xs text-muted-foreground">
          {result.service} · {result.environment} · owner {result.owner} · estimated{" "}
          {money(result.monthly_cost)}/month
        </p>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {checks.map((check) => <CheckItem key={check.policy} check={check} />)}
        </ul>
      </CardContent>
    </Card>
  );
}

function hasIssue(result: PolicyResourceResult): boolean {
  return result.policy_results.some((check) => check.status !== "PASS");
}

function worstStatus(result: PolicyResourceResult): number {
  return Math.min(...result.policy_results.map((check) => STATUS_ORDER[check.status]));
}

export function PoliciesContent() {
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<View>("issues");
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const request = new AbortController();
    getPolicies(request.signal)
      .then((data) => {
        if (!request.signal.aborted) setState({ status: "ready", data });
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) return;
        const restricted = error instanceof ApiError && [401, 403].includes(error.status);
        setState({
          status: "error",
          message: restricted
            ? "The API requires authorized access to show policy results."
            : "Could not load policy results. Check that the API is available and retry.",
        });
      });
    return () => request.abort();
  }, [attempt]);

  if (state.status === "loading") {
    return (
      <div role="status" aria-busy="true" className="space-y-4">
        <span className="sr-only">Loading policy results</span>
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <Card>
        <CardContent className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{state.message}</p>
          <button
            type="button"
            className="min-h-10 rounded-md border px-3 text-sm font-medium"
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </CardContent>
      </Card>
    );
  }

  const { data } = state;
  const { summary } = data;
  const totalChecks = summary.total_resources * summary.total_policies;
  const resources = data.results
    .filter((result) => view === "all" || hasIssue(result))
    .sort((a, b) => worstStatus(a) - worstStatus(b));

  const cards = [
    { label: "Violations", value: String(summary.violations), detail: "Hard rule broken. Needs an owner decision." },
    { label: "Warnings", value: String(summary.warnings), detail: "Soft rule or unverified attribute. Review." },
    { label: "Passed", value: `${summary.passed} / ${totalChecks}`, detail: `${summary.total_policies} policies × ${summary.total_resources} resources` },
    {
      label: "Scheduling potential",
      value: `${money(summary.estimated_monthly_savings)}/mo`,
      detail: "Estimated from development VM schedule warnings. Not realized.",
    },
  ];

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        {data.inventory_source}
        {data.snapshot_label && ` · ${data.snapshot_label}`} · {data.cost_basis}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <Card key={card.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{card.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums">{card.value}</p>
              <p className="text-xs text-muted-foreground mt-1">{card.detail}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Policies</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Result counts per governance policy</caption>
            <thead>
              <tr className="text-left text-muted-foreground border-b">
                <th className="py-2 pr-4 font-medium">Policy</th>
                <th className="py-2 pr-4 font-medium text-right">Violation</th>
                <th className="py-2 pr-4 font-medium text-right">Warning</th>
                <th className="py-2 font-medium text-right">Pass</th>
              </tr>
            </thead>
            <tbody>
              {data.policies.map((policy) => (
                <tr key={policy.name} className="border-b last:border-0">
                  <td className="py-3 pr-4">
                    <div className="font-mono text-xs font-medium">{policy.name}</div>
                    <div className="text-xs text-muted-foreground">{policy.description}</div>
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">{policy.violations}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{policy.warnings}</td>
                  <td className="py-3 text-right tabular-nums">{policy.passed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <section aria-labelledby="policy-findings" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="policy-findings" className="text-lg font-semibold">Findings by resource</h2>
          <div>
            <label htmlFor="policy-view" className="block text-sm font-medium">Show</label>
            <select
              id="policy-view"
              value={view}
              className="mt-1 h-10 rounded-md border bg-background px-3 text-sm"
              onChange={(event) => setView(event.target.value as View)}
            >
              <option value="issues">Violations and warnings</option>
              <option value="all">All checks</option>
            </select>
          </div>
        </div>
        {resources.length === 0 ? (
          <p role="status" className="rounded-lg border p-4 text-sm">
            {data.results.length === 0
              ? "No resources in the inventory to evaluate."
              : "Every resource passes every policy."}
          </p>
        ) : (
          resources.map((result) => (
            <ResourceFindings key={result.resource_id} result={result} view={view} />
          ))
        )}
        <p className="text-xs text-muted-foreground">
          Policies only report findings. Nothing is changed automatically; changes go through{" "}
          <Link href="/recommendations" className="text-primary hover:underline">Recommendations</Link>
          {" "}and{" "}
          <Link href="/approvals" className="text-primary hover:underline">Approvals</Link>.
        </p>
      </section>
    </div>
  );
}
