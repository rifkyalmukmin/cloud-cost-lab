from datetime import date
from typing import Optional

from fastapi import APIRouter, Query

from app.services.report_service import report_service

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.get("/weekly")
def get_weekly_report(
    reference_date: Optional[date] = Query(
        None,
        description="Week ending date. Defaults to the demo or current date.",
    ),
):
    """Seven-day report from cost, anomalies, the monthly budget, and open savings."""
    return report_service.weekly(reference_date)
