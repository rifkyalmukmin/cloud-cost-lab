from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.query_bounds import resolve_bounded_window
from app.services.cost_service import cost_service

router = APIRouter(prefix="/api/cost", tags=["cost"])


@router.get("")
def get_cost_summary(
    reference_date: Optional[date] = Query(None, description="Reference date for summary calculation"),
):
    """Get cost summary: current month, previous month, MoM change, projection."""
    return cost_service.get_summary(reference_date)


@router.get("/explore")
def explore_costs(
    start_date: date | None = Query(None, description="Inclusive start; defaults to 30 days of data"),
    end_date: date | None = Query(None, description="Inclusive end; defaults to the reference date"),
    service: str | None = Query(None, max_length=200, description="Service name or ID"),
    project: str | None = Query(None, max_length=200, description="Project name or ID"),
    environment: str | None = Query(None, max_length=64, description="Environment or UNALLOCATED"),
) -> dict:
    """Compare filtered net spend to the immediately preceding window (1–90 days each)."""
    try:
        start, end = resolve_bounded_window(start_date, end_date)
        return cost_service.get_explorer(
            start, end, service=service, project=project, environment=environment
        )
    except OverflowError as exc:
        raise HTTPException(status_code=422, detail="Date range is out of bounds") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/trend")
def get_cost_trend(
    start_date: Optional[date] = Query(None, description="Start date (default: 30 days ago)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
):
    """Get daily cost trend for the given period."""
    return cost_service.get_trend(start_date, end_date)


@router.get("/by-service")
def get_cost_by_service(
    start_date: Optional[date] = Query(None, description="Start date (default: month start)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
):
    """Get cost breakdown by GCP service."""
    return cost_service.get_by_service(start_date, end_date)


@router.get("/by-project")
def get_cost_by_project(
    start_date: Optional[date] = Query(None, description="Start date (default: month start)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
):
    """Get cost breakdown by GCP project."""
    return cost_service.get_by_project(start_date, end_date)


@router.get("/by-environment")
def get_cost_by_environment(
    start_date: Optional[date] = Query(None, description="Start date (default: month start)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
):
    """Get cost breakdown by environment (production, staging, development)."""
    return cost_service.get_by_environment(start_date, end_date)
