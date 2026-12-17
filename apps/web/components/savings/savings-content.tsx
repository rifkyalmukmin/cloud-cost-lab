"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AuditEntry, Recommendation, SavingsSummary } from "@/lib/api";
import { getAuditLog, getRecommendations, getSavingsSummary } from "@/lib/api";
import { formatIsoTimestamp } from "@/lib/dates";

const STATUS_LABEL: Record<Recommendation["status"], string> = {
  OPEN: "Open estimate",
  APPROVED: "Approved estimate",
  IMPLEMENTED: "Awaiting verification",
  VERIFIED: "Realized",
  REJECTED: "Rejected",
};

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

function realizedAmount(recommendation: Recommendation): number | null {
  if (recommendation.status !== "VERIFIED") {
    return null;
  }
  if (typeof recommendation.realized_savings !== "number") {
    return null;
  }
  return recommendation.realized_savings;
}

export function SavingsContent() {
  const [summary, setSummary] = useState<SavingsSummary | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getSavingsSummary(), getRecommendations(), getAuditLog()])
      .then(([savings, recs, log]) => {
        if (cancelled) {
          return;
        }
        setSummary(savings);
        setRecommendations(recs.recommendations);
        setAudit(log.audit_log);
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

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <Card className="border-destructive/50">
        <CardContent className="py-8">
          <p className="text-sm text-destructive">Failed to load savings</p>
        </CardContent>
      </Card>
    );
  }

  const stages = [
    summary.potential,
    summary.approved,
    summary.implemented,
    summary.verified,
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Potential savings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{money(summary.total_potential_savings)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Estimated across open, approved, and implemented recommendations. Not realized.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Realized savings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{money(summary.total_realized_savings)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Observed after verification: cost before minus cost after.{" "}
              {summary.verified.count} verified.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {stages.map((stage) => (
          <Card key={stage.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{stage.count}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold">
                {typeof stage.total_savings === "number" ? money(stage.total_savings) : "—"}
              </p>
              <p className="text-xs text-muted-foreground mt-1">{stage.label}</p>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{summary.rejected.count}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold">Rejected</p>
            <p className="text-xs text-muted-foreground mt-1">
              Excluded from potential and realized totals.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recommendations</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {recommendations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No recommendations yet.</p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">
                Potential savings versus realized savings by recommendation
              </caption>
              <thead>
                <tr className="text-left text-muted-foreground border-b">
                  <th className="py-2 pr-4 font-medium">Recommendation</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium text-right">Potential</th>
                  <th className="py-2 font-medium text-right">Realized</th>
                </tr>
              </thead>
              <tbody>
                {recommendations.map((recommendation) => {
                  const realized = realizedAmount(recommendation);
                  return (
                    <tr key={recommendation.id} className="border-b last:border-0">
                      <td className="py-3 pr-4">
                        <div className="font-medium">{recommendation.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {recommendation.resource_name} · {recommendation.environment}
                        </div>
                      </td>
                      <td className="py-3 pr-4">{STATUS_LABEL[recommendation.status]}</td>
                      <td className="py-3 pr-4 text-right tabular-nums">
                        {money(recommendation.potential_savings)}
                      </td>
                      <td className="py-3 text-right tabular-nums">
                        {realized === null ? "—" : money(realized)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="text-xs text-muted-foreground mt-4">
            Verification happens on{" "}
            <Link href="/approvals" className="text-primary hover:underline">
              Approvals
            </Link>
            . A dash means the saving is still an estimate.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Audit log</CardTitle>
        </CardHeader>
        <CardContent>
          {audit.length === 0 ? (
            <p className="text-sm text-muted-foreground">No lifecycle events yet.</p>
          ) : (
            <ul className="space-y-3">
              {audit.map((entry, index) => (
                <li key={`${entry.timestamp}-${entry.recommendation_id}-${entry.action}-${index}`}>
                  <p className="text-sm">
                    <span className="font-medium">{entry.action}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {formatIsoTimestamp(entry.timestamp)} · {entry.actor}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {entry.recommendation_id}
                    {entry.reason ? ` · ${entry.reason}` : ""}
                    {entry.action === "VERIFIED" &&
                    typeof entry.cost_before === "number" &&
                    typeof entry.cost_after === "number" &&
                    typeof entry.realized_savings === "number"
                      ? ` · ${money(entry.cost_before)} → ${money(entry.cost_after)} · realized ${money(entry.realized_savings)}`
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
