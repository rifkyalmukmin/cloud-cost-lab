"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import type { DataFreshness, HealthStatus, ReadyStatus, SloStatus } from "@/lib/api";
import { ApiError, getDataFreshness, getHealth, getReady, getSlo } from "@/lib/api";
import { formatIsoTimestamp } from "@/lib/dates";

const SLI_ORDER = ["api_availability", "billing_data_freshness", "recommendation_success_rate"];

const SLI_LABELS: Record<string, string> = {
  api_availability: "API availability",
  billing_data_freshness: "Billing data freshness",
  recommendation_success_rate: "Recommendation pipeline",
};

interface Section<T> {
  data: T | null;
  error: string | null;
}

function toneFor(status: string): "good" | "warn" | "bad" | "neutral" {
  if (["healthy", "ready", "FRESH", "MET", "HEALTHY"].includes(status)) return "good";
  if (["STALE", "BREACHED", "not_ready", "DEGRADED"].includes(status)) return "bad";
  if (status === "UNKNOWN") return "warn";
  return "neutral";
}

async function loadSection<T>(loader: () => Promise<T>): Promise<Section<T>> {
  try {
    return { data: await loader(), error: null };
  } catch (caught) {
    if (caught instanceof TypeError) {
      return { data: null, error: "The API is not reachable." };
    }
    if (caught instanceof ApiError) {
      return { data: null, error: `The API returned ${caught.status}.` };
    }
    return { data: null, error: "Could not load this section." };
  }
}

function formatAge(hours: number | null): string {
  if (hours === null) return "Age unknown";
  return `${hours.toFixed(1)} hours old`;
}

function formatCurrent(current: number, unit: string): string {
  if (unit === "%") return `${current.toFixed(2)}%`;
  if (unit === "hours") return `${current.toFixed(1)} hours`;
  return `${current} ${unit}`;
}

function formatTarget(target: number, unit: string): string {
  if (unit === "%") return `at least ${target}%`;
  if (unit === "hours") return `under ${target} hours`;
  return `${target} ${unit}`;
}

export function SystemContent() {
  const [health, setHealth] = useState<Section<HealthStatus> | null>(null);
  const [ready, setReady] = useState<Section<ReadyStatus> | null>(null);
  const [freshness, setFreshness] = useState<Section<DataFreshness> | null>(null);
  const [slo, setSlo] = useState<Section<SloStatus> | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadSection(getHealth),
      loadSection(getReady),
      loadSection(getDataFreshness),
      loadSection(getSlo),
    ]).then(([healthSection, readySection, freshnessSection, sloSection]) => {
      if (cancelled) return;
      setHealth(healthSection);
      setReady(readySection);
      setFreshness(freshnessSection);
      setSlo(sloSection);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!health || !ready || !freshness || !slo) {
    return <Skeleton className="h-40 w-full" />;
  }

  const sliNames = slo.data
    ? [
        ...SLI_ORDER.filter((name) => name in slo.data!.slis),
        ...Object.keys(slo.data.slis).filter((name) => !SLI_ORDER.includes(name)),
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle className="text-base">API</CardTitle>
            {health.data ? (
              <StatusPill tone={toneFor(health.data.status)}>{health.data.status}</StatusPill>
            ) : null}
          </CardHeader>
          <CardContent>
            {health.error || !health.data ? (
              <p className="text-sm text-destructive">{health.error ?? "Could not load this section."}</p>
            ) : (
              <dl className="space-y-2 text-sm">
                <Row label="Version" value={health.data.version} />
                <Row label="Environment" value={health.data.environment} />
                <Row label="Mode" value={health.data.demo_mode ? "Demo" : "Live billing"} />
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle className="text-base">Readiness</CardTitle>
            {ready.data ? (
              <StatusPill tone={toneFor(ready.data.status)}>{ready.data.status}</StatusPill>
            ) : null}
          </CardHeader>
          <CardContent>
            {ready.error || !ready.data ? (
              <p className="text-sm text-destructive">{ready.error ?? "Could not load this section."}</p>
            ) : (
              <dl className="space-y-2 text-sm">
                <Row label="Provider" value={ready.data.provider === "gcp" ? "GCP billing" : "Demo data"} />
                <Row label="Data loaded" value={ready.data.data_loaded ? "Yes" : "No"} />
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle className="text-base">Billing data</CardTitle>
            {freshness.data ? (
              <StatusPill tone={toneFor(freshness.data.status)}>{freshness.data.status}</StatusPill>
            ) : null}
          </CardHeader>
          <CardContent>
            {freshness.error || !freshness.data ? (
              <p className="text-sm text-destructive">{freshness.error ?? "Could not load this section."}</p>
            ) : (
              <dl className="space-y-2 text-sm">
                <Row label="Age" value={formatAge(freshness.data.data_age_hours)} />
                <Row
                  label="Last update"
                  value={
                    freshness.data.last_updated
                      ? formatIsoTimestamp(freshness.data.last_updated)
                      : "Unknown"
                  }
                />
              </dl>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Service level objectives</CardTitle>
          {slo.data ? (
            <StatusPill tone={toneFor(slo.data.overall_status)}>{slo.data.overall_status}</StatusPill>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {slo.error || !slo.data ? (
            <p className="text-sm text-destructive">{slo.error ?? "Could not load this section."}</p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {sliNames.map((name) => {
                  const indicator = slo.data!.slis[name];
                  const target = slo.data!.slo_targets[name];
                  return (
                    <li key={name} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div>
                        <p className="text-sm font-medium">{SLI_LABELS[name] ?? name}</p>
                        <p className="text-xs text-muted-foreground">
                          {target?.description ?? "Project-specific target"} · {formatTarget(indicator.target, indicator.unit)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <p className="text-sm tabular-nums">{formatCurrent(indicator.current, indicator.unit)}</p>
                        <StatusPill tone={toneFor(indicator.status)}>{indicator.status}</StatusPill>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-muted-foreground">
                Evaluated {formatIsoTimestamp(slo.data.evaluated_at)}. The freshness objective uses the application
                gauge. The billing card uses the provider timestamp. These targets are specific to this project.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}
