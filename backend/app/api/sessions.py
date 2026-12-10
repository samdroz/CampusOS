from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import ClassSession, PeriodTiming, Subject
from backend.app.schemas.schemas import (
    ClassSessionCreate,
    ClassSessionUpdate,
    ClassSessionOut,
    PeriodTimingItem,
    PeriodTimingsUpdate,
)
from backend.app.services.semester_service import ensure_subject_writable, resolve_semester
from backend.app.services.timetable_service import check_session_overlap

router = APIRouter(prefix="/sessions", tags=["Timetable Sessions"])


def session_to_out(s: ClassSession) -> ClassSessionOut:
    return ClassSessionOut(
        id=s.id,
        subject_id=s.subject_id,
        semester_id=s.subject.semester_id if s.subject else None,
        day_of_week=s.day_of_week,
        start_time=s.start_time,
        end_time=s.end_time,
        room=s.room,
        instructor=s.instructor or (s.subject.instructor if s.subject else None),
        session_type=s.session_type,
        subject_name=s.subject.name if s.subject else None,
        subject_code=s.subject.code if s.subject else None,
        subject_color=s.subject.color if s.subject else "#6366F1",
    )


@router.get("", response_model=List[ClassSessionOut])
def get_sessions(
    semester_id: Optional[int] = Query(None),
    day_of_week: Optional[int] = Query(None, ge=0, le=6),
    subject_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []

    query = db.query(ClassSession).join(Subject).filter(Subject.semester_id == sem.id)
    if day_of_week is not None:
        query = query.filter(ClassSession.day_of_week == day_of_week)
    if subject_id is not None:
        query = query.filter(ClassSession.subject_id == subject_id)

    sessions = query.order_by(ClassSession.day_of_week.asc(), ClassSession.start_time.asc()).all()
    return [session_to_out(s) for s in sessions]


@router.post("", response_model=ClassSessionOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf_protection)])
def create_session(data: ClassSessionCreate, db: Session = Depends(get_db)):
    subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    ensure_subject_writable(db, subject)

    # Overlap detection strictly within the subject's semester
    overlap = check_session_overlap(
        db,
        day_of_week=data.day_of_week,
        start_time=data.start_time,
        end_time=data.end_time,
        semester_id=subject.semester_id,
    )
    if overlap:
        overlap_subj_name = overlap.subject.name if overlap.subject else "another class"
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Time conflict! Overlaps with {overlap_subj_name} ({overlap.start_time} - {overlap.end_time}) on this day.",
        )

    session = ClassSession(
        subject_id=data.subject_id,
        day_of_week=data.day_of_week,
        start_time=data.start_time,
        end_time=data.end_time,
        room=data.room,
        instructor=data.instructor or subject.instructor,
        session_type=data.session_type,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session_to_out(session)


DEFAULT_PERIOD_TIMINGS = [
    {"label": "Period 1", "start_time": "09:00", "end_time": "09:50", "kind": "class", "sort_order": 0},
    {"label": "Period 2", "start_time": "09:50", "end_time": "10:40", "kind": "class", "sort_order": 1},
    {"label": "Tea Break", "start_time": "10:40", "end_time": "11:00", "kind": "break", "sort_order": 2},
    {"label": "Period 3", "start_time": "11:00", "end_time": "11:50", "kind": "class", "sort_order": 3},
    {"label": "Period 4", "start_time": "11:50", "end_time": "12:40", "kind": "class", "sort_order": 4},
    {"label": "Lunch Break", "start_time": "12:40", "end_time": "13:30", "kind": "break", "sort_order": 5},
    {"label": "Period 5", "start_time": "13:30", "end_time": "14:20", "kind": "class", "sort_order": 6},
    {"label": "Period 6", "start_time": "14:20", "end_time": "15:10", "kind": "class", "sort_order": 7},
]


@router.get("/timings", response_model=List[PeriodTimingItem])
def get_period_timings(db: Session = Depends(get_db)):
    rows = db.query(PeriodTiming).order_by(PeriodTiming.sort_order.asc(), PeriodTiming.start_time.asc()).all()
    if not rows:
        return [PeriodTimingItem(**item) for item in DEFAULT_PERIOD_TIMINGS]
    return rows


@router.put("/timings", response_model=List[PeriodTimingItem], dependencies=[Depends(verify_csrf_protection)])
def save_period_timings(data: PeriodTimingsUpdate, db: Session = Depends(get_db)):
    for item in data.timings:
        if item.start_time >= item.end_time:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Period '{item.label}' end time must be after start time.",
            )
    db.query(PeriodTiming).delete()
    created = []
    for idx, item in enumerate(data.timings):
        row = PeriodTiming(
            label=item.label.strip(),
            start_time=item.start_time,
            end_time=item.end_time,
            kind=item.kind,
            sort_order=idx,
        )
        db.add(row)
        created.append(row)
    db.commit()
    for row in created:
        db.refresh(row)
    return created


@router.get("/{session_id}", response_model=ClassSessionOut)
def get_session(
    session_id: int,
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session or (semester_id is not None and session.subject and session.subject.semester_id != semester_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class session not found")
    return session_to_out(session)


@router.put("/{session_id}", response_model=ClassSessionOut, dependencies=[Depends(verify_csrf_protection)])
def update_session(session_id: int, data: ClassSessionUpdate, db: Session = Depends(get_db)):
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session or not session.subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class session not found")

    ensure_subject_writable(db, session.subject)

    if data.subject_id is not None and data.subject_id != session.subject_id:
        new_subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
        if not new_subject:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
        if new_subject.semester_id != session.subject.semester_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot reassign a class session to a subject in another semester.",
            )
        session.subject_id = data.subject_id

    new_day = data.day_of_week if data.day_of_week is not None else session.day_of_week
    new_start = data.start_time if data.start_time is not None else session.start_time
    new_end = data.end_time if data.end_time is not None else session.end_time

    if new_start >= new_end:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End time must be strictly after start time",
        )

    # Check overlap excluding this session within the semester
    overlap = check_session_overlap(
        db,
        day_of_week=new_day,
        start_time=new_start,
        end_time=new_end,
        semester_id=session.subject.semester_id,
        exclude_session_id=session_id,
    )
    if overlap:
        overlap_subj_name = overlap.subject.name if overlap.subject else "another class"
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Time conflict! Overlaps with {overlap_subj_name} ({overlap.start_time} - {overlap.end_time}) on this day.",
        )

    session.day_of_week = new_day
    session.start_time = new_start
    session.end_time = new_end
    if data.room is not None:
        session.room = data.room
    if data.instructor is not None:
        session.instructor = data.instructor
    if data.session_type is not None:
        session.session_type = data.session_type

    db.commit()
    db.refresh(session)
    return session_to_out(session)


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(verify_csrf_protection)])
def delete_session(session_id: int, db: Session = Depends(get_db)):
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session or not session.subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class session not found")
    ensure_subject_writable(db, session.subject)
    db.delete(session)
    db.commit()
    return None
