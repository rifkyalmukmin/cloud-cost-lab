"""Tests for budget monitoring system."""

import pytest
from app.config import settings
from app.main import app
from app.routers.budget import BudgetUpdateRequest
from app.services.budget_service import BudgetService, budget_service
from fastapi.testclient import TestClient
from pydantic import ValidationError


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def service():
    return BudgetService()


@pytest.fixture(autouse=True)
def restore_shared_budget():
    original = dict(budget_service.budget)
    yield
    budget_service.budget = original


class TestBudgetService:
    def test_status_healthy_below_warning(self, service):
        status = service._calculate_status(69.0)
        assert status == "HEALTHY"

    def test_status_warning_at_70(self, service):
        status = service._calculate_status(70.0)
        assert status == "WARNING"

    def test_status_warning_at_89(self, service):
        status = service._calculate_status(89.0)
        assert status == "WARNING"

    def test_status_critical_at_90(self, service):
        status = service._calculate_status(90.0)
        assert status == "CRITICAL"

    def test_status_critical_at_99(self, service):
        status = service._calculate_status(99.0)
        assert status == "CRITICAL"

    def test_status_exceeded_at_100(self, service):
        status = service._calculate_status(100.0)
        assert status == "EXCEEDED"

    def test_status_exceeded_at_101(self, service):
        status = service._calculate_status(101.0)
        assert status == "EXCEEDED"

    def test_budget_status_structure(self, service):
        result = service.get_budget_status()
        assert "budget" in result
        assert "current" in result
        assert "projected" in result
        assert "alerts" in result

    def test_budget_has_required_fields(self, service):
        result = service.get_budget_status()
        budget = result["budget"]
        assert "id" in budget
        assert "name" in budget
        assert "scope" in budget
        assert "period" in budget
        assert "limit" in budget
        assert "warning_threshold" in budget
        assert "critical_threshold" in budget

    def test_current_spend_has_fields(self, service):
        result = service.get_budget_status()
        current = result["current"]
        assert "spend" in current
        assert "utilization_pct" in current
        assert "remaining" in current
        assert "status" in current

    def test_projected_spend_has_fields(self, service):
        result = service.get_budget_status()
        projected = result["projected"]
        assert "spend" in projected
        assert "utilization_pct" in projected
        assert "status" in projected

    def test_alerts_is_list(self, service):
        result = service.get_budget_status()
        assert isinstance(result["alerts"], list)

    def test_alert_has_severity(self, service):
        result = service.get_budget_status()
        for alert in result["alerts"]:
            assert "severity" in alert
            assert "message" in alert
            assert "recommendation" in alert

    def test_update_changes_limit_and_thresholds(self, service):
        updated = service.update_budget(800, 60, 85)
        assert updated["budget"]["limit"] == 800
        assert updated["budget"]["warning_threshold"] == 60
        assert updated["budget"]["critical_threshold"] == 85

    def test_update_rounds_to_cents(self, service):
        updated = service.update_budget(800.126, 60.004, 85.006)
        assert updated["budget"]["limit"] == 800.13
        assert updated["budget"]["warning_threshold"] == 60.0
        assert updated["budget"]["critical_threshold"] == 85.01

    def test_lower_limit_can_mark_the_budget_exceeded(self, service):
        spend = service.get_budget_status()["current"]["spend"]
        assert spend > 0
        updated = service.update_budget(round(spend / 2, 2), 70, 90)
        assert updated["current"]["status"] == "EXCEEDED"
        assert updated["current"]["remaining"] == 0

    def test_higher_limit_can_mark_the_budget_healthy(self, service):
        spend = service.get_budget_status()["current"]["spend"]
        updated = service.update_budget(round(spend * 2, 2), 70, 90)
        assert updated["current"]["status"] == "HEALTHY"
        assert updated["current"]["utilization_pct"] < 70

    def test_critical_band_adds_a_critical_alert(self, service):
        spend = service.get_budget_status()["current"]["spend"]
        limit = round(spend / 0.95, 2)
        updated = service.update_budget(limit, 70, 90)
        assert updated["current"]["status"] == "CRITICAL"
        assert any("critical threshold" in alert["message"] for alert in updated["alerts"])

    def test_custom_warning_threshold_changes_status(self, service):
        spend = service.get_budget_status()["current"]["spend"]
        limit = round(spend / 0.75, 2)
        warned = service.update_budget(limit, 70, 90)
        assert warned["current"]["status"] == "WARNING"
        healthy = service.update_budget(limit, 85, 95)
        assert healthy["current"]["status"] == "HEALTHY"

    def test_invalid_update_leaves_the_previous_budget(self, service):
        with pytest.raises(ValueError, match="below critical_threshold"):
            service.update_budget(500, 90, 70)
        assert service.budget["limit"] == 500
        assert service.budget["warning_threshold"] == 70

    @pytest.mark.parametrize(
        ("limit", "warning", "critical"),
        [
            (0, 70, 90),
            (-1, 70, 90),
            (1_000_000.01, 70, 90),
            (500, 0, 90),
            (500, 100, 90),
            (500, 70, 100),
            (500, 90, 90),
            (float("nan"), 70, 90),
            (500, float("inf"), 90),
        ],
    )
    def test_update_rejects_out_of_range_values(self, service, limit, warning, critical):
        with pytest.raises(ValueError):
            service.update_budget(limit, warning, critical)
        assert service.budget["limit"] == 500


class TestBudgetAPI:
    def test_get_budget_status(self, client):
        response = client.get("/api/budget")
        assert response.status_code == 200
        data = response.json()
        assert "budget" in data
        assert "current" in data
        assert "projected" in data

    def test_budget_with_date(self, client):
        response = client.get("/api/budget?reference_date=2026-08-20")
        assert response.status_code == 200

    def test_put_requires_bearer_token(self, client):
        response = client.put(
            "/api/budget",
            json={"limit": 800, "warning_threshold": 60, "critical_threshold": 85},
        )
        assert response.status_code == 401
        assert budget_service.budget["limit"] == 500

    def test_put_rejects_wrong_token(self, client, monkeypatch):
        monkeypatch.setattr(settings, "api_token", "secret-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")
        response = client.put(
            "/api/budget",
            headers={"Authorization": "Bearer wrong"},
            json={"limit": 800, "warning_threshold": 60, "critical_threshold": 85},
        )
        assert response.status_code == 401
        assert budget_service.budget["limit"] == 500

    def test_put_updates_the_budget_read_by_get(self, client, monkeypatch):
        monkeypatch.setattr(settings, "api_token", "secret-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")
        response = client.put(
            "/api/budget",
            headers={"Authorization": "Bearer secret-token"},
            json={"limit": 800.126, "warning_threshold": 60, "critical_threshold": 85},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["budget"]["limit"] == 800.13
        assert body["budget"]["warning_threshold"] == 60
        assert body["budget"]["critical_threshold"] == 85
        assert "current" in body
        follow_up = client.get("/api/budget")
        assert follow_up.json()["budget"]["limit"] == 800.13

    def test_put_rejects_inverted_thresholds(self, client, monkeypatch):
        monkeypatch.setattr(settings, "api_token", "secret-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")
        response = client.put(
            "/api/budget",
            headers={"Authorization": "Bearer secret-token"},
            json={"limit": 800, "warning_threshold": 90, "critical_threshold": 70},
        )
        assert response.status_code == 400
        assert budget_service.budget["warning_threshold"] == 70

    def test_request_rejects_infinity(self):
        with pytest.raises(ValidationError):
            BudgetUpdateRequest(limit=float("inf"), warning_threshold=70, critical_threshold=90)

    def test_put_rejects_non_finite_limit(self, client, monkeypatch):
        monkeypatch.setattr(settings, "api_token", "secret-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")
        response = client.put(
            "/api/budget",
            headers={"Authorization": "Bearer secret-token"},
            json={"limit": "not-a-number", "warning_threshold": 70, "critical_threshold": 90},
        )
        assert response.status_code == 422
        assert budget_service.budget["limit"] == 500
