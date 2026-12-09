"""Fail live mode at startup when billing settings or GCP clients are missing.

The check does not create a BigQuery client and does not run a query.
"""

from importlib.util import find_spec

from app.config import Settings

_BILLING_VARIABLES = (
    ("GCP_BILLING_PROJECT", "gcp_billing_project"),
    ("GCP_BILLING_DATASET", "gcp_billing_dataset"),
    ("GCP_BILLING_TABLE", "gcp_billing_table"),
)

_CLIENT_MODULES = (
    ("google-cloud-bigquery", "google.cloud.bigquery"),
    ("google-cloud-monitoring", "google.cloud.monitoring_v3"),
)


class GCPConfigError(RuntimeError):
    """Raised when DEMO_MODE=false is missing billing settings or client libraries."""


def empty_billing_variables(settings: Settings) -> list[str]:
    """Return the billing environment names that are unset or blank."""
    empty: list[str] = []
    for env_name, attr in _BILLING_VARIABLES:
        value = getattr(settings, attr, None)
        if value is None or not str(value).strip():
            empty.append(env_name)
    return empty


def missing_gcp_clients() -> list[str]:
    """Return requirement names whose import is unavailable."""
    missing: list[str] = []
    for distribution, module in _CLIENT_MODULES:
        if not _module_installed(module):
            missing.append(distribution)
    return missing


def assert_live_gcp_config(settings: Settings) -> None:
    """Stop startup in live mode. Demo mode returns without checking clients."""
    if settings.demo_mode:
        return
    parts: list[str] = []
    empty = empty_billing_variables(settings)
    if empty:
        parts.append("Empty variables: " + ", ".join(empty) + ".")
    missing = missing_gcp_clients()
    if missing:
        parts.append(_package_sentence(missing))
    if not parts:
        return
    raise GCPConfigError(
        "Refusing to start with DEMO_MODE=false. "
        + " ".join(parts)
        + " Set DEMO_MODE=true to use mock data."
    )


def billing_identifiers(settings: Settings) -> tuple[str, str, str]:
    """Return stripped project, dataset, and table, or name the empty ones."""
    empty = empty_billing_variables(settings)
    if empty:
        raise GCPConfigError(
            "Refusing to read GCP billing. Empty variables: "
            + ", ".join(empty)
            + ". Set DEMO_MODE=true to use mock data."
        )
    values = [str(getattr(settings, attr)).strip() for _, attr in _BILLING_VARIABLES]
    return values[0], values[1], values[2]


def _module_installed(module: str) -> bool:
    try:
        return find_spec(module) is not None
    except (ImportError, ValueError):
        return False


def _package_sentence(missing: list[str]) -> str:
    if len(missing) == 1:
        names = missing[0]
        verb = "is"
    else:
        names = " and ".join(missing)
        verb = "are"
    return (
        f"{names} {verb} not installed. "
        "Install with: pip install -r requirements-gcp.txt."
    )
