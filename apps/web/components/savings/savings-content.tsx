"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AuditEntry, AuditLogResponse, SavingsSummary } from "@/lib/api";
import { getAuditLog, getSavingsSummary } from "@/lib/api";
import { formatIsoTimestamp } from "@/lib/dates";

const PAGE_SIZE = 4;

function money(value: number | undefined): string {
  return `$${(value ?? 0).toFixed(2)}`;
}

function moneyOrDash(value: number | undefined): string {
  return value === undefined ? "—" : money(value);
}

export function SavingsContent() {
  const [summary, setSummary] = useState<SavingsSummary | null>(null);
  const [audit, setAudit] = useState<AuditLogResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSavingsSummary()
      .then((savings) => {
        if (!cancelled) {
          setSummary(savings);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSummaryError("Could not load savings.");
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

  useEffect(() => {
    let cancelled = false;
    getAuditLog(page, PAGE_SIZE)
      .then((log) => {
        if (!cancelled) {
          setAudit(log);
          setAuditError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAudit(null);
          setAuditError("Could not load the audit log.");
        }
      })
    return () => {
      cancelled = true;
    };
  }, [page]);

  if (loading) {
    return <Skeleton className="h-40 w-full" />;
  }

  if (!summary) {
    return (
      <Card className="border-destructive/50">
        <CardContent className="py-8">
          <p className="text-sm text-destructive">{summaryError ?? "Could not load savings."}</p>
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
  const total = audit?.total ?? 0;
  const totalPages = audit?.total_pages ?? 0;
  const auditUpdating = audit !== null && audit.page !== page;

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
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Audit log</CardTitle>
          <p className="text-xs text-muted-foreground">
            {total} event{total === 1 ? "" : "s"}
            {auditUpdating ? " · Updating…" : ""}
          </p>
        </CardHeader>
        <CardContent className="px-0">
          {!audit && !auditError ? (
            <Skeleton className="mx-4 h-24" />
          ) : auditError && !audit ? (
            <p className="px-4 text-sm text-destructive">{auditError}</p>
          ) : total === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">No lifecycle events yet.</p>
          ) : (
            <div className={`overflow-x-auto ${auditUpdating ? "opacity-60" : ""}`}>
              <table className="w-full min-w-[44rem] text-sm">
                <caption className="sr-only">
                  Recommendation lifecycle events, newest first, including the actor and any observed cost
                </caption>
                <thead className="text-left text-muted-foreground">
                  <tr className="border-b border-border">
                    <th scope="col" className="px-4 py-2 font-medium">When</th>
                    <th scope="col" className="px-4 py-2 font-medium">Action</th>
                    <th scope="col" className="px-4 py-2 font-medium">Actor</th>
                    <th scope="col" className="px-4 py-2 font-medium">Recommendation</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">Before</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">After</th>
                    <th scope="col" className="px-4 py-2 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {(audit?.audit_log ?? []).map((entry) => (
                    <AuditRow key={`${entry.timestamp}-${entry.action}-${entry.recommendation_id}`} entry={entry} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between px-4">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1 || auditUpdating}
                className="h-11 rounded-lg px-3 text-sm ring-1 ring-inset ring-border disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                disabled={page >= totalPages || auditUpdating}
                className="h-11 rounded-lg px-3 text-sm ring-1 ring-inset ring-border disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  const title = entry.recommendation_title || entry.recommendation_id;
  const note =
    [
      entry.reason,
      entry.realized_savings !== undefined ? `Realized ${money(entry.realized_savings)}` : null,
    ]
      .filter((part) => part)
      .join(". ") || "—";
  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-4 py-2 whitespace-nowrap">{formatIsoTimestamp(entry.timestamp)}</td>
      <th scope="row" className="px-4 py-2 text-left font-medium">{entry.action}</th>
      <td className="px-4 py-2">{entry.actor}</td>
      <td className="px-4 py-2">
        <p>{title}</p>
        {entry.resource_name ? (
          <p className="text-xs text-muted-foreground">{entry.resource_name}</p>
        ) : null}
      </td>
      <td className="px-4 py-2 text-right tabular-nums">{moneyOrDash(entry.cost_before)}</td>
      <td className="px-4 py-2 text-right tabular-nums">{moneyOrDash(entry.cost_after)}</td>
      <td className="px-4 py-2 text-muted-foreground">{note}</td>
    </tr>
  );
}
