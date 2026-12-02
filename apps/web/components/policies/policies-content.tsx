"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import type { PolicyEvaluation } from "@/lib/api";
import { getPolicies } from "@/lib/api";

type Filter = "ISSUES" | "VIOLATION" | "WARNING" | "PASS";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "ISSUES", label: "Issues" },
  { id: "VIOLATION", label: "Violations" },
  { id: "WARNING", label: "Warnings" },
  { id: "PASS", label: "Passed" },
];

function toneFor(status: string): "bad" | "warn" | "good" | "neutral" {
  if (status === "VIOLATION") return "bad";
  if (status === "WARNING") return "warn";
  if (status === "PASS") return "good";
  return "neutral";
}

export function PoliciesContent() {
  const [data, setData] = useState<PolicyEvaluation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>("ISSUES");

  useEffect(() => {
    let cancelled = false;
    getPolicies()
      .then((payload) => {
        if (!cancelled) {
          setData(payload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    return data.results.flatMap((resource) =>
      resource.policy_results.map((check) => ({
        resource: resource.resource_name,
        environment: resource.environment,
        service: resource.service,
        ...check,
      })),
    );
  }, [data]);

  const visible = rows.filter((row) => {
    if (filter === "ISSUES") return row.status === "VIOLATION" || row.status === "WARNING";
    return row.status === filter;
  });

  if (loading) {
    return <Skeleton className="h-40 w-full" />;
  }

  if (error || !data) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="py-8">
          <p className="text-sm text-destructive">Failed to load policy results from the API.</p>
        </CardContent>
      </Card>
    );
  }

  const summary = [
    ["Resources", data.summary.total_resources],
    ["Policies", data.summary.total_policies],
    ["Violations", data.summary.violations],
    ["Warnings", data.summary.warnings],
    ["Passed", data.summary.passed],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {summary.map(([label, value]) => (
          <Card key={label}>
            <CardHeader className="pb-1">
              <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter policy results">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`min-h-11 rounded-full px-3 text-sm ring-1 ring-inset ${
              filter === item.id
                ? "bg-primary text-primary-foreground ring-primary"
                : "bg-card text-foreground ring-border hover:bg-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <Card>
          <CardContent className="py-8">
            <p className="text-sm text-muted-foreground">No results for this filter.</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/60 text-left">
                    <th className="p-3 font-medium">Resource</th>
                    <th className="p-3 font-medium">Policy</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={`${row.resource}-${row.policy}`} className="border-b last:border-0">
                      <td className="p-3 align-top">
                        <div className="font-medium">{row.resource}</div>
                        <div className="text-xs text-muted-foreground">
                          {row.environment} · {row.service}
                        </div>
                      </td>
                      <td className="p-3 align-top">{row.policy}</td>
                      <td className="p-3 align-top">
                        <StatusPill tone={toneFor(row.status)} label={`Status ${row.status}`}>
                          {row.status}
                        </StatusPill>
                      </td>
                      <td className="p-3 align-top text-muted-foreground">
                        <p>{row.message}</p>
                        {row.recommendation ? <p className="mt-1 text-foreground">{row.recommendation}</p> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
