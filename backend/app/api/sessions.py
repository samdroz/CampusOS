from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import ClassSession, PeriodTiming, SemesterScheduleDay, Subject
from backend.app.schemas.schemas import (
    ClassSessionCreate,
    ClassSessionUpdate,
    ClassSessionOut,
    PeriodTimingItem,
    PeriodTimingsUpdate,
    ScheduleAffectedSessionOut,
    ScheduleCopySemesterRequest,
    ScheduleImpactCheckOut,
    ScheduleImpactCheckRequest,
    SemesterScheduleOut,
    SemesterScheduleUpdate,
)
from backend.app.services.semester_service import ensure_semester_writable, ensure_subject_writable, resolve_semester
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


def _validate_timings_list(timings: List[PeriodTimingItem]) -> None:
    cleaned: List[tuple[str, str, str]] = []
    for item in timings:
        lbl = item.label.strip()
        if not lbl:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Period name cannot be empty.",
            )
        if item.start_time >= item.end_time:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Period '{lbl}' end time must be after start time.",
            )
        cleaned.append((item.start_time, item.end_time, lbl))

    ordered = sorted(cleaned, key=lambda x: (x[0], x[1]))
    for idx in range(1, len(ordered)):
        prev_start, prev_end, prev_lbl = ordered[idx - 1]
        curr_start, curr_end, curr_lbl = ordered[idx]
        if curr_start < prev_end:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Periods overlap: '{prev_lbl}' ({prev_start}-{prev_end}) overlaps with '{curr_lbl}' ({curr_start}-{curr_end}).",
            )


def _query_timings(
    db: Session, semester_id: Optional[int], day_of_week: Optional[int]
) -> List[PeriodTiming]:
    q = db.query(PeriodTiming)
    if semester_id is None:
        q = q.filter(PeriodTiming.semester_id.is_(None))
    else:
        q = q.filter(PeriodTiming.semester_id == semester_id)
    if day_of_week is None:
        q = q.filter(PeriodTiming.day_of_week.is_(None))
    else:
        q = q.filter(PeriodTiming.day_of_week == day_of_week)
    return q.order_by(PeriodTiming.sort_order.asc(), PeriodTiming.start_time.asc()).all()


def _resolve_default_timings(db: Session, semester_id: Optional[int]) -> List[PeriodTimingItem]:
    if semester_id is not None:
        sem_rows = _query_timings(db, semester_id, None)
        if sem_rows:
            return [PeriodTimingItem.model_validate(r) for r in sem_rows]
    global_rows = _query_timings(db, None, None)
    if global_rows:
        return [PeriodTimingItem.model_validate(r) for r in global_rows]
    return [PeriodTimingItem(**item) for item in DEFAULT_PERIOD_TIMINGS]


def _upsert_timings(
    db: Session,
    semester_id: Optional[int],
    day_of_week: Optional[int],
    timings: List[PeriodTimingItem],
) -> List[PeriodTiming]:
    existing_rows = _query_timings(db, semester_id, day_of_week)
    existing_by_id = {r.id: r for r in existing_rows}
    kept_ids = set()
    result_rows: List[PeriodTiming] = []

    for idx, item in enumerate(timings):
        if item.id is not None and item.id in existing_by_id and item.id not in kept_ids:
            row = existing_by_id[item.id]
            row.label = item.label.strip()
            row.start_time = item.start_time
            row.end_time = item.end_time
            row.kind = item.kind
            row.sort_order = idx
            kept_ids.add(row.id)
            result_rows.append(row)
        else:
            row = PeriodTiming(
                semester_id=semester_id,
                day_of_week=day_of_week,
                label=item.label.strip(),
                start_time=item.start_time,
                end_time=item.end_time,
                kind=item.kind,
                sort_order=idx,
            )
            db.add(row)
            result_rows.append(row)

    for row in existing_rows:
        if row.id not in kept_ids:
            db.delete(row)

    db.flush()
    return result_rows


def _build_semester_schedule(db: Session, semester_id: Optional[int]) -> SemesterScheduleOut:
    default_timings = _resolve_default_timings(db, semester_id)
    day_overrides: dict[int, List[PeriodTimingItem]] = {}
    non_teaching_days: List[int] = []

    if semester_id is not None:
        override_rows = (
            db.query(PeriodTiming)
            .filter(PeriodTiming.semester_id == semester_id, PeriodTiming.day_of_week.isnot(None))
            .order_by(PeriodTiming.day_of_week.asc(), PeriodTiming.sort_order.asc(), PeriodTiming.start_time.asc())
            .all()
        )
        for row in override_rows:
            day_overrides.setdefault(int(row.day_of_week), []).append(PeriodTimingItem.model_validate(row))

        day_cfg_rows = (
            db.query(SemesterScheduleDay)
            .filter(SemesterScheduleDay.semester_id == semester_id, SemesterScheduleDay.is_non_teaching.is_(True))
            .all()
        )
        non_teaching_days = sorted({int(r.day_of_week) for r in day_cfg_rows})

    effective_by_day: dict[int, List[PeriodTimingItem]] = {}
    for dow in range(7):
        if dow in non_teaching_days:
            effective_by_day[dow] = []
        elif dow in day_overrides:
            effective_by_day[dow] = day_overrides[dow]
        else:
            effective_by_day[dow] = default_timings

    return SemesterScheduleOut(
        semester_id=semester_id,
        default_timings=default_timings,
        day_overrides=day_overrides,
        non_teaching_days=non_teaching_days,
        effective_by_day=effective_by_day,
    )


def _compute_schedule_impact(
    db: Session,
    semester_id: int,
    day_of_week: Optional[int],
    timings: List[PeriodTimingItem],
    clear_override: bool,
    is_non_teaching: Optional[bool],
) -> List[ScheduleAffectedSessionOut]:
    sched = _build_semester_schedule(db, semester_id)
    affected: List[ScheduleAffectedSessionOut] = []

    if day_of_week is not None:
        target_days = [day_of_week]
        resulting_timings_by_day = {
            day_of_week: (
                []
                if is_non_teaching
                else (sched.default_timings if clear_override else timings)
            )
        }
    else:
        target_days = [
            d for d in range(7) if d not in sched.day_overrides and d not in sched.non_teaching_days
        ]
        resulting_timings_by_day = {d: timings for d in target_days}

    if not target_days:
        return []

    sessions = (
        db.query(ClassSession)
        .join(Subject)
        .filter(Subject.semester_id == semester_id, ClassSession.day_of_week.in_(target_days))
        .order_by(ClassSession.day_of_week.asc(), ClassSession.start_time.asc())
        .all()
    )

    for sess in sessions:
        day_periods = resulting_timings_by_day.get(sess.day_of_week, [])
        if day_of_week is not None and is_non_teaching:
            affected.append(
                ScheduleAffectedSessionOut(
                    id=sess.id,
                    subject_id=sess.subject_id,
                    subject_name=sess.subject.name if sess.subject else None,
                    subject_code=sess.subject.code if sess.subject else None,
                    day_of_week=sess.day_of_week,
                    start_time=sess.start_time,
                    end_time=sess.end_time,
                    room=sess.room,
                    session_type=sess.session_type,
                    reason="Day marked as non-teaching",
                )
            )
            continue

        class_periods = [p for p in day_periods if p.kind == "class"]
        fits_class_period = any(
            p.start_time <= sess.start_time and p.end_time >= sess.end_time
            for p in class_periods
        )
        if not fits_class_period:
            hits_break = any(
                p.kind == "break" and p.start_time < sess.end_time and p.end_time > sess.start_time
                for p in day_periods
            )
            affected.append(
                ScheduleAffectedSessionOut(
                    id=sess.id,
                    subject_id=sess.subject_id,
                    subject_name=sess.subject.name if sess.subject else None,
                    subject_code=sess.subject.code if sess.subject else None,
                    day_of_week=sess.day_of_week,
                    start_time=sess.start_time,
                    end_time=sess.end_time,
                    room=sess.room,
                    session_type=sess.session_type,
                    reason="Period converted to break" if hits_break else "Period removed or timing no longer covers class slot",
                )
            )

    return affected


@router.get("/timings", response_model=List[PeriodTimingItem])
def get_period_timings(
    semester_id: Optional[int] = Query(None),
    day_of_week: Optional[int] = Query(None, ge=0, le=6),
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, semester_id, create_if_missing=False) if semester_id is not None else resolve_semester(db, None, create_if_missing=False)
    eff_sem_id = sem.id if sem else None
    sched = _build_semester_schedule(db, eff_sem_id)
    if day_of_week is not None:
        return sched.effective_by_day.get(day_of_week, sched.default_timings)
    return sched.default_timings


@router.put("/timings", response_model=List[PeriodTimingItem], dependencies=[Depends(verify_csrf_protection)])
def save_period_timings(data: PeriodTimingsUpdate, db: Session = Depends(get_db)):
    _validate_timings_list(data.timings)
    eff_sem_id: Optional[int] = None
    if data.semester_id is not None:
        sem = resolve_semester(db, data.semester_id, create_if_missing=False)
        if not sem:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
        ensure_semester_writable(sem)
        eff_sem_id = sem.id

    rows = _upsert_timings(db, eff_sem_id, data.day_of_week, data.timings)
    db.commit()
    for row in rows:
        db.refresh(row)
    return [PeriodTimingItem.model_validate(r) for r in rows]


@router.get("/schedule", response_model=SemesterScheduleOut)
def get_semester_schedule(
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    return _build_semester_schedule(db, sem.id if sem else None)


@router.post("/schedule/impact-check", response_model=ScheduleImpactCheckOut, dependencies=[Depends(verify_csrf_protection)])
def check_schedule_impact(
    data: ScheduleImpactCheckRequest,
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, data.semester_id, create_if_missing=False)
    if not sem:
        return ScheduleImpactCheckOut(affected_sessions=[])
    if not data.clear_override and not data.is_non_teaching and data.timings:
        _validate_timings_list(data.timings)
    affected = _compute_schedule_impact(
        db,
        semester_id=sem.id,
        day_of_week=data.day_of_week,
        timings=data.timings,
        clear_override=data.clear_override,
        is_non_teaching=data.is_non_teaching,
    )
    return ScheduleImpactCheckOut(affected_sessions=affected)


@router.put("/schedule", response_model=SemesterScheduleOut, dependencies=[Depends(verify_csrf_protection)])
def save_semester_schedule(
    data: SemesterScheduleUpdate,
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, data.semester_id, create_if_missing=False)
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    ensure_semester_writable(sem)

    if data.day_of_week is not None:
        if data.is_non_teaching is not None:
            cfg = (
                db.query(SemesterScheduleDay)
                .filter(
                    SemesterScheduleDay.semester_id == sem.id,
                    SemesterScheduleDay.day_of_week == data.day_of_week,
                )
                .first()
            )
            if not cfg:
                cfg = SemesterScheduleDay(
                    semester_id=sem.id,
                    day_of_week=data.day_of_week,
                    is_non_teaching=bool(data.is_non_teaching),
                )
                db.add(cfg)
            else:
                cfg.is_non_teaching = bool(data.is_non_teaching)

        if data.clear_override:
            db.query(PeriodTiming).filter(
                PeriodTiming.semester_id == sem.id,
                PeriodTiming.day_of_week == data.day_of_week,
            ).delete()
        elif data.timings is not None and not data.is_non_teaching:
            _validate_timings_list(data.timings)
            _upsert_timings(db, sem.id, data.day_of_week, data.timings)
    else:
        if data.timings is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Timings list is required when saving the default weekly schedule.",
            )
        _validate_timings_list(data.timings)
        _upsert_timings(db, sem.id, None, data.timings)

    # Apply explicit timetable session reassignments/deletions (historical attendance untouched)
    for r in data.reassignments:
        sess = (
            db.query(ClassSession)
            .join(Subject)
            .filter(ClassSession.id == r.session_id, Subject.semester_id == sem.id)
            .first()
        )
        if not sess:
            continue
        if r.action == "delete":
            db.delete(sess)
        elif r.action == "reassign":
            if not r.new_start_time or not r.new_end_time or r.new_start_time >= r.new_end_time:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid reassignment timing.",
                )
            sess.start_time = r.new_start_time
            sess.end_time = r.new_end_time

    db.commit()
    return _build_semester_schedule(db, sem.id)


@router.post("/schedule/copy-semester", response_model=SemesterScheduleOut, dependencies=[Depends(verify_csrf_protection)])
def copy_semester_schedule(
    data: ScheduleCopySemesterRequest,
    db: Session = Depends(get_db),
):
    if data.source_semester_id == data.target_semester_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Source and target semesters must be different.",
        )
    src_sem = resolve_semester(db, data.source_semester_id, create_if_missing=False)
    dst_sem = resolve_semester(db, data.target_semester_id, create_if_missing=False)
    if not src_sem or not dst_sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    ensure_semester_writable(dst_sem)

    src_sched = _build_semester_schedule(db, src_sem.id)

    # Replace target semester's period_timings and non-teaching day configs
    db.query(PeriodTiming).filter(PeriodTiming.semester_id == dst_sem.id).delete()
    db.query(SemesterScheduleDay).filter(SemesterScheduleDay.semester_id == dst_sem.id).delete()

    for idx, item in enumerate(src_sched.default_timings):
        db.add(
            PeriodTiming(
                semester_id=dst_sem.id,
                day_of_week=None,
                label=item.label,
                start_time=item.start_time,
                end_time=item.end_time,
                kind=item.kind,
                sort_order=idx,
            )
        )
    for dow, items in src_sched.day_overrides.items():
        for idx, item in enumerate(items):
            db.add(
                PeriodTiming(
                    semester_id=dst_sem.id,
                    day_of_week=dow,
                    label=item.label,
                    start_time=item.start_time,
                    end_time=item.end_time,
                    kind=item.kind,
                    sort_order=idx,
                )
            )
    for dow in src_sched.non_teaching_days:
        db.add(
            SemesterScheduleDay(
                semester_id=dst_sem.id,
                day_of_week=dow,
                is_non_teaching=True,
            )
        )

    db.commit()
    return _build_semester_schedule(db, dst_sem.id)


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
