"""Weekly report composed from existing cost, anomaly, budget, and savings data."""

from datetime import date

from app.main import app
from app.services.anomaly_service import anomaly_service
from app.services.budget_service import budget_service
from app.services.cost_service import cost_service
from app.services.report_service import render_weekly_markdown, report_service
from app.services.savings_service import savings_service
from fastapi.testclient import TestClient


def _cost(**overrides):
    cost = {
        "total_cost": 10.0,
        "previous_period_start": "2026-08-06",
        "previous_period_end": "2026-08-12",
        "previous_period_cost": 8.0,
        "change_percent": 25.0,
        "average_daily_cost": 1.43,
        "day_count": 7,
        "days_with_data": 7,
        "by_service": [{"value": "Compute Engine", "net_cost": 10.0, "percentage": 100.0}],
        "peak_days": [{"date": "2026-08-19", "net_cost": 2.0}],
    }
    cost.update(overrides)
    return cost


def _report(**overrides):
    report = {
        "period_start": "2026-08-13",
        "period_end": "2026-08-19",
        "generated_at": "2026-08-19T12:00:00Z",
        "snapshot_label": "",
        "cost": _cost(),
        "anomalies": {
            "lookback_days": 30,
            "method": "z-score (rolling average baseline)",
            "threshold": "z-score > 2.0",
            "in_week": [],
            "outside_week": [],
            "error": None,
        },
        "budget": {
            "as_of": "2026-08-19",
            "note": "The budget below is month-to-date spend through the week ending date.",
            "limit": 500.0,
            "spend": 100.0,
            "utilization_pct": 20.0,
            "remaining": 400.0,
            "status": "HEALTHY",
            "projected_spend": 150.0,
            "projected_utilization_pct": 30.0,
            "projected_status": "HEALTHY",
        },
        "savings": {
            "open_count": 0,
            "open_potential_savings": 0.0,
            "realized_savings": 0.0,
            "open_recommendations": [],
        },
    }
    report.update(overrides)
    return report


class TestWeeklyReport:
    def test_default_week_matches_existing_services(self):
        end = date(2026, 8, 26)
        start = date(2026, 8, 20)
        report = report_service.weekly()
        explorer = cost_service.get_explorer(start, end)
        anomalies = anomaly_service.detect_anomalies(end, 30)
        budget = budget_service.get_budget_status(end)
        savings = savings_service.get_savings_summary()

        assert report["period_start"] == "2026-08-20"
        assert report["period_end"] == "2026-08-26"
        assert report["cost"]["total_cost"] == explorer["total_cost"]
        assert report["cost"]["previous_period_cost"] == explorer["previous_period_cost"]
        assert report["cost"]["change_percent"] == explorer["change_percent"]
        service = explorer["by_service"]["breakdown"][0]
        assert report["cost"]["by_service"][0]["value"] == service["value"]
        assert report["cost"]["by_service"][0]["net_cost"] == service["net_cost"]
        assert report["budget"]["spend"] == budget["current"]["spend"]
        assert report["budget"]["status"] == budget["current"]["status"]
        assert report["budget"]["limit"] == budget["budget"]["limit"]
        assert report["savings"]["realized_savings"] == savings["total_realized_savings"]
        assert report["savings"]["open_potential_savings"] == savings["potential"]["total_savings"]
        assert report["savings"]["open_count"] == savings["potential"]["count"]
        assert all(row["title"] for row in report["savings"]["open_recommendations"])
        week_dates = {item["date"] for item in report["anomalies"]["in_week"]}
        outside_dates = {item["date"] for item in report["anomalies"]["outside_week"]}
        assert week_dates.isdisjoint(outside_dates)
        assert all(start.isoformat() <= day <= end.isoformat() for day in week_dates)
        assert report["anomalies"]["lookback_count"] == anomalies["total_anomalies"]
        assert f"${explorer['total_cost']:.2f}" in report["markdown"]
        assert "month-to-date" in report["markdown"]
        assert "estimates, not realized savings" in report["markdown"]
        assert "2026-08-15" in report["markdown"]
        assert "None of them fall in this week." in report["markdown"]
        assert "It found 1 anomaly." in report["markdown"]

    def test_reference_date_includes_the_known_spike(self):
        report = report_service.weekly(date(2026, 8, 20))
        assert report["period_start"] == "2026-08-14"
        assert report["period_end"] == "2026-08-20"
        assert [item["date"] for item in report["anomalies"]["in_week"]] == ["2026-08-15"]
        assert "1 anomaly falls in this week" in report["markdown"]
        assert report["anomalies"]["outside_week"] == []

    def test_empty_history_stays_explicit(self):
        report = report_service.weekly(date(2020, 1, 7))
        assert report["cost"]["total_cost"] == 0
        assert report["cost"]["days_with_data"] == 0
        assert report["cost"]["change_percent"] is None
        assert report["anomalies"]["error"]
        assert "No billing records in this week." in report["markdown"]
        assert "Insufficient data for anomaly detection" in report["markdown"]

    def test_open_rows_are_only_open_recommendations(self):
        report = report_service.weekly()
        titles = {row["title"] for row in report["savings"]["open_recommendations"]}
        published = savings_service.list_recommendations(end_date=date(2026, 8, 26))
        open_titles = {item["title"] for item in published if item["status"] == "OPEN"}
        assert titles == open_titles
        assert "Review storage retention policy" in report["markdown"]


class TestWeeklyMarkdown:
    def test_positive_change_and_empty_sections(self):
        text = render_weekly_markdown(_report())
        assert "Week cost is 25.00% higher than the previous week" in text
        assert "The 30-day detector found no anomalies." in text
        assert "No recommendations are open." in text
        assert "Snapshot:" not in text

    def test_unchanged_week_names_the_previous_window(self):
        text = render_weekly_markdown(_report(cost=_cost(change_percent=0, previous_period_cost=10)))
        assert "Week cost is unchanged from the previous week" in text

    def test_zero_previous_week_omits_a_percentage(self):
        text = render_weekly_markdown(
            _report(cost=_cost(previous_period_cost=0, change_percent=None))
        )
        assert "not shown as a percentage" in text

    def test_flat_week_names_no_single_peak(self):
        text = render_weekly_markdown(
            _report(
                cost=_cost(
                    days_with_data=2,
                    peak_days=[
                        {"date": "2026-08-18", "net_cost": 5.0},
                        {"date": "2026-08-19", "net_cost": 5.0},
                    ],
                )
            )
        )
        assert "Daily net cost is flat at $5.00." in text

    def test_table_cells_escape_pipes(self):
        text = render_weekly_markdown(
            _report(
                cost=_cost(by_service=[{"value": "A|B", "net_cost": 1.0, "percentage": 100.0}]),
                savings={
                    "open_count": 1,
                    "open_potential_savings": 3.5,
                    "realized_savings": 1.25,
                    "open_recommendations": [
                        {
                            "id": "rec-1",
                            "title": "Keep|review",
                            "resource_name": "vm-1",
                            "potential_savings": 3.5,
                            "risk": "LOW",
                            "confidence": "HIGH",
                            "effort": "LOW",
                        }
                    ],
                },
            )
        )
        assert "A\\|B" in text
        assert "Keep\\|review" in text
        assert "$3.50" in text

    def test_anomaly_error_is_quoted(self):
        text = render_weekly_markdown(
            _report(
                anomalies={
                    "lookback_days": 30,
                    "method": "",
                    "threshold": "",
                    "in_week": [],
                    "outside_week": [],
                    "error": "Insufficient data for anomaly detection (need at least 7 days)",
                }
            )
        )
        assert "Insufficient data for anomaly detection" in text

    def test_no_service_rows(self):
        text = render_weekly_markdown(_report(cost=_cost(by_service=[], peak_days=[], days_with_data=0)))
        assert "No service costs in this week." in text
        assert "No billing records in this week." in text


class TestWeeklyAPI:
    def test_get_weekly_report(self):
        response = TestClient(app).get("/api/reports/weekly")
        assert response.status_code == 200
        data = response.json()
        assert data["kind"] == "weekly"
        assert data["period_end"] == "2026-08-26"
        assert data["markdown"].startswith("# Weekly cost report")

    def test_invalid_date_is_rejected(self):
        response = TestClient(app).get("/api/reports/weekly?reference_date=not-a-date")
        assert response.status_code == 422
