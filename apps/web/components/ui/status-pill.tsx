import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONES = {
  good: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  warn: "bg-amber-50 text-amber-900 ring-amber-200",
  bad: "bg-rose-50 text-rose-800 ring-rose-200",
  neutral: "bg-muted text-foreground/80 ring-border",
} as const;

export function StatusPill({
  children,
  tone = "neutral",
  label,
}: {
  children: ReactNode;
  tone?: keyof typeof TONES;
  label?: string;
}) {
  return (
    <span
      aria-label={label}
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}
