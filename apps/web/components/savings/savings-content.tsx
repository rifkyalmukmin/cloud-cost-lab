"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AuditEntry, SavingsSummary } from "@/lib/api";
import { getAuditLog, getSavingsSummary } from "@/lib/api";

function money(value: number | undefined): string {
  return `$${(value ?? 0).toFixed(2)}`;
}

export function SavingsContent() {
  const [summary, setSummary] = useState<SavingsSummary | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getSavingsSummary(), getAuditLog()])
      .then(([savings, log]) => {
        if (!cancelled) {
          setSummary(savings);
          setAudit(log.audit_log.slice(0, 8));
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

  if (loading) {
    return <Skeleton className="h-40 w-full" />;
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

  const buckets = [
    ["Open potential", summary.potential],
    ["Approved", summary.approved],
    ["Implemented", summary.implemented],
    ["Realized", summary.verified],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {buckets.map(([title, bucket]) => (
          <Card key={title}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{money(bucket.total_savings)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {bucket.count} recommendation{bucket.count === 1 ? "" : "s"}
                {bucket.label ? `. ${bucket.label}` : ""}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent audit</CardTitle>
        </CardHeader>
        <CardContent>
          {audit.length === 0 ? (
            <p className="text-sm text-muted-foreground">No lifecycle events yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {audit.map((entry) => (
                <li key={`${entry.timestamp}-${entry.action}-${entry.recommendation_id}`}>
                  <span className="font-medium">{entry.action}</span> by {entry.actor}
                  {entry.realized_savings !== undefined ? `, realized ${money(entry.realized_savings)}` : ""}
                  {entry.reason ? `. ${entry.reason}` : ""}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
