from contextlib import asynccontextmanager

import structlog
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import require_read_access, requires_strict_auth, validate_runtime_security
from app.config import settings
from app.observability.middleware import MetricsMiddleware
from app.providers.gcp_config import assert_live_gcp_config
from app.routers import (
    ai,
    anomalies,
    budget,
    cost,
    finops,
    forecast,
    health,
    monitoring,
    observability,
    policies,
    recommendations,
    reports,
    resources,
    savings,
    utilization,
)
from app.startup_guard import assert_production_secrets

structlog.configure(
    processors=[
        structlog.stdlib.add_log_level,
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.JSONRenderer(),
    ],
    wrapper_class=structlog.stdlib.BoundLogger,
    logger_factory=structlog.PrintLoggerFactory(),
)

logger = structlog.get_logger()


@asynccontextmanager
async def lifespan(app: FastAPI):
    validate_runtime_security()
    assert_production_secrets(settings)
    assert_live_gcp_config(settings)
    logger.info(
        "app_started",
        environment=settings.app_env,
        demo_mode=settings.demo_mode,
    )
    engine = None
    if settings.persist_lifecycle:
        from app.persistence import bind_lifecycle
        from app.services.savings_service import savings_service

        engine = bind_lifecycle(savings_service, settings.database_url)
        logger.info("lifecycle_persisted")
    try:
        yield
    finally:
        if engine is not None:
            engine.dispose()


_strict_mode = requires_strict_auth()

app = FastAPI(
    title="Cloud Cost Lab API",
    description="GCP FinOps & Cloud Cost Optimization Platform",
    version="0.1.0",
    lifespan=lifespan,
    docs_url=None if _strict_mode else "/docs",
    redoc_url=None if _strict_mode else "/redoc",
    openapi_url=None if _strict_mode else "/openapi.json",
)

app.add_middleware(MetricsMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Accept", "Authorization", "Content-Type", "X-Request-ID"],
)

_api_read_guard = [Depends(require_read_access)]

app.include_router(health.router)
app.include_router(cost.router, dependencies=_api_read_guard)
app.include_router(resources.router, dependencies=_api_read_guard)
app.include_router(utilization.router, dependencies=_api_read_guard)
app.include_router(recommendations.router, dependencies=_api_read_guard)
app.include_router(budget.router, dependencies=_api_read_guard)
app.include_router(policies.router, dependencies=_api_read_guard)
app.include_router(forecast.router, dependencies=_api_read_guard)
app.include_router(finops.router, dependencies=_api_read_guard)
app.include_router(anomalies.router, dependencies=_api_read_guard)
app.include_router(monitoring.router, dependencies=_api_read_guard)
app.include_router(observability.router, dependencies=_api_read_guard)
app.include_router(savings.router, dependencies=_api_read_guard)
app.include_router(reports.router, dependencies=_api_read_guard)
app.include_router(ai.router, dependencies=_api_read_guard)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("unhandled_error", path=request.url.path, error=str(exc))
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "path": request.url.path},
    )
