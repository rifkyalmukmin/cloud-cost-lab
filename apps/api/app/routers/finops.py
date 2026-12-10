from fastapi import APIRouter

from app.services.finops_service import finops_service

router = APIRouter(prefix="/api/finops-score", tags=["finops"])


@router.get("")
def get_finops_score():
    """Six-dimension project heuristic. This is not an industry FinOps score."""
    return finops_service.score()
