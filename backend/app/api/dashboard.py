from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import Optional
from backend.app.core.database import get_db
from backend.app.schemas.analytics import AcademicRiskOverviewOut
from backend.app.schemas.schemas import DashboardOverview
from backend.app.services.analytics_service import get_semester_risk_overview
from backend.app.services.dashboard_service import get_dashboard_data

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("", response_model=DashboardOverview)
def get_dashboard(
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    return get_dashboard_data(db, semester_id=semester_id)


@router.get("/risks", response_model=AcademicRiskOverviewOut)
def get_dashboard_risks(
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    return get_semester_risk_overview(db, semester_id=semester_id)
