"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, getAnomalies, type AnomalyResponse, type CostAnomaly } from "@/lib/api";
import { formatIsoDate } from "@/lib/dates";

const LOOKBACK_OPTIONS = [30, 60, 90] as const;
const dateOptions = { month: "short", day: "numeric", year: "numeric" } as const;
const demoMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const billingAmount = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: AnomalyResponse };

function AnomalyCard({ anomaly, demo }: { anomaly: CostAnomaly; demo: boolean }) {
  const format = (demo ? demoMoney : billingAmount).format;
  const costs = [
    { label: "Observed net cost", value: format(anomaly.actual) },
    { label: "Expected net cost", value: format(anomaly.expected) },
    {
      label: "Above baseline",
      value: `+${format(anomaly.difference)}`,
      detail: anomaly.expected > 0 ? `+${anomaly.percentage_change.toFixed(1)}%` : null,
    },
  ];
  const dimensions = [
    { label: "Service", name: anomaly.top_service, cost: anomaly.top_service_cost },
    { label: "Project", name: anomaly.top_project, cost: anomaly.top_project_cost },
    { label: "Resource", name: anomaly.top_resource, cost: anomaly.top_resource_cost },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-medium">
            <time dateTime={anomaly.date}>{formatIsoDate(anomaly.date, dateOptions)}</time>
          </h3>
          <span className="rounded-full border px-2.5 py-1 text-xs font-medium">
            {anomaly.severity === "HIGH" ? "High severity" : "Medium severity"}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-3 sm:grid-cols-3">
          {costs.map(({ label, value, detail }) => (
            <div key={label} className="rounded-lg bg-muted/50 p-3">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {value} {detail && <span className="text-sm font-medium">({detail})</span>}
              </dd>
            </div>
          ))}
        </dl>
        <div className="space-y-2 border-t pt-4">
          <h4 className="text-sm font-medium">Highest costs on this date</h4>
          <dl className="grid gap-3 sm:grid-cols-3">
            {dimensions.map(({ label, name, cost }) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="break-all text-sm">
                  {name ? `${name} · ${format(cost)}` : "Not available"}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            Z-score: {anomaly.z_score.toFixed(2)}. The highest costs are starting points
            for investigation, not proof of what caused the increase.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function AnomaliesContent() {
  const [lookback, setLookback] = useState<number>(30);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const request = new AbortController();
    getAnomalies(lookback, request.signal)
      .then((data) => {
        if (!request.signal.aborted) setState({ status: "ready", data });
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) return;
        const restricted = error instanceof ApiError && [401, 403].includes(error.status);
        setState({
          status: "error",
          message: restricted
            ? "The API requires authorized access to show cost anomalies."
            : "Could not load cost anomalies. Check that the API is available and retry.",
        });
      });
    return () => request.abort();
  }, [lookback, attempt]);

  const data = state.status === "ready" ? state.data : null;
  const anomalies = data ? [...data.anomalies].sort((a, b) => b.date.localeCompare(a.date)) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <label htmlFor="anomaly-lookback" className="block text-sm font-medium">
            Lookback window
          </label>
          <select
            id="anomaly-lookback"
            value={lookback}
            className="mt-1 h-10 rounded-md border bg-background px-3 text-sm"
            onChange={(event) => {
              const next = Number(event.target.value);
              if (next === lookback) return;
              setState({ status: "loading" });
              setLookback(next);
            }}
          >
            {LOOKBACK_OPTIONS.map((days) => <option key={days} value={days}>{days} days</option>)}
          </select>
        </div>
        <Link href="/cost" className="inline-flex min-h-10 items-center text-sm text-primary underline-offset-4 hover:underline">
          Explore cost trends
        </Link>
      </div>

      <section aria-labelledby="anomaly-results" aria-busy={state.status === "loading"} className="space-y-4">
        <h2 id="anomaly-results" className="text-lg font-semibold">Detected anomalies</h2>
        {state.status === "loading" && (
          <div role="status">
            <span className="sr-only">Loading cost anomalies</span>
            <Skeleton className="h-52 w-full" />
          </div>
        )}
        {state.status === "error" && (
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
        )}
        {data && (
          <>
            <div className="space-y-1 text-sm text-muted-foreground">
              {data.snapshot_label && <p>Demo data · {data.snapshot_label}</p>}
              {data.period_start && data.period_end && (
                <p>
                  {formatIsoDate(data.period_start, dateOptions)} – {formatIsoDate(data.period_end, dateOptions)}
                  {data.days_with_data !== undefined && ` · ${data.days_with_data} days with billing data`}
                </p>
              )}
              {data.method && data.threshold && <p>{data.method} · {data.threshold}</p>}
            </div>
            {data.error ? (
              <p role="status" className="rounded-lg border p-4 text-sm">
                Insufficient billing history. {data.error}
              </p>
            ) : anomalies.length === 0 ? (
              <p role="status" className="rounded-lg border p-4 text-sm">
                No cost spikes exceeded the detection threshold in this window.
              </p>
            ) : (
              <>
                <p role="status" className="text-sm text-muted-foreground">
                  {anomalies.length} {anomalies.length === 1 ? "spike" : "spikes"} detected
                  {!data.snapshot_label && " · Amounts in billing currency"}
                </p>
                {anomalies.map((anomaly) => (
                  <AnomalyCard key={anomaly.date} anomaly={anomaly} demo={Boolean(data.snapshot_label)} />
                ))}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
