from types import SimpleNamespace

import pytest
from app.startup_guard import ProductionConfigError, assert_production_secrets


def _settings(**overrides: str) -> SimpleNamespace:
    values = {
        "app_env": "production",
        "api_token": "replace-me-before-production",
        "database_url": "postgresql://cloudcost:replace-me@db:5432/cloudcost",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def test_development_keeps_the_demo_secrets() -> None:
    assert_production_secrets(
        _settings(
            app_env="development",
            api_token="dev-demo-token",
            database_url="postgresql://cloudcost:cloudcost@localhost:5432/cloudcost",
        )
    )


def test_production_rejects_the_demo_token() -> None:
    with pytest.raises(ProductionConfigError, match="API_TOKEN"):
        assert_production_secrets(_settings(api_token="dev-demo-token"))


def test_production_rejects_the_demo_database_password() -> None:
    with pytest.raises(ProductionConfigError, match="DATABASE_URL"):
        assert_production_secrets(
            _settings(database_url="postgresql://cloudcost:cloudcost@db:5432/cloudcost")
        )


def test_production_rejects_a_url_encoded_demo_password() -> None:
    with pytest.raises(ProductionConfigError, match="DATABASE_URL"):
        assert_production_secrets(
            _settings(database_url="postgresql://cloudcost:cloud%63ost@db:5432/cloudcost")
        )


def test_production_names_both_problems() -> None:
    with pytest.raises(ProductionConfigError, match="API_TOKEN.*DATABASE_URL"):
        assert_production_secrets(
            _settings(
                api_token="dev-demo-token",
                database_url="postgresql+psycopg2://cloudcost:cloudcost@db:5432/cloudcost",
            )
        )


def test_production_starts_when_both_secrets_were_replaced() -> None:
    assert_production_secrets(_settings(app_env="Production"))
