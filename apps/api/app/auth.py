"""Authentication and runtime security guards for Cloud Cost Lab API.

Write endpoints (recommendation lifecycle mutations) always require a valid
bearer token and derive the audit actor from API_PRINCIPAL.

Read endpoints are open in local demo mode (DEMO_MODE=true and local dev
APP_ENV) so the demo dashboard works without credential setup, and require
the bearer token whenever DEMO_MODE=false or APP_ENV is non-development.
"""

import secrets

from fastapi import Header, HTTPException

from app.config import settings

LOCAL_DEV_ENVS = frozenset({"development", "dev", "local", "test"})
INSECURE_DEMO_TOKENS = frozenset({"dev-demo-token", "change-me", "changeme"})
INSECURE_DEMO_PRINCIPALS = frozenset({"demo-approver"})
MIN_LIVE_TOKEN_LENGTH = 16

_BEARER_HEADERS = {"WWW-Authenticate": "Bearer"}


def requires_strict_auth() -> bool:
    """Return True when live data or a non-local environment is active."""
    return (not settings.demo_mode) or (
        settings.app_env.strip().lower() not in LOCAL_DEV_ENVS
    )


def validate_runtime_security() -> None:
    """Fail fast at startup if live or non-dev mode uses missing or demo credentials."""
    if not requires_strict_auth():
        return

    token = settings.api_token.strip()
    principal = settings.api_principal.strip()

    if (
        not token
        or token.lower() in INSECURE_DEMO_TOKENS
        or len(token) < MIN_LIVE_TOKEN_LENGTH
    ):
        raise RuntimeError(
            "Refusing to start with insecure API_TOKEN when DEMO_MODE=false or "
            "outside local development. Set API_TOKEN to a unique secret of at "
            f"least {MIN_LIVE_TOKEN_LENGTH} characters (not 'dev-demo-token')."
        )

    if not principal or principal.lower() in INSECURE_DEMO_PRINCIPALS:
        raise RuntimeError(
            "Refusing to start with missing or demo API_PRINCIPAL when "
            "DEMO_MODE=false or outside local development. Set API_PRINCIPAL "
            "to an explicit non-demo identity."
        )


def require_principal(authorization: str | None = Header(default=None)) -> str:
    """Return the configured principal or reject the request."""
    configured = settings.api_token.strip()
    principal = settings.api_principal.strip()
    if not configured or not principal:
        raise HTTPException(
            status_code=401,
            detail="API principal is not configured",
            headers=_BEARER_HEADERS,
        )
    if requires_strict_auth() and (
        configured.lower() in INSECURE_DEMO_TOKENS
        or len(configured) < MIN_LIVE_TOKEN_LENGTH
        or principal.lower() in INSECURE_DEMO_PRINCIPALS
    ):
        raise HTTPException(
            status_code=401,
            detail="API principal uses insecure demo defaults",
            headers=_BEARER_HEADERS,
        )
    if authorization is None or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Missing bearer token",
            headers=_BEARER_HEADERS,
        )

    supplied = authorization.removeprefix("Bearer ").strip()
    if not secrets.compare_digest(supplied, configured):
        raise HTTPException(
            status_code=401,
            detail="Invalid token",
            headers=_BEARER_HEADERS,
        )
    return principal


def require_read_access(authorization: str | None = Header(default=None)) -> str | None:
    """Allow anonymous reads in local demo mode; require bearer auth otherwise."""
    if not requires_strict_auth():
        return None
    return require_principal(authorization=authorization)
