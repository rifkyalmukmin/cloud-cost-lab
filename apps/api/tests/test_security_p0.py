"""Tests for P0 security controls: startup secret validation and live read auth."""

import pytest
from app.auth import require_principal, validate_runtime_security
from app.config import settings
from app.main import app
from fastapi import HTTPException
from fastapi.testclient import TestClient

STRONG_TOKEN = "prod-secret-token-0123456789"
REAL_PRINCIPAL = "ops-approver@example.com"


class TestRuntimeSecurityValidation:
    def test_demo_development_allows_default_demo_credentials(self, monkeypatch):
        monkeypatch.setattr(settings, "demo_mode", True)
        monkeypatch.setattr(settings, "app_env", "development")
        monkeypatch.setattr(settings, "api_token", "dev-demo-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")

        validate_runtime_security()

    @pytest.mark.parametrize(
        "bad_token",
        ["", "   ", "dev-demo-token", "DEV-DEMO-TOKEN", "change-me", "too-short"],
    )
    def test_live_mode_rejects_missing_demo_or_short_token(self, monkeypatch, bad_token):
        monkeypatch.setattr(settings, "demo_mode", False)
        monkeypatch.setattr(settings, "app_env", "development")
        monkeypatch.setattr(settings, "api_token", bad_token)
        monkeypatch.setattr(settings, "api_principal", REAL_PRINCIPAL)

        with pytest.raises(RuntimeError, match="API_TOKEN"):
            validate_runtime_security()

    @pytest.mark.parametrize("bad_principal", ["", "   ", "demo-approver", "DEMO-APPROVER"])
    def test_live_mode_rejects_missing_or_demo_principal(self, monkeypatch, bad_principal):
        monkeypatch.setattr(settings, "demo_mode", False)
        monkeypatch.setattr(settings, "app_env", "development")
        monkeypatch.setattr(settings, "api_token", STRONG_TOKEN)
        monkeypatch.setattr(settings, "api_principal", bad_principal)

        with pytest.raises(RuntimeError, match="API_PRINCIPAL"):
            validate_runtime_security()

    def test_production_env_rejects_demo_token_even_in_demo_mode(self, monkeypatch):
        monkeypatch.setattr(settings, "demo_mode", True)
        monkeypatch.setattr(settings, "app_env", "production")
        monkeypatch.setattr(settings, "api_token", "dev-demo-token")
        monkeypatch.setattr(settings, "api_principal", REAL_PRINCIPAL)

        with pytest.raises(RuntimeError, match="API_TOKEN"):
            validate_runtime_security()

    def test_live_mode_accepts_strong_token_and_principal(self, monkeypatch):
        monkeypatch.setattr(settings, "demo_mode", False)
        monkeypatch.setattr(settings, "app_env", "production")
        monkeypatch.setattr(settings, "api_token", STRONG_TOKEN)
        monkeypatch.setattr(settings, "api_principal", REAL_PRINCIPAL)

        validate_runtime_security()

    def test_lifespan_refuses_boot_in_live_mode_with_demo_token(self, monkeypatch):
        monkeypatch.setattr(settings, "demo_mode", False)
        monkeypatch.setattr(settings, "app_env", "development")
        monkeypatch.setattr(settings, "api_token", "dev-demo-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")

        with pytest.raises(RuntimeError, match="API_TOKEN"), TestClient(app):
            pass


class TestStrictReadAuthentication:
    @pytest.mark.parametrize(
        "path",
        [
            "/api/cost",
            "/api/cost/explore",
            "/api/resources",
            "/api/utilization",
            "/api/recommendations",
            "/api/budget",
            "/api/policies",
            "/api/forecast",
            "/api/anomalies",
            "/api/monitoring",
            "/api/observability/metrics",
            "/api/savings",
            "/api/savings/audit-log",
            "/api/ai/capabilities",
            "/data-freshness",
        ],
    )
    def test_live_mode_requires_bearer_token_on_reads(self, monkeypatch, path):
        monkeypatch.setattr(settings, "demo_mode", False)
        monkeypatch.setattr(settings, "app_env", "production")
        monkeypatch.setattr(settings, "api_token", STRONG_TOKEN)
        monkeypatch.setattr(settings, "api_principal", REAL_PRINCIPAL)

        client = TestClient(app)
        unauthenticated = client.get(path)
        assert unauthenticated.status_code == 401
        assert unauthenticated.headers.get("www-authenticate") == "Bearer"

        wrong_token = client.get(path, headers={"Authorization": "Bearer wrong-token-value-1234"})
        assert wrong_token.status_code == 401

    def test_production_env_allows_authenticated_reads_and_ai_ask(self, monkeypatch):
        monkeypatch.setattr(settings, "demo_mode", True)
        monkeypatch.setattr(settings, "app_env", "production")
        monkeypatch.setattr(settings, "api_token", STRONG_TOKEN)
        monkeypatch.setattr(settings, "api_principal", REAL_PRINCIPAL)

        client = TestClient(app)
        headers = {"Authorization": f"Bearer {STRONG_TOKEN}"}

        assert client.get("/api/cost").status_code == 401
        assert client.get("/api/cost", headers=headers).status_code == 200
        assert client.get("/api/savings/audit-log", headers=headers).status_code == 200
        assert client.post("/api/ai/ask", json={"question": "Where can I save money?"}).status_code == 401
        assert (
            client.post(
                "/api/ai/ask",
                json={"question": "Where can I save money?"},
                headers=headers,
            ).status_code
            == 200
        )

    def test_health_remains_open_in_live_mode(self, monkeypatch):
        monkeypatch.setattr(settings, "demo_mode", False)
        monkeypatch.setattr(settings, "app_env", "production")
        monkeypatch.setattr(settings, "api_token", STRONG_TOKEN)
        monkeypatch.setattr(settings, "api_principal", REAL_PRINCIPAL)

        client = TestClient(app)
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json()["status"] == "healthy"

    def test_require_principal_fails_closed_on_demo_defaults_in_live_mode(self, monkeypatch):
        monkeypatch.setattr(settings, "demo_mode", False)
        monkeypatch.setattr(settings, "app_env", "development")
        monkeypatch.setattr(settings, "api_token", "dev-demo-token")
        monkeypatch.setattr(settings, "api_principal", "demo-approver")

        with pytest.raises(HTTPException) as exc:
            require_principal(authorization="Bearer dev-demo-token")
        assert exc.value.status_code == 401
