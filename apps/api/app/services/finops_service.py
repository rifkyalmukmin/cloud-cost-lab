"""Project-specific FinOps health heuristic.

Six dimensions are averaged into one score. The result is not an industry
benchmark. Each dimension names the inputs it used.
"""

from datetime import date
from typing import Optional

from app.clock import as_of_now, reference_today
from app.services.cost_service import cost_service
from app.services.forecast_service import forecast_service
from app.services.mock_data import RESOURCES
from app.services.policy_service import policy_service
from app.services.savings_service import savings_service

DIMENSIONS = (
    "visibility",
    "allocation",
    "optimization",
    "governance",
    "forecasting",
    "automation",
)


def _clamp(value: float) -> int:
    return max(0, min(100, int(round(value))))


def _assigned(value: object) -> bool:
    text = str(value or "").strip()
    return bool(text) and text.casefold() != "unallocated"


def _as_date(value: object) -> Optional[date]:
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            return date.fromisoformat(value[:10])
        except ValueError:
            return None
    return None


def visibility_score(status: str, month_cost: float) -> int:
    """Fresh billing data with spend scores higher than stale or empty data."""
    fresh = status == "FRESH"
    stale = status == "STALE"
    has_cost = month_cost > 0
    if fresh and has_cost:
        return 100
    if fresh:
        return 60
    if stale and has_cost:
        return 40
    if stale:
        return 20
    return 0


def allocation_score(rows: list[dict]) -> tuple[int, float, float]:
    """Share of net cost that has environment, team, and application."""
    total = 0.0
    allocated = 0.0
    for row in rows:
        net = float(row.get("net_cost") or 0)
        total += net
        if (
            _assigned(row.get("environment"))
            and _assigned(row.get("team"))
            and _assigned(row.get("application"))
        ):
            allocated += net
    if total <= 0:
        return 0, 0.0, 0.0
    return _clamp(100 * allocated / total), round(allocated, 2), round(total, 2)


def optimization_score(month_cost: float, remaining_potential: float) -> int:
    """Remaining estimated waste lowers the score. Realized savings do not."""
    if month_cost <= 0 and remaining_potential <= 0:
        return 100
    if month_cost <= 0:
        return 0
    ratio = min(1.0, max(0.0, remaining_potential) / month_cost)
    return _clamp(100 * (1 - ratio))


def governance_score(passed: int, warnings: int, violations: int) -> int:
    """A pass is full credit, a warning is half, and a violation is none."""
    total = passed + warnings + violations
    if total <= 0:
        return 0
    credit = passed + (0.5 * warnings)
    return _clamp(100 * credit / total)


def forecasting_score(forecast: dict) -> int:
    """A 30-day range from longer history scores higher. No forecast is zero."""
    if forecast.get("error") or "monthly_summary" not in forecast:
        return 0
    summary = forecast["monthly_summary"]
    if "lower_bound" not in summary or "upper_bound" not in summary:
        return 0
    days = int(forecast.get("historical_days") or 0)
    if days >= 30:
        return 100
    if days >= 14:
        return 80
    if days >= 7:
        return 60
    return 0


def automation_score(
    *,
    has_recommendations: bool,
    has_audit: bool,
    has_verified: bool,
    has_schedule: bool,
) -> int:
    """Each recorded loop adds 25. A schedule is the only automated action."""
    points = 0
    if has_recommendations:
        points += 25
    if has_audit:
        points += 25
    if has_verified:
        points += 25
    if has_schedule:
        points += 25
    return points


def overall_score(scores: list[int]) -> int:
    if not scores:
        return 0
    return _clamp(sum(scores) / len(scores))


class FinOpsService:
    def score(self) -> dict:
        """Return the six dimensions and their arithmetic mean."""
        ref = reference_today()
        summary = cost_service.get_summary(ref)
        month_cost = float(summary["current_month_cost"])
        freshness = str(summary.get("freshness_status") or "UNKNOWN")
        visibility = visibility_score(freshness, month_cost)

        month_start = ref.replace(day=1)
        month_rows = []
        for row in cost_service.records:
            usage_date = _as_date(row.get("usage_date"))
            if usage_date is not None and month_start <= usage_date <= ref:
                month_rows.append(row)
        allocation, allocated_cost, allocation_total = allocation_score(month_rows)

        savings = savings_service.get_savings_summary()
        remaining = float(savings["total_potential_savings"])
        optimization = optimization_score(month_cost, remaining)

        policy = policy_service.evaluate_policies()["summary"]
        governance = governance_score(
            int(policy["passed"]),
            int(policy["warnings"]),
            int(policy["violations"]),
        )

        forecast = forecast_service.forecast_cost(ref, 30)
        forecasting = forecasting_score(forecast)

        published = savings_service.list_recommendations(end_date=ref)
        has_schedule = any(bool(resource.get("scheduled")) for resource in RESOURCES)
        automation = automation_score(
            has_recommendations=bool(published),
            has_audit=bool(savings_service.get_audit_log()),
            has_verified=any(item.get("status") == "VERIFIED" for item in published),
            has_schedule=has_schedule,
        )

        dimensions = [
            {
                "key": "visibility",
                "name": "Visibility",
                "score": visibility,
                "basis": (
                    f"Billing freshness is {freshness} and month-to-date cost is ${month_cost:.2f}."
                ),
            },
            {
                "key": "allocation",
                "name": "Allocation",
                "score": allocation,
                "basis": (
                    f"${allocated_cost:.2f} of ${allocation_total:.2f} month-to-date net cost "
                    "has environment, team, and application. Blank values stay UNALLOCATED."
                ),
            },
            {
                "key": "optimization",
                "name": "Optimization",
                "score": optimization,
                "basis": (
                    f"Estimated remaining waste is ${remaining:.2f} against ${month_cost:.2f} "
                    "month-to-date cost. Realized savings are not counted as waste."
                ),
            },
            {
                "key": "governance",
                "name": "Governance",
                "score": governance,
                "basis": (
                    f"{policy['passed']} pass, {policy['warnings']} warning, "
                    f"{policy['violations']} violation. A warning counts as half a pass."
                ),
            },
            {
                "key": "forecasting",
                "name": "Forecasting",
                "score": forecasting,
                "basis": _forecast_basis(forecast),
            },
            {
                "key": "automation",
                "name": "Automation",
                "score": automation,
                "basis": (
                    "Twenty-five points each for recommendations, an audit log, a verified saving, "
                    "and a recorded resource schedule. Impactful actions stay manual."
                ),
            },
        ]
        scores = [visibility, allocation, optimization, governance, forecasting, automation]
        return {
            "label": "project-specific heuristic",
            "score": overall_score(scores),
            "dimensions": dimensions,
            "evaluated_at": as_of_now().isoformat() + "Z",
        }


def _forecast_basis(forecast: dict) -> str:
    if forecast.get("error") or "monthly_summary" not in forecast:
        return "No 30-day forecast could be produced from the available history."
    summary = forecast["monthly_summary"]
    days = int(forecast.get("historical_days") or 0)
    lower = float(summary.get("lower_bound") or 0)
    upper = float(summary.get("upper_bound") or 0)
    return (
        f"30-day range ${lower:.2f}–${upper:.2f} from {days} historical days. "
        "The range is an estimate, not an exact forecast."
    )


finops_service = FinOpsService()
