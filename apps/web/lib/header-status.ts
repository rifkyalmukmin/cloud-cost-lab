import type { DataFreshness, HealthStatus, ReadyStatus } from "@/lib/api";

export function headerStatus(
  offline: boolean,
  health: HealthStatus | null,
  ready: ReadyStatus | null,
  freshness: DataFreshness | null,
): string {
  if (offline) return "API unreachable";
  if (!health) return "Connecting to API";
  if (ready?.provider === "gcp") {
    const age = freshness?.data_age_hours;
    const ageLabel = age == null ? "age unknown" : `${age.toFixed(1)} hours old`;
    return `API ${health.status} · GCP billing · ${ageLabel}`;
  }
  return `API ${health.status} · Demo data`;
}
