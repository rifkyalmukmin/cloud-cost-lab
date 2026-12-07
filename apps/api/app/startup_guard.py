"""Refuse to boot a production process that still uses local demo secrets."""

from urllib.parse import unquote, urlparse

from app.config import Settings

DEMO_API_TOKEN = "dev-demo-token"
DEMO_DB_PASSWORD = "cloudcost"
_PRODUCTION_ENVS = frozenset({"production", "prod"})


class ProductionConfigError(RuntimeError):
    """Raised when production is configured with a local demo secret."""


def assert_production_secrets(settings: Settings) -> None:
    """Stop startup when APP_ENV is production and a demo secret is still set."""
    if settings.app_env.strip().lower() not in _PRODUCTION_ENVS:
        return

    problems: list[str] = []
    if settings.api_token.strip() == DEMO_API_TOKEN:
        problems.append("API_TOKEN is still the local demo token")
    if _database_password(settings.database_url) == DEMO_DB_PASSWORD:
        problems.append("DATABASE_URL still uses the local demo password")
    if not problems:
        return
    raise ProductionConfigError(
        "Refusing to start in production: " + "; ".join(problems) + "."
    )


def _database_password(database_url: str) -> str | None:
    password = urlparse(database_url).password
    if password is None:
        return None
    return unquote(password)
