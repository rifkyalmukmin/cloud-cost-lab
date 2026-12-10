"""FinOps health is a project heuristic composed from existing signals."""

from datetime import date

from app.main import app
from app.services.cost_service import cost_service
from app.services.finops_service import (
    _as_date,
    _forecast_basis,
    allocation_score,
    automation_score,
    finops_service,
    forecasting_score,
    governance_score,
    optimization_score,
    overall_score,
    visibility_score,
)
from app.services.forecast_service import forecast_service
from app.services.policy_service import policy_service
from app.services.savings_service import savings_service
from fastapi.testclient import TestClient


class TestDimensionFormulas:
    def test_visibility_tracks_freshness_and_spend(self):
        assert visibility_score("FRESH", 10) == 100
        assert visibility_score("FRESH", 0) == 60
        assert visibility_score("STALE", 10) == 40
        assert visibility_score("STALE", 0) == 20
        assert visibility_score("UNKNOWN", 10) == 0

    def test_allocation_ignores_unassigned_cost(self):
        rows = [
            {"net_cost": 75, "environment": "production", "team": "platform", "application": "api"},
            {"net_cost": 25, "environment": "development", "team": "UNALLOCATED", "application": ""},
        ]
        score, allocated, total = allocation_score(rows)
        assert score == 75
        assert allocated == 75
        assert total == 100
        assert allocation_score([]) == (0, 0.0, 0.0)

    def test_optimization_drops_as_remaining_waste_grows(self):
        assert optimization_score(100, 0) == 100
        assert optimization_score(100, 25) == 75
        assert optimization_score(10, 40) == 0
        assert optimization_score(0, 0) == 100
        assert optimization_score(0, 5) == 0

    def test_governance_gives_a_warning_half_credit(self):
        assert governance_score(1, 1, 0) == 75
        assert governance_score(0, 0, 2) == 0
        assert governance_score(0, 0, 0) == 0

    def test_forecast_needs_a_range_and_history(self):
        assert forecasting_score({"error": "no data"}) == 0
        assert forecasting_score({"historical_days": 30}) == 0
        ranged = {"monthly_summary": {"lower_bound": 1, "upper_bound": 2}}
        assert forecasting_score({**ranged, "historical_days": 6}) == 0
        assert forecasting_score({**ranged, "historical_days": 7}) == 60
        assert forecasting_score({**ranged, "historical_days": 14}) == 80
        assert forecasting_score({**ranged, "historical_days": 30}) == 100
        assert forecasting_score({"historical_days": 30, "monthly_summary": {}}) == 0
        assert "No 30-day forecast" in _forecast_basis({"error": "no data"})

    def test_usage_dates_accept_iso_strings(self):
        assert _as_date("2026-08-01T04:00:00") == date(2026, 8, 1)
        assert _as_date("not-a-date") is None
        assert _as_date(None) is None

    def test_automation_adds_twenty_five_points_per_signal(self):
        assert automation_score(
            has_recommendations=False,
            has_audit=False,
            has_verified=False,
            has_schedule=False,
        ) == 0
        assert automation_score(
            has_recommendations=True,
            has_audit=True,
            has_verified=True,
            has_schedule=False,
        ) == 75
        assert automation_score(
            has_recommendations=True,
            has_audit=True,
            has_verified=True,
            has_schedule=True,
        ) == 100

    def test_overall_is_the_mean(self):
        assert overall_score([100, 80, 60, 40, 20, 0]) == 50
        assert overall_score([]) == 0


class TestFinOpsService:
    def test_demo_score_matches_the_live_inputs(self):
        report = finops_service.score()
        summary = cost_service.get_summary()
        savings = savings_service.get_savings_summary()
        policy = policy_service.evaluate_policies()["summary"]
        forecast = forecast_service.forecast_cost(days_ahead=30)
        by_key = {item["key"]: item for item in report["dimensions"]}

        assert list(by_key) == [
            "visibility",
            "allocation",
            "optimization",
            "governance",
            "forecasting",
            "automation",
        ]
        assert by_key["visibility"]["score"] == visibility_score(
            summary["freshness_status"], summary["current_month_cost"]
        )
        assert by_key["optimization"]["score"] == optimization_score(
            summary["current_month_cost"], savings["total_potential_savings"]
        )
        assert by_key["governance"]["score"] == governance_score(
            policy["passed"], policy["warnings"], policy["violations"]
        )
        assert by_key["forecasting"]["score"] == forecasting_score(forecast)
        assert by_key["automation"]["score"] == 75
        assert by_key["allocation"]["score"] < 100
        assert "UNALLOCATED" in by_key["allocation"]["basis"]
        scores = [item["score"] for item in report["dimensions"]]
        assert report["score"] == overall_score(scores)
        assert report["label"] == "project-specific heuristic"
        assert all(0 <= item["score"] <= 100 for item in report["dimensions"])

    def test_copy_does_not_claim_an_industry_score(self):
        report = finops_service.score()
        text = " ".join(item["basis"] for item in report["dimensions"]) + report["label"]
        assert "industry" not in text.casefold()
        assert "guaranteed" not in text.casefold()


class TestFinOpsAPI:
    def test_get_finops_score(self):
        response = TestClient(app).get("/api/finops-score")
        assert response.status_code == 200
        data = response.json()
        assert data["label"] == "project-specific heuristic"
        assert len(data["dimensions"]) == 6
        assert data["score"] == round(sum(item["score"] for item in data["dimensions"]) / 6)
