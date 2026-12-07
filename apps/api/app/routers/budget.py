from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, field_validator

from app.auth import require_principal
from app.services.budget_service import budget_service

router = APIRouter(prefix="/api/budget", tags=["budget"])


class BudgetUpdateRequest(BaseModel):
    limit: float
    warning_threshold: float
    critical_threshold: float

    @field_validator("limit", "warning_threshold", "critical_threshold")
    @classmethod
    def finite_number(cls, value: float) -> float:
        if isinstance(value, bool) or value != value or value in (float("inf"), float("-inf")):
            raise ValueError("must be a finite number")
        return value


@router.get("")
def get_budget_status(
    reference_date: Optional[date] = Query(None, description="Reference date for budget calculation"),
):
    """Get current budget status with spending, utilization, and alerts."""
    return budget_service.get_budget_status(reference_date)


@router.put("")
def update_budget(
    body: BudgetUpdateRequest,
    principal: str = Depends(require_principal),
):
    """Replace the monthly limit and thresholds. Uses the same bearer token as approvals."""
    del principal
    try:
        return budget_service.update_budget(
            body.limit,
            body.warning_threshold,
            body.critical_threshold,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
