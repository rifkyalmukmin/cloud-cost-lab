"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import type { AnomalyResponse } from "@/lib/api";
import { getAnomalies } from "@/lib/api";
import { formatIsoDate } from "@/lib/dates";

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

export function AnomaliesContent() {
  const [data, setData] = useState<AnomalyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAnomalies()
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

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="py-8">
          <p className="text-sm text-destructive">Failed to load anomalies from the API.</p>
        </CardContent>
      </Card>
    );
  }

  const anomalies = data.anomalies ?? [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Anomalies</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{data.total_anomalies ?? anomalies.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">{data.threshold ?? "z-score threshold"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Window</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-medium">
              {data.period_start ? formatIsoDate(data.period_start) : "—"} – {data.period_end ? formatIsoDate(data.period_end) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{data.lookback_days ?? "—"} days</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Method</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed">{data.method ?? data.error ?? "Rolling baseline"}</p>
          </CardContent>
        </Card>
      </div>

      {anomalies.length === 0 ? (
        <Card>
          <CardContent className="py-8">
            <p className="text-sm text-muted-foreground">
              {data.error ?? "No cost spike crossed the threshold in this window."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {anomalies.map((item) => (
            <li key={`${item.date}-${item.top_resource}`}>
              <Card>
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{formatIsoDate(item.date)}</p>
                      <StatusPill
                        tone={item.severity === "HIGH" ? "bad" : "warn"}
                        label={`Severity ${item.severity}`}
                      >
                        {item.severity}
                      </StatusPill>
                      <StatusPill tone="neutral">z {item.z_score.toFixed(2)}</StatusPill>
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {item.top_service} · {item.top_project}
                      {item.top_resource ? ` · ${item.top_resource}` : ""}
                    </p>
                  </div>
                  <div className="text-sm sm:text-right">
                    <p className="font-semibold tabular-nums">
                      {money(item.actual)} <span className="font-normal text-muted-foreground">vs {money(item.expected)}</span>
                    </p>
                    <p className="text-rose-700 tabular-nums">+{item.percentage_change.toFixed(1)}%</p>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
