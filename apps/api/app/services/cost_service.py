"""Cost analytics service.

Aggregates cost data by various dimensions (service, project, environment)
and computes summaries, trends, and period comparisons.

Uses the BillingDataProvider abstraction to support both mock and real GCP data.
"""

import calendar
from datetime import date, timedelta
from typing import Optional

from app.clock import reference_today, snapshot_label
from app.providers.base import BillingDataProvider
from app.providers.factory import create_billing_provider

MAX_EXPLORER_DAYS = 366


class CostQuery:
    """Optional explorer filters. Blank strings mean the filter is unset."""

    def __init__(
        self,
        service: Optional[str] = None,
        project: Optional[str] = None,
        environment: Optional[str] = None,
    ):
        self.service = _clean(service)
        self.project = _clean(project)
        self.environment = _clean(environment)


def _clean(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


def _same(left: object, right: str) -> bool:
    return str(left or "").casefold() == right.casefold()


class CostService:
    def __init__(self, provider: Optional[BillingDataProvider] = None):
        self._provider = provider
        self._records: Optional[list[dict]] = None
        self._stored_aggregates: Optional[list[dict]] = None

    @property
    def provider(self) -> BillingDataProvider:
        if self._provider is None:
            self._provider = create_billing_provider()
        return self._provider

    @property
    def records(self) -> list[dict]:
        if self._records is None:
            self._records = self.provider.get_cost_records()
        return self._records

    def get_data_freshness(self) -> dict:
        """Get data freshness status from the provider."""
        freshness = self.provider.get_data_freshness()
        return freshness.to_dict()

    def get_summary(
        self,
        reference_date: Optional[date] = None,
        *,
        service: Optional[str] = None,
        project: Optional[str] = None,
        environment: Optional[str] = None,
    ) -> dict:
        ref = reference_date or reference_today()
        query = CostQuery(service, project, environment)

        current_month_start = ref.replace(day=1)
        previous_month_end = current_month_start - timedelta(days=1)
        previous_month_start = previous_month_end.replace(day=1)
        previous_cutoff = previous_month_start.replace(day=min(ref.day, previous_month_end.day))

        current_month_records = self._rows_between(current_month_start, ref, query)
        prev_month_records = self._rows_between(previous_month_start, previous_cutoff, query)

        current_month_cost = sum(r["net_cost"] for r in current_month_records)
        prev_month_cost = sum(r["net_cost"] for r in prev_month_records)

        days_elapsed = (ref - current_month_start).days + 1
        avg_daily = current_month_cost / max(days_elapsed, 1)
        month_length = calendar.monthrange(ref.year, ref.month)[1]
        projected = avg_daily * month_length

        mom_change = 0.0
        if prev_month_cost > 0:
            mom_change = ((current_month_cost - prev_month_cost) / prev_month_cost) * 100

        potential_savings = self._deduped_potential_savings(ref)

        freshness = self.provider.get_data_freshness()

        return {
            "current_month_cost": round(current_month_cost, 2),
            "previous_month_cost": round(prev_month_cost, 2),
            "mom_change_percent": round(mom_change, 2),
            "average_daily_cost": round(avg_daily, 2),
            "projected_month_cost": round(projected, 2),
            "month_length": month_length,
            "potential_savings": round(potential_savings, 2),
            "currency": "USD",
            "data_freshness": freshness.last_updated.isoformat() if freshness.last_updated else f"{ref.isoformat()}T04:00:00",
            "freshness_status": freshness.status,
            "snapshot_label": snapshot_label(),
        }

    def use_stored_aggregates(self, rows: Optional[list[dict]]) -> None:
        """Read explorer totals from persisted daily aggregates when present."""
        self._stored_aggregates = rows

    def _analysis_rows(self) -> list[dict]:
        if self._stored_aggregates is not None:
            return self._stored_aggregates
        return self.records

    def _deduped_potential_savings(self, reference_date: date) -> float:
        from app.services.recommendation_service import recommendation_service

        return recommendation_service.total_potential_savings(reference_date)

    def get_trend(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        *,
        service: Optional[str] = None,
        project: Optional[str] = None,
        environment: Optional[str] = None,
    ) -> dict:
        end = end_date or reference_today()
        start = start_date or (end - timedelta(days=29))
        query = CostQuery(service, project, environment)
        daily_costs = self._daily_costs(self._rows_between(start, end, query))
        total = sum(entry["net_cost"] for entry in daily_costs)

        return {
            "daily_costs": daily_costs,
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "total_cost": round(total, 2),
        }

    def get_by_service(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        *,
        service: Optional[str] = None,
        project: Optional[str] = None,
        environment: Optional[str] = None,
    ) -> dict:
        end = end_date or reference_today()
        start = start_date or end.replace(day=1)
        rows = self._rows_between(start, end, CostQuery(service, project, environment))
        return self._breakdown(rows, "service_name", "service", start, end)

    def get_by_project(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        *,
        service: Optional[str] = None,
        project: Optional[str] = None,
        environment: Optional[str] = None,
    ) -> dict:
        end = end_date or reference_today()
        start = start_date or end.replace(day=1)
        rows = self._rows_between(start, end, CostQuery(service, project, environment))
        return self._breakdown(rows, "project_name", "project", start, end)

    def get_by_environment(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        *,
        service: Optional[str] = None,
        project: Optional[str] = None,
        environment: Optional[str] = None,
    ) -> dict:
        end = end_date or reference_today()
        start = start_date or end.replace(day=1)
        rows = self._rows_between(start, end, CostQuery(service, project, environment))
        return self._breakdown(rows, "environment", "environment", start, end)

    def get_explorer(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        *,
        service: Optional[str] = None,
        project: Optional[str] = None,
        environment: Optional[str] = None,
    ) -> dict:
        """Cost for a chosen window, compared with the previous window of equal length."""
        ref = reference_today()
        end = end_date or ref
        start = start_date or end.replace(day=1)
        day_count = (end - start).days + 1
        if day_count < 1:
            raise ValueError("start_date must be on or before end_date")
        if day_count > MAX_EXPLORER_DAYS:
            raise ValueError(f"Date range cannot exceed {MAX_EXPLORER_DAYS} days")

        query = CostQuery(service, project, environment)
        previous_end = start - timedelta(days=1)
        previous_start = previous_end - timedelta(days=day_count - 1)
        current_rows = self._rows_between(start, end, query)
        previous_rows = self._rows_between(previous_start, previous_end, query)
        option_rows = self._rows_between(start, end, CostQuery())
        daily_costs = self._daily_costs(current_rows)
        previous_daily = self._daily_costs(previous_rows)
        total = round(sum(row["net_cost"] for row in current_rows), 2)
        previous_total = round(sum(row["net_cost"] for row in previous_rows), 2)
        change_percent = None
        if previous_total > 0:
            change_percent = round(((total - previous_total) / previous_total) * 100, 2)

        return {
            "reference_date": ref.isoformat(),
            "snapshot_label": snapshot_label(),
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "previous_period_start": previous_start.isoformat(),
            "previous_period_end": previous_end.isoformat(),
            "day_count": day_count,
            "days_with_data": len(daily_costs),
            "previous_days_with_data": len(previous_daily),
            "total_cost": total,
            "previous_period_cost": previous_total,
            "change_percent": change_percent,
            "average_daily_cost": round(total / day_count, 2),
            "previous_average_daily_cost": round(previous_total / day_count, 2),
            "currency": "USD",
            "filters": {
                "service": query.service,
                "project": query.project,
                "environment": query.environment,
            },
            "options": self._filter_options(option_rows),
            "daily_costs": daily_costs,
            "by_service": self._breakdown(current_rows, "service_name", "service", start, end),
            "by_project": self._breakdown(current_rows, "project_name", "project", start, end),
            "by_environment": self._breakdown(current_rows, "environment", "environment", start, end),
        }

    def _rows_between(self, start: date, end: date, query: CostQuery) -> list[dict]:
        return [
            row
            for row in self._analysis_rows()
            if start <= row["usage_date"] <= end and self._matches(row, query)
        ]

    def _matches(self, row: dict, query: CostQuery) -> bool:
        if query.service and not self._field_matches(
            row, ("service_name", "service_id"), query.service
        ):
            return False
        if query.project and not self._field_matches(
            row, ("project_name", "project_id"), query.project
        ):
            return False
        if query.environment and not _same(row.get("environment") or "UNALLOCATED", query.environment):
            return False
        return True

    def _field_matches(self, row: dict, fields: tuple[str, str], expected: str) -> bool:
        return any(_same(row.get(field), expected) for field in fields)

    def _daily_costs(self, rows: list[dict]) -> list[dict]:
        daily_map: dict[date, dict] = {}
        for row in rows:
            day = row["usage_date"]
            if day not in daily_map:
                daily_map[day] = {"date": day.isoformat(), "cost": 0.0, "net_cost": 0.0}
            daily_map[day]["cost"] += row["cost"]
            daily_map[day]["net_cost"] += row["net_cost"]

        daily_costs = sorted(daily_map.values(), key=lambda entry: entry["date"])
        for entry in daily_costs:
            entry["cost"] = round(entry["cost"], 2)
            entry["net_cost"] = round(entry["net_cost"], 2)
        return daily_costs

    def _breakdown(
        self,
        rows: list[dict],
        field: str,
        dimension: str,
        start: date,
        end: date,
    ) -> dict:
        totals: dict[str, float] = {}
        for row in rows:
            if field == "environment":
                name = row.get(field) or "UNALLOCATED"
            else:
                name = row[field]
            totals[name] = totals.get(name, 0.0) + row["net_cost"]

        total = sum(totals.values())
        breakdown = [
            {
                "dimension": dimension,
                "value": name,
                "total_cost": round(cost, 2),
                "net_cost": round(cost, 2),
                "percentage": round((cost / total) * 100, 1) if total > 0 else 0.0,
            }
            for name, cost in sorted(totals.items(), key=lambda item: -item[1])
        ]
        return {
            "breakdown": breakdown,
            "total_cost": round(total, 2),
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
        }

    def _filter_options(self, rows: list[dict]) -> dict:
        services = sorted({row["service_name"] for row in rows if row.get("service_name")})
        projects = sorted({row["project_name"] for row in rows if row.get("project_name")})
        environments = sorted({row.get("environment") or "UNALLOCATED" for row in rows})
        return {
            "services": services,
            "projects": projects,
            "environments": environments,
        }


cost_service = CostService()
