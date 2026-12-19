"""Cost analytics service.

Aggregates cost data by various dimensions (service, project, environment)
and computes summaries, trends, and period comparisons.

Uses the BillingDataProvider abstraction to support both mock and real GCP data.
"""

import calendar
from datetime import date, timedelta
from math import fsum
from typing import Optional

from app.clock import reference_today, snapshot_label
from app.providers.base import BillingDataProvider
from app.providers.factory import create_billing_provider


def _dimension(row: dict, key: str) -> str:
    if key == "environment":
        return row.get(key) or "UNALLOCATED"
    return row.get(f"{key}_name") or row.get(f"{key}_id") or "UNALLOCATED"


def _matches(row: dict, filters: dict[str, str | None]) -> bool:
    for key, value in filters.items():
        if not value or _dimension(row, key).casefold() == value.casefold():
            continue
        if key == "environment" or (row.get(f"{key}_id") or "").casefold() != value.casefold():
            return False
    return True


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

    def get_summary(self, reference_date: Optional[date] = None) -> dict:
        ref = reference_date or reference_today()
        rows = self._analysis_rows()

        current_month_start = ref.replace(day=1)
        previous_month_end = current_month_start - timedelta(days=1)
        previous_month_start = previous_month_end.replace(day=1)
        previous_cutoff = previous_month_start.replace(day=min(ref.day, previous_month_end.day))

        current_month_records = [
            r for r in rows
            if current_month_start <= r["usage_date"] <= ref
        ]
        prev_month_records = [
            r for r in rows
            if previous_month_start <= r["usage_date"] <= previous_cutoff
        ]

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

    def get_attribution_rows(self, usage_date: date) -> list[dict]:
        """Use the same billing source as the trend, without querying per spike."""
        return [row for row in self._analysis_rows() if row["usage_date"] == usage_date]

    def _deduped_potential_savings(self, reference_date: date) -> float:
        from app.services.recommendation_service import recommendation_service

        return recommendation_service.total_potential_savings(reference_date)

    def get_explorer(
        self,
        start: date,
        end: date,
        *,
        service: str | None = None,
        project: str | None = None,
        environment: str | None = None,
    ) -> dict:
        """Compare consecutive, equally sized windows from one billing snapshot."""
        days = (end - start).days + 1
        if days < 1 or start.toordinal() <= days:
            raise ValueError("Invalid date range for a previous-period comparison")
        previous_start = start - timedelta(days=days)
        filters = {
            "service": (service or "").strip() or None,
            "project": (project or "").strip() or None,
            "environment": (environment or "").strip() or None,
        }
        current: list[dict] = []
        previous: list[dict] = []
        options: dict[str, set[str]] = {key: set() for key in filters}
        for row in self._analysis_rows():
            day = row["usage_date"]
            if not previous_start <= day <= end:
                continue
            if day >= start:
                # Keep all choices available even if a filter combination has no matches.
                for key, values in options.items():
                    values.add(_dimension(row, key))
            if _matches(row, filters):
                (current if day >= start else previous).append(row)

        currencies = {row.get("currency") or "USD" for rows in (current, previous) for row in rows}
        if len(currencies) > 1:
            raise ValueError("Cannot compare costs across different currencies")

        daily = self._daily_costs(current)
        previous_days = len({row["usage_date"] for row in previous})
        total = round(fsum(row["net_cost"] for row in current), 2)
        previous_total = round(fsum(row["net_cost"] for row in previous), 2)
        complete = len(daily) == previous_days == days
        change = round(total - previous_total, 2) if complete else None
        return {
            "reference_date": reference_today().isoformat(),
            "snapshot_label": snapshot_label(),
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "previous_period_start": previous_start.isoformat(),
            "previous_period_end": (start - timedelta(days=1)).isoformat(),
            "day_count": days,
            "days_with_data": len(daily),
            "previous_days_with_data": previous_days,
            "total_cost": total,
            "previous_period_cost": previous_total,
            "change_amount": change,
            "change_percent": (
                round(change / previous_total * 100, 2)
                if change is not None and previous_total > 0 else None
            ),
            "average_daily_cost": round(total / len(daily), 2) if daily else None,
            "previous_average_daily_cost": (
                round(previous_total / previous_days, 2) if previous_days else None
            ),
            "currency": next(iter(currencies), "USD"),
            "filters": filters,
            "options": {f"{key}s": sorted(values) for key, values in options.items()},
            "daily_costs": daily,
            "by_service": self._breakdown(current, "service", start, end),
            "by_project": self._breakdown(current, "project", start, end),
            "by_environment": self._breakdown(current, "environment", start, end),
        }

    def get_trend(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> dict:
        end = end_date or reference_today()
        start = start_date or (end - timedelta(days=29))

        filtered = [
            r for r in self._analysis_rows()
            if start <= r["usage_date"] <= end
        ]

        daily_costs = self._daily_costs(filtered)
        return {
            "daily_costs": daily_costs,
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "total_cost": round(fsum(row["net_cost"] for row in filtered), 2),
        }

    @staticmethod
    def _daily_costs(rows: list[dict]) -> list[dict]:
        daily_map: dict[date, dict] = {}
        for r in rows:
            d = r["usage_date"]
            if d not in daily_map:
                daily_map[d] = {"date": d.isoformat(), "cost": 0.0, "net_cost": 0.0}
            daily_map[d]["cost"] += r["cost"]
            daily_map[d]["net_cost"] += r["net_cost"]

        daily_costs = sorted(daily_map.values(), key=lambda x: x["date"])
        for entry in daily_costs:
            entry["cost"] = round(entry["cost"], 2)
            entry["net_cost"] = round(entry["net_cost"], 2)

        return daily_costs

    def get_by_service(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> dict:
        return self._period_breakdown("service", start_date, end_date)

    def get_by_project(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> dict:
        return self._period_breakdown("project", start_date, end_date)

    def get_by_environment(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> dict:
        return self._period_breakdown("environment", start_date, end_date)

    def _period_breakdown(
        self, dimension: str, start_date: date | None, end_date: date | None
    ) -> dict:
        end = end_date or reference_today()
        start = start_date or end.replace(day=1)
        rows = [r for r in self._analysis_rows() if start <= r["usage_date"] <= end]
        return self._breakdown(rows, dimension, start, end)

    @staticmethod
    def _breakdown(rows: list[dict], dimension: str, start: date, end: date) -> dict:
        totals: dict[str, float] = {}
        for row in rows:
            name = _dimension(row, dimension)
            totals[name] = totals.get(name, 0.0) + row["net_cost"]

        total = fsum(row["net_cost"] for row in rows)
        breakdown = [
            {
                "dimension": dimension,
                "value": name,
                "total_cost": round(cost, 2),
                "net_cost": round(cost, 2),
                "percentage": round((cost / total) * 100, 1) if total > 0 else 0.0,
            }
            for name, cost in sorted(totals.items(), key=lambda x: -x[1])
        ]

        return {
            "breakdown": breakdown,
            "total_cost": round(total, 2),
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
        }


cost_service = CostService()
