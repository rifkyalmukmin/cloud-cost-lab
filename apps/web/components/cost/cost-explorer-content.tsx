"use client";

import { useEffect, useState } from "react";
import { BreakdownChart } from "@/components/dashboard/breakdown-chart";
import { CostSummaryCard } from "@/components/dashboard/cost-summary-card";
import { CostTrendChart } from "@/components/dashboard/cost-trend-chart";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiError,
  getCostExplorer,
  getDataFreshness,
  type CostExplorerQuery,
  type CostExplorerResponse,
  type DataFreshness,
} from "@/lib/api";
import { formatIsoDate, formatIsoTimestamp } from "@/lib/dates";

const PRESETS = [
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
  ["90d", "Last 90 days"],
  ["mtd", "Month to date"],
] as const;
const FILTERS = [
  ["service", "Service", "services"],
  ["project", "Project", "projects"],
  ["environment", "Environment", "environments"],
] as const;
const control = "min-h-11 min-w-0 rounded-md border bg-background px-3 text-sm text-foreground";
type Preset = (typeof PRESETS)[number][0];

function periodLabel(start: string, end: string): string {
  const options = { month: "short", day: "numeric", year: "numeric" } as const;
  return `${formatIsoDate(start, options)} – ${formatIsoDate(end, options)}`;
}

function presetStart(preset: Preset, end: string) {
  if (preset === "mtd") return `${end.slice(0, 7)}-01`;
  const date = new Date(end);
  date.setUTCDate(date.getUTCDate() - (Number.parseInt(preset, 10) - 1));
  return date.toISOString().slice(0, 10);
}

function rangeError(start: string, end: string) {
  if (!start || !end) return "Select both dates.";
  if (start > end) return "Start date must be on or before end date.";
  if (Date.parse(end) - Date.parse(start) >= 90 * 86400000) return "Select at most 90 days.";
  return null;
}

export function CostExplorerContent() {
  const [query, setQuery] = useState<CostExplorerQuery>({});
  const [draft, setDraft] = useState<{ start: string; end: string } | null>(null);
  const [data, setData] = useState<CostExplorerResponse | null>(null);
  const [freshness, setFreshness] = useState<DataFreshness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getDataFreshness()
      .then((result) => { if (!cancelled) setFreshness(result); })
      .catch(() => { if (!cancelled) setFreshness(null); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const request = new AbortController();
    getCostExplorer(query, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setData(result);
      })
      .catch((err: unknown) => {
        if (request.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) {
          setError("The API requires authorized access to view costs.");
        } else if (err instanceof ApiError && err.status === 422) {
          setError("Cannot compare these costs. Check the date range and select a single billing currency.");
        } else {
          setError("Could not load costs. Check the API connection and try again.");
        }
      })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [query]);

  function update(next: CostExplorerQuery) {
    setLoading(true);
    setError(null);
    setQuery(next);
  }

  function applyRange(start: string, end: string) {
    setDraft(null);
    update({ ...query, start_date: start, end_date: end });
  }

  const reference = data?.reference_date ?? "";
  const start = draft?.start ?? query.start_date ?? data?.period_start ?? "";
  const end = draft?.end ?? query.end_date ?? data?.period_end ?? "";
  const invalid = rangeError(start, end);
  const activePreset = reference && end === reference
    ? PRESETS.find(([id]) => presetStart(id, reference) === start)?.[0]
    : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Date range presets">
            {PRESETS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                disabled={!reference}
                aria-pressed={activePreset === id}
                onClick={() => applyRange(presetStart(id, reference), reference)}
                className={`text-sm px-3 py-1.5 border rounded min-h-11 ${
                  activePreset === id ? "bg-foreground text-background" : "hover:bg-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <form
            className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              if (!invalid) applyRange(start, end);
            }}
          >
            <label className="grid gap-1 text-sm">
              Start date
              <input type="date" className={control} value={start} max={reference || undefined}
                onChange={(event) => setDraft({ start: event.target.value, end })} />
            </label>
            <label className="grid gap-1 text-sm">
              End date
              <input type="date" className={control} value={end} max={reference || undefined}
                onChange={(event) => setDraft({ start, end: event.target.value })} />
            </label>
            <button type="submit" className={`${control} hover:bg-muted disabled:opacity-50`} disabled={!!invalid}>
              Apply range
            </button>
          </form>
          {draft && invalid && <p role="alert" className="text-sm text-destructive">{invalid}</p>}
          <div className="grid items-end gap-3 border-t pt-4 sm:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_auto]">
            {FILTERS.map(([key, label, optionKey]) => {
              const options = data?.options[optionKey] ?? [];
              const selected = query[key] ?? "";
              return (
                <label key={key} className="grid min-w-0 gap-1 text-sm">
                  {label}
                  <select
                    className={control}
                    value={selected}
                    disabled={!data}
                    onChange={(event) => update({ ...query, [key]: event.target.value })}
                  >
                    <option value="">All {optionKey}</option>
                    {selected && !options.includes(selected) && <option>{selected}</option>}
                    {options.map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>
              );
            })}
            <button
              type="button"
              disabled={!FILTERS.some(([key]) => query[key])}
              onClick={() => update({ start_date: query.start_date, end_date: query.end_date })}
              className="min-h-11 rounded-md px-3 text-sm hover:bg-muted disabled:opacity-50"
            >Clear filters</button>
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span>Up to 90 days. Filters apply to both periods.</span>
            <span>
              Data freshness: {freshness?.status ?? "UNKNOWN"}
              {freshness?.last_updated && ` · ${formatIsoTimestamp(freshness.last_updated)}`}
              {data?.snapshot_label && ` · ${data.snapshot_label}`}
            </span>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div role="status">
          <span className="sr-only">Loading filtered costs</span>
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error ? (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-destructive">{error}</p>
          <button type="button" className={control} onClick={() => update({ ...query })}>Retry</button>
        </div>
      ) : data && <ExplorerResults data={data} />}
    </div>
  );
}

function ExplorerResults({ data }: { data: CostExplorerResponse }) {
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: data.currency });
  const signedMoney = new Intl.NumberFormat("en-US", {
    style: "currency", currency: data.currency, signDisplay: "exceptZero",
  });
  const changeLabel = data.change_percent !== null
    ? `${data.change_percent > 0 ? "+" : ""}${data.change_percent.toFixed(2)}% vs previous period`
    : data.change_amount === null ? "Incomplete billing history" : "No positive baseline for % change";

  return (
    <section aria-label="Filtered cost results" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-live="polite">
        <CostSummaryCard
          title="Period total"
          value={data.days_with_data ? money.format(data.total_cost) : "—"}
          subtitle={periodLabel(data.period_start, data.period_end)}
        />
        <CostSummaryCard
          title="Previous period"
          value={data.previous_days_with_data ? money.format(data.previous_period_cost) : "—"}
          subtitle={periodLabel(data.previous_period_start, data.previous_period_end)}
        />
        <CostSummaryCard
          title="Change in net cost"
          value={data.change_amount === null ? "—" : signedMoney.format(data.change_amount)}
          subtitle={changeLabel}
        />
        <CostSummaryCard
          title="Daily average"
          value={data.average_daily_cost === null ? "—" : money.format(data.average_daily_cost)}
          subtitle={`${data.days_with_data} of ${data.day_count} days with matching data`}
        />
      </div>
      {data.change_amount === null && (
        <p role="status" className="text-sm text-muted-foreground">
          Matching days: {data.days_with_data}/{data.day_count} selected, {data.previous_days_with_data}/{data.day_count} previous.
          Totals cover available records only. Change requires complete data for both periods.
        </p>
      )}
      {data.days_with_data === 0 ? (
        <p role="status" className="rounded-lg border p-6 text-sm">No billing records match this date range and filters.</p>
      ) : (
        <>
          <CostTrendChart data={data.daily_costs} currency={data.currency} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <BreakdownChart title="Cost by Service" data={data.by_service.breakdown} currency={data.currency} />
            <BreakdownChart title="Cost by Project" data={data.by_project.breakdown} currency={data.currency} />
            <BreakdownChart title="Cost by Environment" data={data.by_environment.breakdown} currency={data.currency} />
          </div>
        </>
      )}
    </section>
  );
}