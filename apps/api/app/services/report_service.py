"""Weekly report composed from the cost, anomaly, budget, and savings services.

The report does not recompute those figures. Potential savings stay estimates.
The budget section is month-to-date through the week ending date.
"""

from datetime import date, timedelta
from typing import Optional

from app.clock import as_of_now, reference_today, snapshot_label
from app.services.anomaly_service import anomaly_service
from app.services.budget_service import budget_service
from app.services.cost_service import cost_service
from app.services.savings_service import savings_service

WEEK_DAYS = 7
ANOMALY_LOOKBACK_DAYS = 30


def _money(value: float) -> str:
    return f"${value:.2f}"


def _cell(value: object) -> str:
    return str(value).replace("\\", "\\\\").replace("|", "\\|").replace("\n", " ")


def _peak_days(daily_costs: list[dict]) -> list[dict]:
    if not daily_costs:
        return []
    peak = max(float(item["net_cost"]) for item in daily_costs)
    return [
        {"date": item["date"], "net_cost": item["net_cost"]}
        for item in daily_costs
        if float(item["net_cost"]) == peak
    ]


def _split_anomalies(
    payload: dict,
    start: date,
    end: date,
) -> tuple[list[dict], list[dict], Optional[str]]:
    error = payload.get("error")
    if error:
        return [], [], str(error)
    start_iso = start.isoformat()
    end_iso = end.isoformat()
    in_week: list[dict] = []
    outside: list[dict] = []
    for item in payload.get("anomalies", []):
        day = str(item.get("date", ""))
        if start_iso <= day <= end_iso:
            in_week.append(item)
        else:
            outside.append(item)
    return in_week, outside, None


def _open_rows(recommendations: list[dict]) -> list[dict]:
    rows = []
    for item in recommendations:
        if item.get("status") != "OPEN":
            continue
        rows.append(
            {
                "id": item.get("id", ""),
                "title": item.get("title") or item.get("id") or "Recommendation",
                "resource_name": item.get("resource_name") or "Unknown resource",
                "potential_savings": round(float(item.get("potential_savings") or 0), 2),
                "risk": item.get("risk") or "UNKNOWN",
                "confidence": item.get("confidence") or "UNKNOWN",
                "effort": item.get("effort") or "UNKNOWN",
            }
        )
    rows.sort(key=lambda row: (-row["potential_savings"], str(row["title"])))
    return rows


def _change_sentence(cost: dict) -> str:
    previous = float(cost["previous_period_cost"])
    change = cost["change_percent"]
    window = f"{cost['previous_period_start']} to {cost['previous_period_end']}"
    if change is None:
        return (
            f"Previous week ({window}) cost was {_money(previous)}, "
            "so the change is not shown as a percentage."
        )
    if float(change) == 0:
        return f"Week cost is unchanged from the previous week ({window}, {_money(previous)})."
    direction = "higher" if float(change) > 0 else "lower"
    return (
        f"Week cost is {abs(float(change)):.2f}% {direction} than the previous week "
        f"({window}, {_money(previous)})."
    )


def _peak_sentence(cost: dict) -> str:
    days = cost["peak_days"]
    if not days:
        return "No billing records in this week."
    if len(days) == cost["days_with_data"] and cost["days_with_data"] > 1:
        return f"Daily net cost is flat at {_money(float(days[0]['net_cost']))}."
    rendered = ", ".join(f"{day['date']} ({_money(float(day['net_cost']))})" for day in days)
    label = "Highest spending day" if len(days) == 1 else "Highest spending days"
    return f"{label}: {rendered}."


def _anomaly_line(item: dict) -> str:
    return (
        f"- {item['date']}: observed {_money(float(item['actual']))}, "
        f"rolling average {_money(float(item['expected']))} "
        f"({float(item['percentage_change']):+.1f}%), "
        f"z-score {float(item['z_score']):.2f}, {item['severity']}. "
        f"Top service: {item.get('top_service') or 'unknown'}."
    )


def _anomaly_lines(anomalies: dict) -> list[str]:
    error = anomalies.get("error")
    if error:
        return [str(error), ""]
    in_week = anomalies["in_week"]
    outside = anomalies["outside_week"]
    lookback = anomalies["lookback_days"]
    total = len(in_week) + len(outside)
    if total == 0:
        return [f"The {lookback}-day detector found no anomalies.", ""]
    noun = "anomaly" if total == 1 else "anomalies"
    lines = [
        (
            f"The {lookback}-day detector uses {anomalies['method']}, "
            f"threshold {anomalies['threshold']}. It found {total} {noun}."
        ),
        "",
    ]
    if in_week:
        count = len(in_week)
        noun = "anomaly falls" if count == 1 else "anomalies fall"
        lines.append(f"{count} {noun} in this week:")
        lines.append("")
        lines.extend(_anomaly_line(item) for item in in_week)
        lines.append("")
    else:
        lines.append("None of them fall in this week.")
        lines.append("")
    if outside:
        lines.append("Detected outside this week:")
        lines.append("")
        lines.extend(_anomaly_line(item) for item in outside)
        lines.append("")
    return lines


def render_weekly_markdown(report: dict) -> str:
    """Render the weekly report. The text is the copy-button payload."""
    cost = report["cost"]
    budget = report["budget"]
    savings = report["savings"]
    lines = [
        "# Weekly cost report",
        "",
        f"Period: {report['period_start']} to {report['period_end']}",
        f"Generated: {report['generated_at']}",
    ]
    if report.get("snapshot_label"):
        lines.append(f"Snapshot: {report['snapshot_label']}")
    lines.extend(
        [
            "",
            "This report is composed from the cost explorer, the anomaly detector, "
            "the monthly budget, and open savings.",
            "Potential savings are estimates. Realized savings are verified from observed cost.",
            "",
            "## Cost",
            "",
            f"Week cost: {_money(float(cost['total_cost']))}",
            _change_sentence(cost),
            f"Average daily cost: {_money(float(cost['average_daily_cost']))}",
            f"Days with billing records: {cost['days_with_data']} of {cost['day_count']}.",
            _peak_sentence(cost),
            "",
            "### By service",
            "",
        ]
    )
    services = cost["by_service"]
    if services:
        lines.append("| Service | Cost | Share |")
        lines.append("| --- | --- | --- |")
        for item in services:
            lines.append(
                "| "
                + " | ".join(
                    [
                        _cell(item["value"]),
                        _money(float(item["net_cost"])),
                        f"{float(item['percentage']):.1f}%",
                    ]
                )
                + " |"
            )
    else:
        lines.append("No service costs in this week.")
    lines.extend(["", "## Anomalies", ""])
    lines.extend(_anomaly_lines(report["anomalies"]))
    lines.extend(
        [
            "## Budget",
            "",
            budget["note"],
            f"As of {budget['as_of']}.",
            f"Limit: {_money(float(budget['limit']))}",
            f"Spend: {_money(float(budget['spend']))}",
            f"Utilization: {float(budget['utilization_pct']):.2f}%",
            f"Remaining: {_money(float(budget['remaining']))}",
            f"Status: {budget['status']}",
            (
                f"Projected month-end: {_money(float(budget['projected_spend']))} "
                f"({float(budget['projected_utilization_pct']):.2f}%, {budget['projected_status']})"
            ),
            "",
            "## Open savings",
            "",
            (
                f"Open recommendations: {savings['open_count']}. "
                f"Estimated potential savings: {_money(float(savings['open_potential_savings']))}. "
                "These amounts are estimates, not realized savings."
            ),
            f"Verified realized savings on record: {_money(float(savings['realized_savings']))}.",
            "",
        ]
    )
    rows = savings["open_recommendations"]
    if rows:
        lines.append("| Recommendation | Resource | Potential savings | Risk | Confidence | Effort |")
        lines.append("| --- | --- | --- | --- | --- | --- |")
        for row in rows:
            lines.append(
                "| "
                + " | ".join(
                    [
                        _cell(row["title"]),
                        _cell(row["resource_name"]),
                        _money(float(row["potential_savings"])),
                        _cell(row["risk"]),
                        _cell(row["confidence"]),
                        _cell(row["effort"]),
                    ]
                )
                + " |"
            )
    else:
        lines.append("No recommendations are open.")
    lines.append("")
    return "\n".join(lines)


class ReportService:
    def weekly(self, reference_date: Optional[date] = None) -> dict:
        """Build the seven-day report ending on the reference date."""
        end = reference_date or reference_today()
        start = end - timedelta(days=WEEK_DAYS - 1)
        explorer = cost_service.get_explorer(start, end)
        anomaly_payload = anomaly_service.detect_anomalies(end, ANOMALY_LOOKBACK_DAYS)
        budget_status = budget_service.get_budget_status(end)
        in_week, outside, anomaly_error = _split_anomalies(anomaly_payload, start, end)
        open_rows = _open_rows(savings_service.list_recommendations(end_date=end))
        realized = round(float(savings_service.get_savings_summary()["total_realized_savings"]), 2)
        open_total = round(sum(row["potential_savings"] for row in open_rows), 2)
        budget = budget_status["budget"]
        current = budget_status["current"]
        projected = budget_status["projected"]
        report = {
            "kind": "weekly",
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "generated_at": as_of_now().isoformat() + "Z",
            "snapshot_label": snapshot_label(),
            "currency": "USD",
            "cost": {
                "total_cost": explorer["total_cost"],
                "previous_period_start": explorer["previous_period_start"],
                "previous_period_end": explorer["previous_period_end"],
                "previous_period_cost": explorer["previous_period_cost"],
                "change_percent": explorer["change_percent"],
                "average_daily_cost": explorer["average_daily_cost"],
                "day_count": explorer["day_count"],
                "days_with_data": explorer["days_with_data"],
                "by_service": [
                    {
                        "value": item["value"],
                        "net_cost": item["net_cost"],
                        "percentage": item["percentage"],
                    }
                    for item in explorer["by_service"]["breakdown"]
                ],
                "peak_days": _peak_days(explorer["daily_costs"]),
            },
            "anomalies": {
                "lookback_days": ANOMALY_LOOKBACK_DAYS,
                "method": anomaly_payload.get("method", ""),
                "threshold": anomaly_payload.get("threshold", ""),
                "lookback_count": len(in_week) + len(outside),
                "in_week": in_week,
                "outside_week": outside,
                "error": anomaly_error,
            },
            "budget": {
                "as_of": end.isoformat(),
                "note": (
                    "The budget below is month-to-date spend through the week ending date, "
                    "compared with the monthly limit."
                ),
                "limit": budget["limit"],
                "spend": current["spend"],
                "utilization_pct": current["utilization_pct"],
                "remaining": current["remaining"],
                "status": current["status"],
                "projected_spend": projected["spend"],
                "projected_utilization_pct": projected["utilization_pct"],
                "projected_status": projected["status"],
                "currency": budget["currency"],
            },
            "savings": {
                "open_count": len(open_rows),
                "open_potential_savings": open_total,
                "realized_savings": realized,
                "open_recommendations": open_rows,
            },
        }
        report["markdown"] = render_weekly_markdown(report)
        return report


report_service = ReportService()
