"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import type { WeeklyReport } from "@/lib/api";
import { ApiError, getWeeklyReport } from "@/lib/api";
import { formatIsoDate, formatIsoTimestamp } from "@/lib/dates";

type Block =
  | { type: "h"; level: 1 | 2 | 3; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "table"; headers: string[]; rows: string[][] };

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

function splitRow(line: string): string[] {
  const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    const next = body[index + 1];
    if (char === "\\" && next === "|") {
      current += "|";
      index += 1;
      continue;
    }
    if (char === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
}

function parseMarkdown(source: string): Block[] {
  const lines = source.split("\n");
  const blocks: Block[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line.trim() === "") {
      index += 1;
      continue;
    }
    const heading = /^(#{1,3}) (.*)$/.exec(line);
    if (heading) {
      blocks.push({
        type: "h",
        level: heading[1].length as 1 | 2 | 3,
        text: heading[2],
      });
      index += 1;
      continue;
    }
    if (line.startsWith("|")) {
      const parsed: string[][] = [];
      while (index < lines.length && lines[index].startsWith("|")) {
        const cells = splitRow(lines[index]);
        if (!isSeparator(cells)) parsed.push(cells);
        index += 1;
      }
      if (parsed.length > 0) {
        blocks.push({ type: "table", headers: parsed[0], rows: parsed.slice(1) });
      }
      continue;
    }
    if (line.startsWith("- ")) {
      const items: string[] = [];
      while (index < lines.length && lines[index].startsWith("- ")) {
        items.push(lines[index].slice(2));
        index += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }
    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !lines[index].startsWith("#") &&
      !lines[index].startsWith("|") &&
      !lines[index].startsWith("- ")
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push({ type: "p", text: paragraph.join(" ") });
  }
  return blocks;
}

function MarkdownPreview({ source }: { source: string }) {
  const blocks = parseMarkdown(source);
  return (
    <article className="space-y-3 text-sm leading-relaxed">
      {blocks.map((block, index) => {
        if (block.type === "h") {
          const className =
            block.level === 1
              ? "text-lg font-semibold tracking-tight"
              : block.level === 2
                ? "pt-2 text-base font-semibold"
                : "text-sm font-semibold";
          if (block.level === 1) {
            return (
              <h2 key={index} className={className}>
                {block.text}
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3 key={index} className={className}>
                {block.text}
              </h3>
            );
          }
          return (
            <h4 key={index} className={className}>
              {block.text}
            </h4>
          );
        }
        if (block.type === "ul") {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5">
              {block.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "table") {
          return (
            <div key={index} className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                    {block.headers.map((header) => (
                      <th key={header} className="px-2 py-2 font-medium">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row) => (
                    <tr key={row.join("|")} className="border-b last:border-0">
                      {row.map((cell, cellIndex) => (
                        <td key={`${cell}-${cellIndex}`} className="px-2 py-2">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return (
          <p key={index} className="text-muted-foreground">
            {block.text}
          </p>
        );
      })}
    </article>
  );
}

function budgetTone(status: string): "good" | "warn" | "bad" | "neutral" {
  if (status === "HEALTHY") return "good";
  if (status === "WARNING") return "warn";
  if (status === "CRITICAL" || status === "EXCEEDED") return "bad";
  return "neutral";
}

function changeLabel(report: WeeklyReport): string {
  const change = report.cost.change_percent;
  if (change === null) return "Change n/a";
  const sign = change > 0 ? "+" : "";
  return `${sign}${change.toFixed(2)}% vs previous week`;
}

export function ReportsContent() {
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    let cancelled = false;
    getWeeklyReport()
      .then((data) => {
        if (!cancelled) setReport(data);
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
        setError("Could not load the weekly report.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function copyMarkdown() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.markdown);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  if (error) {
    return (
      <Card>
        <CardContent className="text-sm text-muted-foreground">{error}</CardContent>
      </Card>
    );
  }

  if (!report) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  const copyMessage =
    copyState === "copied"
      ? "Copied the markdown."
      : copyState === "failed"
        ? "Could not copy. The markdown source is below."
        : "";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="space-y-1">
            <p className="text-xs text-muted-foreground">Week cost</p>
            <p className="text-xl font-semibold">{money(report.cost.total_cost)}</p>
            <p className="text-xs text-muted-foreground">{changeLabel(report)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1">
            <p className="text-xs text-muted-foreground">Budget</p>
            <p className="text-xl font-semibold">{money(report.budget.spend)}</p>
            <StatusPill tone={budgetTone(report.budget.status)}>{report.budget.status}</StatusPill>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1">
            <p className="text-xs text-muted-foreground">Open potential savings</p>
            <p className="text-xl font-semibold">{money(report.savings.open_potential_savings)}</p>
            <p className="text-xs text-muted-foreground">
              {report.savings.open_count} open · realized {money(report.savings.realized_savings)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1">
            <p className="text-xs text-muted-foreground">Anomalies this week</p>
            <p className="text-xl font-semibold">{report.anomalies.in_week.length}</p>
            <p className="text-xs text-muted-foreground">
              {report.anomalies.lookback_count} in the {report.anomalies.lookback_days}-day detector
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {formatIsoDate(report.period_start, { month: "short", day: "numeric", year: "numeric" })}
          {" – "}
          {formatIsoDate(report.period_end, { month: "short", day: "numeric", year: "numeric" })}
          {" · generated "}
          {formatIsoTimestamp(report.generated_at)}
        </p>
        <div className="flex items-center gap-3">
          <p role="status" className="text-sm text-muted-foreground">
            {copyMessage}
          </p>
          <Button type="button" className="min-h-11" onClick={() => void copyMarkdown()}>
            Copy markdown
          </Button>
        </div>
      </div>

      <Card>
        <CardContent>
          <MarkdownPreview source={report.markdown} />
        </CardContent>
      </Card>

      <details className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10">
        <summary className="cursor-pointer font-medium">Markdown source</summary>
        <pre className="mt-3 max-w-full overflow-x-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
          {report.markdown}
        </pre>
      </details>
    </div>
  );
}
