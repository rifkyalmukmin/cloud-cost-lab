from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.services.cost_service import CostQuery, cost_service

router = APIRouter(prefix="/api/cost", tags=["cost"])


def cost_filters(
    service: Optional[str] = Query(None, max_length=200, description="Service name or id"),
    project: Optional[str] = Query(None, max_length=200, description="Project name or id"),
    environment: Optional[str] = Query(
        None,
        max_length=64,
        description="production, staging, development, or UNALLOCATED",
    ),
) -> CostQuery:
    return CostQuery(service, project, environment)


@router.get("")
def get_cost_summary(
    reference_date: Optional[date] = Query(None, description="Reference date for summary calculation"),
    filters: CostQuery = Depends(cost_filters),
):
    """Month-to-date cost. Dimension filters apply to the cost totals only.

    potential_savings stays the portfolio total, because recommendations are not
    filtered by service, project, or environment.
    """
    return cost_service.get_summary(
        reference_date,
        service=filters.service,
        project=filters.project,
        environment=filters.environment,
    )


@router.get("/trend")
def get_cost_trend(
    start_date: Optional[date] = Query(None, description="Start date (default: 30 days ago)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
    filters: CostQuery = Depends(cost_filters),
):
    """Get daily cost trend for the given period."""
    return cost_service.get_trend(
        start_date,
        end_date,
        service=filters.service,
        project=filters.project,
        environment=filters.environment,
    )


@router.get("/by-service")
def get_cost_by_service(
    start_date: Optional[date] = Query(None, description="Start date (default: month start)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
    filters: CostQuery = Depends(cost_filters),
):
    """Get cost breakdown by GCP service."""
    return cost_service.get_by_service(
        start_date,
        end_date,
        service=filters.service,
        project=filters.project,
        environment=filters.environment,
    )


@router.get("/by-project")
def get_cost_by_project(
    start_date: Optional[date] = Query(None, description="Start date (default: month start)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
    filters: CostQuery = Depends(cost_filters),
):
    """Get cost breakdown by GCP project."""
    return cost_service.get_by_project(
        start_date,
        end_date,
        service=filters.service,
        project=filters.project,
        environment=filters.environment,
    )


@router.get("/by-environment")
def get_cost_by_environment(
    start_date: Optional[date] = Query(None, description="Start date (default: month start)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
    filters: CostQuery = Depends(cost_filters),
):
    """Get cost breakdown by environment (production, staging, development)."""
    return cost_service.get_by_environment(
        start_date,
        end_date,
        service=filters.service,
        project=filters.project,
        environment=filters.environment,
    )


@router.get("/explore")
def get_cost_explorer(
    start_date: Optional[date] = Query(None, description="Range start (default: month start)"),
    end_date: Optional[date] = Query(None, description="Range end (default: reference date)"),
    filters: CostQuery = Depends(cost_filters),
):
    """Selected window compared with the immediately previous window of the same length."""
    try:
        return cost_service.get_explorer(
            start_date,
            end_date,
            service=filters.service,
            project=filters.project,
            environment=filters.environment,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
