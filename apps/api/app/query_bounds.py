"""Bounded date windows for analytics endpoints."""

from datetime import date, timedelta

from fastapi import HTTPException

from app.clock import reference_today

MAX_ANALYTICS_WINDOW_DAYS = 90


def resolve_bounded_window(
    start_date: date | None,
    end_date: date | None,
    *,
    default_days: int = 30,
    reference: date | None = None,
) -> tuple[date, date]:
    """Resolve start/end dates and reject windows wider than MAX_ANALYTICS_WINDOW_DAYS."""
    if default_days < 1 or default_days > MAX_ANALYTICS_WINDOW_DAYS:
        raise ValueError("default_days out of range")

    end = end_date or reference or reference_today()
    start = start_date or (end - timedelta(days=default_days - 1))

    if start > end:
        raise HTTPException(
            status_code=422,
            detail="start_date must be on or before end_date",
        )

    span_days = (end - start).days + 1
    if span_days > MAX_ANALYTICS_WINDOW_DAYS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Date range spans {span_days} days; maximum is "
                f"{MAX_ANALYTICS_WINDOW_DAYS} days"
            ),
        )

    return start, end