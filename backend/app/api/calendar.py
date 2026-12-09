from typing import List, Optional, Set
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import CalendarEvent
from backend.app.schemas.calendar import (
    CalendarEventCreate,
    CalendarEventOut,
    CalendarEventUpdate,
    UnifiedCalendarFeedOut,
)
from backend.app.services.calendar_service import (
    _to_event_out,
    create_calendar_event,
    delete_calendar_event,
    get_unified_calendar_feed,
    update_calendar_event,
)
from backend.app.services.semester_service import resolve_semester

router = APIRouter(prefix="/calendar", tags=["Unified Academic Calendar"])


@router.get("/feed", response_model=UnifiedCalendarFeedOut)
def get_calendar_feed(
    semester_id: Optional[int] = Query(None),
    all_semesters: bool = Query(False),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    categories: Optional[str] = Query(None, description="Comma-separated category filter"),
    subject_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    cat_set: Optional[Set[str]] = None
    if categories and categories.strip():
        cat_set = {c.strip() for c in categories.split(",") if c.strip()}
    return get_unified_calendar_feed(
        db=db,
        semester_id=semester_id,
        all_semesters=all_semesters,
        date_from_str=date_from,
        date_to_str=date_to,
        categories=cat_set,
        subject_id=subject_id,
    )


@router.get("/events", response_model=List[CalendarEventOut])
def list_calendar_events(
    semester_id: Optional[int] = Query(None),
    event_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []
    q = db.query(CalendarEvent).filter(CalendarEvent.semester_id == sem.id)
    if event_type:
        q = q.filter(CalendarEvent.event_type == event_type)
    rows = q.order_by(CalendarEvent.event_date.asc(), CalendarEvent.id.asc()).all()
    return [_to_event_out(r) for r in rows]


@router.post(
    "/events",
    response_model=CalendarEventOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_protection)],
)
def post_calendar_event(data: CalendarEventCreate, db: Session = Depends(get_db)):
    return create_calendar_event(db, data)


@router.put(
    "/events/{event_id}",
    response_model=CalendarEventOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def put_calendar_event(
    event_id: int,
    data: CalendarEventUpdate,
    db: Session = Depends(get_db),
):
    return update_calendar_event(db, event_id, data)


@router.delete(
    "/events/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf_protection)],
)
def remove_calendar_event(event_id: int, db: Session = Depends(get_db)):
    delete_calendar_event(db, event_id)
    return None
