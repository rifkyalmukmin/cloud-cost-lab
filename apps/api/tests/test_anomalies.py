"""Tests for anomaly detection."""

from datetime import date, timedelta

import pytest
from app.main import app
from app.services.anomaly_service import AnomalyService
from app.services.cost_service import CostService
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def service():
    return AnomalyService()


class TestAnomalyService:
    def test_anomaly_detection_structure(self, service):
        result = service.detect_anomalies()
        assert "period_start" in result
        assert "period_end" in result
        assert "method" in result
        assert "threshold" in result
        assert "anomalies" in result
        assert "total_anomalies" in result

    def test_anomaly_has_required_fields(self, service):
        result = service.detect_anomalies()
        for anomaly in result["anomalies"]:
            assert "date" in anomaly
            assert "actual" in anomaly
            assert "expected" in anomaly
            assert "difference" in anomaly
            assert "percentage_change" in anomaly
            assert "z_score" in anomaly
            assert "severity" in anomaly
            assert "confidence" in anomaly

    def test_anomaly_has_attribution(self, service):
        result = service.detect_anomalies()
        for anomaly in result["anomalies"]:
            assert "top_service" in anomaly
            assert "top_project" in anomaly
            assert "top_resource" in anomaly

    def test_anomaly_severity(self, service):
        result = service.detect_anomalies()
        for anomaly in result["anomalies"]:
            assert anomaly["severity"] in ["MEDIUM", "HIGH"]

    def test_anomaly_confidence(self, service):
        result = service.detect_anomalies()
        for anomaly in result["anomalies"]:
            assert anomaly["confidence"] in ["HIGH", "MEDIUM", "LOW"]

    def test_anomaly_actual_greater_than_expected(self, service):
        result = service.detect_anomalies()
        for anomaly in result["anomalies"]:
            assert anomaly["actual"] > anomaly["expected"]

    def test_anomaly_difference_positive(self, service):
        result = service.detect_anomalies()
        for anomaly in result["anomalies"]:
            assert anomaly["difference"] > 0

    def test_anomaly_z_score_positive(self, service):
        result = service.detect_anomalies()
        for anomaly in result["anomalies"]:
            assert anomaly["z_score"] > 2.0


@pytest.mark.parametrize("aggregated", [False, True])
def test_attribution_uses_same_billing_rows_as_trend(monkeypatch, service, aggregated):
    spike_day = date(2026, 8, 15)  # Also a spike in the mock data; names must not leak in.
    rows = []
    for day in range(15):
        cost = 25.0 if day == 14 else 10.0 + day % 2
        row = {
            "usage_date": spike_day - timedelta(days=14 - day),
            "cost": cost,
            "net_cost": cost,
            "service_name": "Billing service",
            "project_name": "Billing project",
        }
        if not aggregated:
            row["resource_id"] = "billing-resource"
        rows.append(row)

    cost_service = CostService()
    if aggregated:
        cost_service.use_stored_aggregates(rows)
    else:
        monkeypatch.setattr(cost_service, "_records", rows)
    monkeypatch.setattr("app.services.anomaly_service.cost_service", cost_service)
    result = service.detect_anomalies(spike_day)

    assert result["total_anomalies"] == 1
    assert result["days_with_data"] == 15
    anomaly = result["anomalies"][0]
    assert anomaly["actual"] == 25.0
    assert anomaly["expected"] == 10.5
    assert anomaly["top_service"] == "Billing service"
    assert anomaly["top_project"] == "Billing project"
    assert anomaly["top_resource"] == ("" if aggregated else "billing-resource")


class TestAnomalyAPI:
    def test_get_anomalies(self, client):
        response = client.get("/api/anomalies")
        assert response.status_code == 200
        data = response.json()
        assert "anomalies" in data
        assert "total_anomalies" in data

    def test_anomalies_with_lookback(self, client):
        response = client.get("/api/anomalies?lookback_days=14")
        assert response.status_code == 200
        data = response.json()
        assert data["lookback_days"] == 14
        assert data["days_with_data"] == 14
        assert data["anomalies"] == []
        assert "at least 15 days" in data["error"]

    def test_anomalies_with_date(self, client):
        response = client.get("/api/anomalies?reference_date=2026-08-20")
        assert response.status_code == 200
        data = response.json()
        assert data["period_end"] == "2026-08-20"

    def test_demo_spike_is_visible_with_default_lookback(self, client):
        data = client.get("/api/anomalies").json()
        spike = next(item for item in data["anomalies"] if item["date"] == "2026-08-15")
        assert data["snapshot_label"]
        assert spike["severity"] == "HIGH"
        assert spike["actual"] > spike["expected"]
        assert spike["top_service"] == "Compute Engine"
