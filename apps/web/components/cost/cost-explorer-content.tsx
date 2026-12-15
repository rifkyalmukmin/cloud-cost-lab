"use client";

import { useCallback, useEffect, useState } from "react";
import { BreakdownChart } from "@/components/dashboard/breakdown-chart";
import { CostTrendChart } from "@/components/dashboard/cost-trend-chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { CostBreakdownResponse, CostTrendResponse } from "@/lib/api";
import {
  getCostByEnvironment,
  getCostByProject,
  getCostByService,
  getCostSummary,
  getCostTrend,
} from "@/lib/api";
import { formatIsoDate, formatIsoTimestamp } from "@/lib/dates";

type Preset = "7d" | "30d" | "90d" | "mtd";

function parseReferenceDate(freshness: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(freshness);
  return match ? match[1] : freshness.slice(0, 10);
}

function shiftIsoDate(iso: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) {
    return iso;
  }
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function monthStartIso(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) {
    return iso;
  }
  return `${match[1]}-${match[2]}-01`;
}

function presetRange(preset: Preset, referenceEnd: string): { start_date: string; end_date: string } {
  const end_date = referenceEnd;
  if (preset === "mtd") {
    return { start_date: monthStartIso(referenceEnd), end_date };
  }
  const days = preset === "7d" ? 6 : preset === "30d" ? 29 : 89;
  return { start_date: shiftIsoDate(referenceEnd, -days), end_date };
}

export function CostExplorerContent() {
  const [referenceEnd, setReferenceEnd] = useState<string | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState<string>("");
  const [freshnessLine, setFreshnessLine] = useState<string>("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [activePreset, setActivePreset] = useState<Preset>("30d");
  const [trend, setTrend] = useState<CostTrendResponse | null>(null);
  const [byService, setByService] = useState<CostBreakdownResponse | null>(null);
  const [byProject, setByProject] = useState<CostBreakdownResponse | null>(null);
  const [byEnvironment, setByEnvironment] = useState<CostBreakdownResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadExplorer = useCallback(async (range: { start_date: string; end_date: string }) => {
    try {
      setLoading(true);
      setError(false);
      const [t, svc, proj, env] = await Promise.all([
        getCostTrend(range),
        getCostByService(range),
        getCostByProject(range),
        getCostByEnvironment(range),
      ]);
      setTrend(t);
      setByService(svc);
      setByProject(proj);
      setByEnvironment(env);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getCostSummary()
      .then((summary) => {
        if (cancelled) {
          return;
        }
        const ref = parseReferenceDate(summary.data_freshness);
        setReferenceEnd(ref);
        setSnapshotLabel(summary.snapshot_label);
        setFreshnessLine(
          `${summary.freshness_status} · ${formatIsoTimestamp(summary.data_freshness)}`,
        );
        const range = presetRange("30d", ref);
        setStartDate(range.start_date);
        setEndDate(range.end_date);
        return loadExplorer(range);
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadExplorer]);

  function applyPreset(preset: Preset) {
    if (!referenceEnd) {
      return;
    }
    const range = presetRange(preset, referenceEnd);
    setActivePreset(preset);
    setStartDate(range.start_date);
    setEndDate(range.end_date);
    void loadExplorer(range);
  }

  function applyCustomRange() {
    if (!startDate || !endDate || startDate > endDate) {
      return;
    }
    setActivePreset("30d");
    void loadExplorer({ start_date: startDate, end_date: endDate });
  }

  const periodLabel =
    trend?.period_start && trend?.period_end
      ? `${formatIsoDate(trend.period_start)} – ${formatIsoDate(trend.period_end)}`
      : "—";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Date range</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["7d", "Last 7 days"],
                ["30d", "Last 30 days"],
                ["90d", "Last 90 days"],
                ["mtd", "Month to date"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`text-sm px-3 py-1.5 border rounded min-h-11 ${
                  activePreset === id ? "bg-foreground text-background" : "hover:bg-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-muted-foreground flex flex-col gap-1">
              Start
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="text-sm border rounded px-2 py-1.5 bg-background min-h-11"
              />
            </label>
            <label className="text-xs text-muted-foreground flex flex-col gap-1">
              End
              <input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="text-sm border rounded px-2 py-1.5 bg-background min-h-11"
              />
            </label>
            <button
              type="button"
              onClick={applyCustomRange}
              disabled={!startDate || !endDate || startDate > endDate}
              className="text-sm px-3 py-1.5 border rounded min-h-11 disabled:opacity-50"
            >
              Apply range
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Breakdowns and trend use the selected window (API maximum 90 days). Overview keeps the
            current-month summary.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Period total</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-32" />
            ) : error ? (
              <p className="text-sm text-destructive">Failed to load</p>
            ) : (
              <>
                <div className="text-2xl font-bold">${(trend?.total_cost ?? 0).toFixed(2)}</div>
                <p className="text-xs text-muted-foreground mt-1">{periodLabel}</p>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Data freshness</CardTitle>
          </CardHeader>
          <CardContent>
            {loading && !freshnessLine ? (
              <Skeleton className="h-8 w-48" />
            ) : (
              <div className="text-sm text-muted-foreground space-y-1">
                <div>{freshnessLine || "—"}</div>
                {snapshotLabel ? <div>Snapshot: {snapshotLabel}</div> : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <CostTrendChart data={trend?.daily_costs ?? null} loading={loading} error={error} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <BreakdownChart
          title="Cost by Service"
          data={byService?.breakdown ?? null}
          loading={loading}
          error={error}
        />
        <BreakdownChart
          title="Cost by Project"
          data={byProject?.breakdown ?? null}
          loading={loading}
          error={error}
        />
        <BreakdownChart
          title="Cost by Environment"
          data={byEnvironment?.breakdown ?? null}
          loading={loading}
          error={error}
        />
      </div>
    </div>
  );
}