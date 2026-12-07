"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { BudgetStatus } from "@/lib/api";
import { ApiError, getBudget, updateBudget } from "@/lib/api";

const INPUT_CLASS = "h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground";

const FILL_CLASS: Record<string, string> = {
  HEALTHY: "bg-primary",
  WARNING: "bg-amber-500",
  CRITICAL: "bg-orange-500",
  EXCEEDED: "bg-destructive",
};

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

function formValues(budget: BudgetStatus): { limit: string; warning: string; critical: string } {
  return {
    limit: String(budget.budget.limit),
    warning: String(budget.budget.warning_threshold),
    critical: String(budget.budget.critical_threshold),
  };
}

function readNumber(value: string, label: string): number {
  const parsed = Number(value);
  if (value.trim() === "" || !Number.isFinite(parsed)) {
    throw new Error(`${label} must be a finite number`);
  }
  return parsed;
}

export function BudgetContent() {
  const [budget, setBudget] = useState<BudgetStatus | null>(null);
  const [limit, setLimit] = useState("");
  const [warning, setWarning] = useState("");
  const [critical, setCritical] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getBudget()
      .then((data) => {
        if (cancelled) return;
        setBudget(data);
        const values = formValues(data);
        setLimit(values.limit);
        setWarning(values.warning);
        setCritical(values.critical);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof TypeError) {
          setError("The API is not reachable.");
        } else if (caught instanceof ApiError) {
          setError(`Could not load the budget (${caught.status}).`);
        } else {
          setError("Could not load the budget.");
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

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    try {
      const nextLimit = readNumber(limit, "Limit");
      const nextWarning = readNumber(warning, "Warning");
      const nextCritical = readNumber(critical, "Critical");
      if (nextLimit <= 0 || nextLimit > 1_000_000) {
        throw new Error("Limit must be greater than 0 and at most 1000000");
      }
      if (nextWarning <= 0 || nextWarning >= 100) {
        throw new Error("Warning must be greater than 0 and less than 100");
      }
      if (nextCritical <= 0 || nextCritical >= 100) {
        throw new Error("Critical must be greater than 0 and less than 100");
      }
      if (nextWarning >= nextCritical) {
        throw new Error("Warning must be below critical");
      }
      setFormError(null);
      setSaving(true);
      const updated = await updateBudget({
        limit: nextLimit,
        warning_threshold: nextWarning,
        critical_threshold: nextCritical,
      });
      setBudget(updated);
      const values = formValues(updated);
      setLimit(values.limit);
      setWarning(values.warning);
      setCritical(values.critical);
      setSaved(true);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Could not save the budget");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <Skeleton className="h-40 w-full" />;
  }

  if (error || !budget) {
    return (
      <Card className="border-destructive/50">
        <CardContent className="py-8">
          <p className="text-sm text-destructive">{error ?? "The API is not reachable."}</p>
        </CardContent>
      </Card>
    );
  }

  const used = Math.min(Math.max(budget.current.utilization_pct, 0), 100);
  const over = Math.max(0, budget.current.spend - budget.budget.limit);
  const fillClass = FILL_CLASS[budget.current.status] ?? "bg-primary";

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Monthly limit</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            role="meter"
            aria-label="Current spend against the monthly limit"
            aria-valuemin={0}
            aria-valuemax={budget.budget.limit}
            aria-valuenow={budget.current.spend}
            aria-valuetext={`${money(budget.current.spend)} of ${money(budget.budget.limit)}, ${budget.current.status}`}
            className="relative h-3 rounded-full bg-muted"
          >
            <div className={`h-full rounded-full ${fillClass}`} style={{ width: `${used}%` }} />
            <span
              className="absolute top-0 h-full w-0.5 bg-foreground/70"
              style={{ left: `${budget.budget.warning_threshold}%` }}
            />
            <span
              className="absolute top-0 h-full w-0.5 bg-foreground"
              style={{ left: `${budget.budget.critical_threshold}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>
              {money(budget.current.spend)} used · {budget.current.utilization_pct.toFixed(1)}%
            </span>
            <span>
              {over > 0
                ? `Over by ${money(over)}`
                : `${money(budget.current.remaining)} remaining`}
            </span>
            <span>Warning {budget.budget.warning_threshold}%</span>
            <span>Critical {budget.budget.critical_threshold}%</span>
          </div>

          <form onSubmit={(event) => void onSubmit(event)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Limit (USD)
                <input
                  type="number"
                  min={0.01}
                  max={1_000_000}
                  step="0.01"
                  value={limit}
                  onChange={(event) => {
                    setLimit(event.target.value);
                    setSaved(false);
                  }}
                  className={INPUT_CLASS}
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Warning %
                <input
                  type="number"
                  min={0.01}
                  max={99.99}
                  step="0.01"
                  value={warning}
                  onChange={(event) => {
                    setWarning(event.target.value);
                    setSaved(false);
                  }}
                  className={INPUT_CLASS}
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Critical %
                <input
                  type="number"
                  min={0.01}
                  max={99.99}
                  step="0.01"
                  value={critical}
                  onChange={(event) => {
                    setCritical(event.target.value);
                    setSaved(false);
                  }}
                  className={INPUT_CLASS}
                  required
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save budget"}
              </button>
              {saved ? <p className="text-sm text-muted-foreground">Budget saved.</p> : null}
            </div>
            {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
            <p className="text-xs text-muted-foreground">
              This limit stays on the running API and returns to $500 when that process restarts.
            </p>
          </form>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Limit</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{money(budget.budget.limit)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Warning {budget.budget.warning_threshold}% · Critical {budget.budget.critical_threshold}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Current spend</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{money(budget.current.spend)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {budget.current.utilization_pct.toFixed(1)}% used ·{" "}
              {over > 0 ? `${money(over)} over` : `${money(budget.current.remaining)} remaining`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Current status</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{budget.current.status}</p>
            <p className="text-xs text-muted-foreground mt-1">HEALTHY, WARNING, CRITICAL, or EXCEEDED</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Projected status</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{budget.projected.status}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {money(budget.projected.spend)} · {budget.projected.utilization_pct.toFixed(1)}% of the limit
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Alerts</CardTitle>
        </CardHeader>
        <CardContent>
          {budget.alerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No budget alerts. Status is {budget.current.status}.</p>
          ) : (
            <ul className="space-y-3">
              {budget.alerts.map((alert) => {
                const exceeded = alert.message.toLowerCase().startsWith("budget exceeded");
                return (
                  <li key={`${alert.severity}-${alert.message}`} className="text-sm">
                    <p>
                      <span className="font-medium">{alert.severity}:</span> {alert.message}
                    </p>
                    <p className="text-muted-foreground">{alert.recommendation}</p>
                    {exceeded ? (
                      <Link href="/recommendations" className="mt-1 inline-block text-primary underline">
                        Review recommendations
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
