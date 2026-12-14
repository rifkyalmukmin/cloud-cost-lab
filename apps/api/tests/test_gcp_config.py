"""Live GCP mode names empty settings at startup and does not query BigQuery."""

from types import SimpleNamespace

import pytest
from app.config import settings
from app.main import app
from app.providers.gcp_config import (
    GCPConfigError,
    assert_live_gcp_config,
    billing_identifiers,
    missing_gcp_clients,
)
from fastapi.testclient import TestClient


def _live(**overrides: str | None) -> SimpleNamespace:
    values = {
        "demo_mode": False,
        "gcp_billing_project": "billing-project",
        "gcp_billing_dataset": "billing_export",
        "gcp_billing_table": "gcp_billing_export_v1",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def test_demo_mode_starts_with_empty_billing_variables() -> None:
    assert_live_gcp_config(settings)


def test_startup_names_only_the_empty_variables(monkeypatch: pytest.MonkeyPatch) -> None:
    # Live mode runs validate_runtime_security() before the GCP check, so give it
    # valid non-demo credentials to isolate the billing-variable assertion.
    monkeypatch.setattr(settings, "demo_mode", False)
    monkeypatch.setattr(settings, "api_token", "live-test-token-0123456789")
    monkeypatch.setattr(settings, "api_principal", "ops-approver@example.com")
    monkeypatch.setattr(settings, "gcp_billing_project", "billing-project")
    monkeypatch.setattr(settings, "gcp_billing_dataset", " ")
    monkeypatch.setattr(settings, "gcp_billing_table", None)
    with pytest.raises(GCPConfigError, match="Empty variables: GCP_BILLING_DATASET, GCP_BILLING_TABLE") as raised:
        with TestClient(app):
            pass
    message = str(raised.value)
    assert "GCP_BILLING_PROJECT" not in message
    assert "Set DEMO_MODE=true" in message


def test_live_mode_names_missing_client_libraries() -> None:
    missing = missing_gcp_clients()
    if not missing:
        assert_live_gcp_config(_live())
        return
    with pytest.raises(GCPConfigError, match="requirements-gcp.txt") as raised:
        assert_live_gcp_config(_live())
    message = str(raised.value)
    assert "Empty variables" not in message
    for name in missing:
        assert name in message


def test_live_mode_accepts_a_complete_config(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.providers.gcp_config.missing_gcp_clients", lambda: [])
    assert_live_gcp_config(_live())


def test_one_missing_client_is_named(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "app.providers.gcp_config.missing_gcp_clients",
        lambda: ["google-cloud-bigquery"],
    )
    with pytest.raises(GCPConfigError, match="google-cloud-bigquery is not installed"):
        assert_live_gcp_config(_live())


def test_unimportable_module_counts_as_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    def explode(module: str) -> None:
        raise ImportError(module)

    monkeypatch.setattr("app.providers.gcp_config.find_spec", explode)
    assert "google-cloud-bigquery" in missing_gcp_clients()


def test_billing_identifiers_strip_and_name_blanks() -> None:
    assert billing_identifiers(_live(gcp_billing_project=" proj ")) == (
        "proj",
        "billing_export",
        "gcp_billing_export_v1",
    )
    with pytest.raises(GCPConfigError, match="Empty variables: GCP_BILLING_TABLE"):
        billing_identifiers(_live(gcp_billing_table=""))
