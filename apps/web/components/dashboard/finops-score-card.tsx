"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import type { FinOpsScore } from "@/lib/api";
import { ApiError, getFinOpsScore } from "@/lib/api";

export function FinOpsScoreCard() {
  const [score, setScore] = useState<FinOpsScore | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getFinOpsScore()
      .then((data) => {
        if (!cancelled) setScore(data);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof TypeError) {
          setError("The API is not reachable.");
          return;
        }
        if (caught instanceof ApiError) {
          setError(`The API returned ${caught.status}.`);
          return;
        }
        setError("Could not load the FinOps heuristic.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>FinOps health</CardTitle>
          <CardDescription>Project-specific heuristic. Not an industry score.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-destructive">{error}</CardContent>
      </Card>
    );
  }

  if (!score) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>FinOps health</CardTitle>
          <CardDescription>Project-specific heuristic. Not an industry score.</CardDescription>
        </div>
        <div className="text-right">
          <StatusPill tone="neutral">Heuristic</StatusPill>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {score.score}
            <span className="text-sm font-normal text-muted-foreground">/100</span>
          </p>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        {score.dimensions.map((dimension) => (
          <div key={dimension.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{dimension.name}</span>
              <span className="tabular-nums">{dimension.score}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${dimension.score}%` }}
              />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{dimension.basis}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
