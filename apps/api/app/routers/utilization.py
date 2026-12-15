from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.query_bounds import resolve_bounded_window
from app.services.utilization_service import utilization_service

router = APIRouter(prefix="/api/utilization", tags=["utilization"])


@router.get("/cost-vs-utilization/data")
def get_cost_vs_utilization(
    start_date: Optional[date] = Query(None, description="Start date (default: month start)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
):
    """Get cost vs utilization data for all resources."""
    start, end = resolve_bounded_window(start_date, end_date, default_days=30)
    return utilization_service.get_cost_vs_utilization(start, end)


@router.get("")
def get_utilization_summary(
    start_date: Optional[date] = Query(None, description="Start date (default: 30 days ago)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
):
    """Get utilization summary across all resources with pattern analysis."""
    start, end = resolve_bounded_window(start_date, end_date, default_days=30)
    return utilization_service.get_utilization_summary(start, end)


@router.get("/{resource_id}")
def get_resource_utilization(
    resource_id: str,
    start_date: Optional[date] = Query(None, description="Start date (default: 30 days ago)"),
    end_date: Optional[date] = Query(None, description="End date (default: today)"),
):
    """Get detailed utilization for a specific resource."""
    start, end = resolve_bounded_window(start_date, end_date, default_days=30)
    result = utilization_service.get_resource_utilization(resource_id, start, end)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Resource '{resource_id}' not found")
    return result
