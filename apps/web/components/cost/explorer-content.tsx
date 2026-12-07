"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BreakdownChart } from "@/components/dashboard/breakdown-chart";
import { CostSummaryCard } from "@/components/dashboard/cost-summary-card";
import { CostTrendChart } from "@/components/dashboard/cost-trend-chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { CostExplorerResponse, DailyCost } from "@/lib/api";
import { getCostExplorer } from "@/lib/api";
import { formatIsoDate } from "@/lib/dates";

type Preset = "month" | "7" | "30" | "previous";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "month", label: "Month to date" },
  { id: "7", label: "Last 7 days" },
  { id: "30", label: "Last 30 days" },
  { id: "previous", label: "Previous month" },
];

const INPUT_CLASS = "h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground";

function shiftIsoDate(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

function previousCalendarMonth(iso: string): { start: string; end: string } {
  const [year, month] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1, 0));
  const start = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1));
  return {
    start: start.toISOString().slice(0, 10),
    end: last.toISOString().slice(0, 10),
  };
}

function rangeFor(preset: Preset, referenceDate: string): { start: string; end: string } {
  if (preset === "month") {
    return { start: `${referenceDate.slice(0, 7)}-01`, end: referenceDate };
  }
  if (preset === "7") {
    return { start: shiftIsoDate(referenceDate, -6), end: referenceDate };
  }
  if (preset === "30") {
    return { start: shiftIsoDate(referenceDate, -29), end: referenceDate };
  }
  return previousCalendarMonth(referenceDate);
}

function activePreset(start: string, end: string, referenceDate: string): Preset | "custom" {
  if (!referenceDate) return "custom";
  if (!start && !end) return "month";
  return (
    PRESETS.find((preset) => {
      const range = rangeFor(preset.id, referenceDate);
      return range.start === start && range.end === end;
    })?.id ?? "custom"
  );
}

function formatMoney(value: number): string {
  return `$${value.toFixed(2)}`;
}

function formatRange(start: string, end: string): string {
  const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };
  return `${formatIsoDate(start, options)} – ${formatIsoDate(end, options)}`;
}

function withCurrent(options: string[], current: string): string[] {
  if (current && !options.includes(current)) return [current, ...options];
  return options;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-40 flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

export function ExplorerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startParam = searchParams.get("start_date") ?? "";
  const endParam = searchParams.get("end_date") ?? "";
  const serviceParam = searchParams.get("service") ?? "";
  const projectParam = searchParams.get("project") ?? "";
  const environmentParam = searchParams.get("environment") ?? "";
  const invalidRange = Boolean(startParam && endParam && startParam > endParam);

  const [data, setData] = useState<CostExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (invalidRange) return;
    let cancelled = false;
    getCostExplorer({
      start_date: startParam || undefined,
      end_date: endParam || undefined,
      service: serviceParam || undefined,
      project: projectParam || undefined,
      environment: environmentParam || undefined,
    })
      .then((payload) => {
        if (!cancelled) {
          setData(payload);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load cost explorer");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [endParam, environmentParam, invalidRange, projectParam, serviceParam, startParam]);

  function replace(patch: Record<string, string>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    router.replace(query ? `/cost?${query}` : "/cost", { scroll: false });
  }

  const referenceDate = data?.reference_date ?? "";
  const selectedPreset = activePreset(startParam, endParam, referenceDate);
  const startValue = startParam || data?.period_start || "";
  const endValue = endParam || data?.period_end || "";
  const filtersActive = Boolean(serviceParam || projectParam || environmentParam || startParam || endParam);
  const stale = Boolean(
    data &&
      ((startParam && startParam !== data.period_start) ||
        (endParam && endParam !== data.period_end) ||
        serviceParam !== (data.filters.service ?? "") ||
        projectParam !== (data.filters.project ?? "") ||
        environmentParam !== (data.filters.environment ?? "")),
  );
  const peakDate = useMemo(() => peakCostDate(data?.daily_costs ?? []), [data]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Date range presets">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={selectedPreset === preset.id}
            disabled={!referenceDate}
            onClick={() => {
              const range = rangeFor(preset.id, referenceDate);
              replace({ start_date: range.start, end_date: range.end });
            }}
            className={`min-h-11 rounded-full px-3 text-sm ring-1 ring-inset disabled:opacity-50 ${
              selectedPreset === preset.id
                ? "bg-primary text-primary-foreground ring-primary"
                : "bg-card text-foreground ring-border hover:bg-muted"
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field label="Start">
          <input
            type="date"
            value={startValue}
            max={referenceDate || undefined}
            onChange={(event) =>
              replace({ start_date: event.target.value, end_date: endValue })
            }
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="End">
          <input
            type="date"
            value={endValue}
            max={referenceDate || undefined}
            onChange={(event) =>
              replace({ start_date: startValue, end_date: event.target.value })
            }
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Service">
          <select
            value={serviceParam}
            onChange={(event) => replace({ service: event.target.value })}
            className={INPUT_CLASS}
          >
            <option value="">All services</option>
            {withCurrent(data?.options.services ?? [], serviceParam).map((service) => (
              <option key={service} value={service}>
                {service}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Project">
          <select
            value={projectParam}
            onChange={(event) => replace({ project: event.target.value })}
            className={INPUT_CLASS}
          >
            <option value="">All projects</option>
            {withCurrent(data?.options.projects ?? [], projectParam).map((project) => (
              <option key={project} value={project}>
                {project}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Environment">
          <select
            value={environmentParam}
            onChange={(event) => replace({ environment: event.target.value })}
            className={INPUT_CLASS}
          >
            <option value="">All environments</option>
            {withCurrent(data?.options.environments ?? [], environmentParam).map((environment) => (
              <option key={environment} value={environment}>
                {environment}
              </option>
            ))}
          </select>
        </Field>
        {filtersActive ? (
          <button
            type="button"
            onClick={() =>
              replace({
                start_date: "",
                end_date: "",
                service: "",
                project: "",
                environment: "",
              })
            }
            className="h-11 rounded-lg px-3 text-sm text-primary hover:bg-muted"
          >
            Reset
          </button>
        ) : null}
      </div>

      <ActiveFilters
        service={serviceParam}
        project={projectParam}
        environment={environmentParam}
        onClear={(key) => replace({ [key]: "" })}
      />

      {invalidRange ? <p className="text-sm text-destructive">Start date is after the end date.</p> : null}
      {error && !invalidRange ? <p className="text-sm text-destructive">{error}</p> : null}

      {invalidRange ? null : loading && !data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        </div>
      ) : data ? (
        <ExplorerResults data={data} loading={(loading || stale) && !error} peakDate={peakDate} />
      ) : null}
    </div>
  );
}

function ActiveFilters({
  service,
  project,
  environment,
  onClear,
}: {
  service: string;
  project: string;
  environment: string;
  onClear: (key: "service" | "project" | "environment") => void;
}) {
  const chips = [
    service ? { key: "service" as const, label: service } : null,
    project ? { key: "project" as const, label: project } : null,
    environment ? { key: "environment" as const, label: environment } : null,
  ].filter((chip) => chip !== null);

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2" aria-label="Active filters">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={() => onClear(chip.key)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-3 text-sm text-accent-foreground ring-1 ring-inset ring-primary/20"
        >
          {chip.label}
          <span aria-hidden="true">×</span>
          <span className="sr-only">Remove {chip.label} filter</span>
        </button>
      ))}
    </div>
  );
}

function ExplorerResults({
  data,
  loading,
  peakDate,
}: {
  data: CostExplorerResponse;
  loading: boolean;
  peakDate: string | null;
}) {
  const comparison = formatRange(data.previous_period_start, data.previous_period_end);
  const incompletePrevious = data.previous_days_with_data < data.day_count;

  return (
    <div className={`space-y-6 ${loading ? "opacity-70" : ""}`} aria-busy={loading}>
      {loading ? <p className="text-sm text-muted-foreground">Updating…</p> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CostSummaryCard
          title="This period"
          value={formatMoney(data.total_cost)}
          subtitle={formatRange(data.period_start, data.period_end)}
          trend={
            data.change_percent === null
              ? undefined
              : { value: data.change_percent, label: "vs previous window" }
          }
        />
        <CostSummaryCard
          title="Previous period"
          value={formatMoney(data.previous_period_cost)}
          subtitle={comparison}
        />
        <CostSummaryCard
          title="Change"
          value={
            data.change_percent === null
              ? "—"
              : `${data.change_percent > 0 ? "+" : ""}${data.change_percent.toFixed(1)}%`
          }
          subtitle={
            data.change_percent === null
              ? "No cost in the previous window"
              : "Same number of days"
          }
        />
        <CostSummaryCard
          title="Average daily"
          value={formatMoney(data.average_daily_cost)}
          subtitle={`${formatMoney(data.previous_average_daily_cost)} in the previous window`}
        />
      </div>

      <p className="text-sm text-muted-foreground">
        Compared with {comparison}, the {data.day_count} days immediately before this range.
        {incompletePrevious && data.previous_days_with_data > 0
          ? ` Cost records exist on ${data.previous_days_with_data} of ${data.day_count} days in that window.`
          : ""}
        {data.snapshot_label ? ` Snapshot: ${data.snapshot_label}.` : ""}
      </p>

      {data.daily_costs.length === 0 ? (
        <Card>
          <CardContent className="py-8">
            <p className="text-sm text-muted-foreground">
              No cost records match this range and filters.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <CostTrendChart data={data.daily_costs} />
          <DailyCostTable rows={data.daily_costs} peakDate={peakDate} totalNet={data.total_cost} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <BreakdownChart title="Cost by Service" data={data.by_service.breakdown} />
            <BreakdownChart title="Cost by Project" data={data.by_project.breakdown} />
            <BreakdownChart title="Cost by Environment" data={data.by_environment.breakdown} />
          </div>
        </>
      )}
    </div>
  );
}

function DailyCostTable({
  rows,
  peakDate,
  totalNet,
}: {
  rows: DailyCost[];
  peakDate: string | null;
  totalNet: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Daily cost</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Daily gross and net cost for the selected range</caption>
            <thead className="sticky top-0 bg-card text-left text-muted-foreground">
              <tr className="border-b border-border">
                <th scope="col" className="px-4 py-2 font-medium">Date</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Cost</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const highest = row.date === peakDate && rows.length > 1;
                return (
                  <tr key={row.date} className={highest ? "bg-accent/60" : undefined}>
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      {formatIsoDate(row.date, { month: "short", day: "numeric", year: "numeric" })}
                      {highest ? (
                        <span className="ml-2 text-xs font-medium text-primary">Highest</span>
                      ) : null}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMoney(row.cost)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMoney(row.net_cost)}</td>
                  </tr>
              );
            })}
            </tbody>
            <tfoot>
              <tr className="border-t border-border font-medium">
                <th scope="row" className="px-4 py-2 text-left">Period net</th>
                <td />
                <td className="px-4 py-2 text-right tabular-nums">{formatMoney(totalNet)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function peakCostDate(rows: DailyCost[]): string | null {
  if (rows.length < 2) return null;
  const peak = rows.reduce((best, row) => (row.net_cost > best.net_cost ? row : best));
  const lowest = rows.reduce((best, row) => (row.net_cost < best.net_cost ? row : best));
  if (peak.net_cost === lowest.net_cost) return null;
  return peak.date;
}
