from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.schemas.analytics import HistoricalAnalyticsOverviewOut
from backend.app.services.analytics_service import get_historical_analytics_overview

router = APIRouter(prefix="/analytics", tags=["Historical Academic Analytics"])


@router.get("/overview", response_model=HistoricalAnalyticsOverviewOut)
def get_analytics_overview(
    semester_id: Optional[int] = Query(None),
    subject_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    return get_historical_analytics_overview(db, semester_id=semester_id, subject_id=subject_id)
