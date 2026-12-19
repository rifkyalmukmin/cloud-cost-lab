"""Cost Explorer contract: consistent filters, date coverage, and net spend."""

from datetime import date

import pytest
from app.main import app
from app.services.cost_service import CostService
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    return TestClient(app)


def row(day: str, net: float, **overrides) -> dict:
    return {
        "usage_date": date.fromisoformat(day),
        "service_name": "Compute Engine",
        "service_id": "compute",
        "project_name": "Demo",
        "project_id": "demo-id",
        "environment": "production",
        "currency": "USD",
        "net_cost": net,
        "cost": net + 1,
        **overrides,
    }


def test_all_filters_apply_to_both_windows_and_every_chart(monkeypatch, client):
    service = CostService()
    service.use_stored_aggregates([
        row("2026-12-30", 6),
        row("2026-12-31", 4),
        row("2026-12-31", 100, environment="staging"),
        row("2027-01-01", 3),
        row("2027-01-01", 2),
        row("2027-01-02", 3),
        row("2027-01-02", 100, service_name="Storage", service_id="storage"),
        row("2027-01-02", 100, project_name="Other", project_id="other"),
        row("2027-01-02", 100, environment="staging"),
    ])
    monkeypatch.setattr("app.routers.cost.cost_service", service)
    response = client.get("/api/cost/explore", params={
        "start_date": "2027-01-01",
        "end_date": "2027-01-02",
        "project": "demo-id",
        "service": " Compute Engine ",
        "environment": "production",
    })
    assert response.status_code == 200
    data = response.json()
    assert data["previous_period_start"] == "2026-12-30"
    assert data["previous_period_end"] == "2026-12-31"
    assert data["previous_period_cost"] == 10
    assert data["total_cost"] == 8
    assert data["change_amount"] == -2
    assert data["change_percent"] == -20
    assert data["average_daily_cost"] == 4
    assert data["daily_costs"][0] == {"date": "2027-01-01", "net_cost": 5, "cost": 7}
    assert data["options"] == {
        "services": ["Compute Engine", "Storage"],
        "projects": ["Demo", "Other"],
        "environments": ["production", "staging"],
    }
    for key in ("by_service", "by_project", "by_environment"):
        assert data[key]["total_cost"] == 8
        assert len(data[key]["breakdown"]) == 1
        assert data[key]["breakdown"][0]["percentage"] == 100


def test_missing_environment_and_zero_baseline():
    service = CostService()
    service.use_stored_aggregates([
        row("2026-07-31", 0, environment=""),
        row("2026-08-01", 5, environment=None),
        row("2026-08-01", 99),
    ])
    day = date(2026, 8, 1)
    result = service.get_explorer(day, day, environment="UNALLOCATED")
    assert result["change_amount"] == 5
    assert result["change_percent"] is None
    assert result["by_environment"]["breakdown"][0]["value"] == "UNALLOCATED"


def test_partial_history_does_not_report_a_saving():
    service = CostService()
    service.use_stored_aggregates([
        row("2026-07-30", 8), row("2026-07-31", 10), row("2026-08-01", 5),
    ])
    data = service.get_explorer(date(2026, 8, 1), date(2026, 8, 2))
    assert data["days_with_data"] == 1
    assert data["average_daily_cost"] == 5
    assert data["previous_days_with_data"] == 2
    assert data["change_amount"] is None
    assert data["change_percent"] is None


def test_default_window_and_empty_selection(client):
    data = client.get("/api/cost/explore?service=does-not-exist").json()
    assert data["day_count"] == 30
    assert data["period_end"] == data["reference_date"] == "2026-08-26"
    assert "Compute Engine" in data["options"]["services"]
    assert data["daily_costs"] == []
    assert data["by_project"]["breakdown"] == []
    assert data["change_amount"] is None
    assert data["average_daily_cost"] is None


def test_full_demo_window_has_no_prior_history(client):
    data = client.get("/api/cost/explore?start_date=2026-05-29&end_date=2026-08-26").json()
    assert data["days_with_data"] == data["day_count"] == 90
    assert data["previous_days_with_data"] == 0
    assert data["change_amount"] is None
    assert data["change_percent"] is None


@pytest.mark.parametrize("query", [
    "start_date=2026-05-28&end_date=2026-08-26",
    "start_date=2026-08-02&end_date=2026-08-01",
    "start_date=invalid",
    "end_date=0001-01-01",
    "environment=" + "a" * 65,
])
def test_invalid_query_is_rejected(client, query):
    assert client.get(f"/api/cost/explore?{query}").status_code == 422


def test_mixed_currencies_are_not_combined(monkeypatch, client):
    service = CostService()
    service.use_stored_aggregates([row("2026-07-31", 5), row("2026-08-01", 7, currency="EUR")])
    monkeypatch.setattr("app.routers.cost.cost_service", service)
    response = client.get("/api/cost/explore?start_date=2026-08-01&end_date=2026-08-01")
    assert response.status_code == 422
