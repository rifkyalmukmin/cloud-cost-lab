"""Analytics date window bounds."""

from datetime import date

import pytest
from app.query_bounds import MAX_ANALYTICS_WINDOW_DAYS, resolve_bounded_window
from fastapi import HTTPException


def test_default_window_is_thirty_days():
    start, end = resolve_bounded_window(None, None, reference=date(2026, 8, 26))
    assert end == date(2026, 8, 26)
    assert start == date(2026, 7, 28)


def test_rejects_inverted_range():
    with pytest.raises(HTTPException) as exc:
        resolve_bounded_window(date(2026, 8, 10), date(2026, 8, 1))
    assert exc.value.status_code == 422


def test_rejects_window_wider_than_max():
    with pytest.raises(HTTPException) as exc:
        resolve_bounded_window(date(2026, 1, 1), date(2026, 8, 26))
    assert exc.value.status_code == 422
    assert str(MAX_ANALYTICS_WINDOW_DAYS) in exc.value.detail