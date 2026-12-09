from calendar import monthrange
from datetime import date, datetime, timedelta
from typing import Dict, List, Optional, Set, Tuple
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.models.models import (
    Assignment,
    CalendarEvent,
    ClassSession,
    Exam,
    InternalAssessment,
    Semester,
    Subject,
)
from backend.app.schemas.calendar import (
    CalendarEventCreate,
    CalendarEventOut,
    CalendarEventUpdate,
    UnifiedCalendarFeedOut,
    UnifiedCalendarItemOut,
)
from backend.app.services.semester_service import ensure_semester_writable, resolve_semester


MAX_CALENDAR_SPAN_DAYS = 366


def _to_event_out(ev: CalendarEvent) -> CalendarEventOut:
    return CalendarEventOut(
        id=ev.id,
        semester_id=ev.semester_id,
        subject_id=ev.subject_id,
        subject_code=ev.subject.code if ev.subject else None,
        subject_name=ev.subject.name if ev.subject else None,
        title=ev.title,
        event_type=ev.event_type,
        event_date=ev.event_date,
        end_date=ev.end_date,
        start_time=ev.start_time,
        end_time=ev.end_time,
        is_all_day=bool(ev.is_all_day),
        location=ev.location,
        description=ev.description,
        color=ev.color,
        created_at=ev.created_at,
        updated_at=ev.updated_at,
    )


def _resolve_date_window(
    date_from_str: Optional[str],
    date_to_str: Optional[str],
) -> Tuple[date, date]:
    today = date.today()
    if date_from_str:
        try:
            d_from = date.fromisoformat(date_from_str.strip())
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid date_from (expected YYYY-MM-DD)") from exc
    else:
        d_from = date(today.year, today.month, 1)

    if date_to_str:
        try:
            d_to = date.fromisoformat(date_to_str.strip())
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid date_to (expected YYYY-MM-DD)") from exc
    else:
        last_day = monthrange(d_from.year, d_from.month)[1]
        d_to = date(d_from.year, d_from.month, last_day)

    if d_to < d_from:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="date_to must be on or after date_from")

    if (d_to - d_from).days > MAX_CALENDAR_SPAN_DAYS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Calendar query range cannot exceed {MAX_CALENDAR_SPAN_DAYS} days.",
        )

    return d_from, d_to


def create_calendar_event(db: Session, data: CalendarEventCreate) -> CalendarEventOut:
    sem = resolve_semester(db, data.semester_id, create_if_missing=True)
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    ensure_semester_writable(sem)

    if data.subject_id is not None:
        subj = db.query(Subject).filter(Subject.id == data.subject_id).first()
        if not subj or subj.semester_id != sem.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected subject does not belong to the target semester.",
            )

    ev = CalendarEvent(
        semester_id=sem.id,
        subject_id=data.subject_id,
        title=data.title,
        event_type=data.event_type,
        event_date=data.event_date,
        end_date=data.end_date,
        start_time=None if data.is_all_day else data.start_time,
        end_time=None if data.is_all_day else data.end_time,
        is_all_day=data.is_all_day,
        location=data.location,
        description=data.description,
        color=data.color,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return _to_event_out(ev)


def update_calendar_event(db: Session, event_id: int, data: CalendarEventUpdate) -> CalendarEventOut:
    ev = db.query(CalendarEvent).filter(CalendarEvent.id == event_id).first()
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Calendar event not found")
    sem = resolve_semester(db, ev.semester_id, create_if_missing=False)
    if sem:
        ensure_semester_writable(sem)

    fields = data.model_fields_set
    if "subject_id" in fields and data.subject_id is not None:
        subj = db.query(Subject).filter(Subject.id == data.subject_id).first()
        if not subj or subj.semester_id != ev.semester_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected subject does not belong to this semester.",
            )

    new_start_date = data.event_date if "event_date" in fields and data.event_date else ev.event_date
    new_end_date = data.end_date if "end_date" in fields else ev.end_date
    if new_end_date and new_end_date < new_start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_date must be on or after event_date")

    new_all_day = data.is_all_day if "is_all_day" in fields and data.is_all_day is not None else ev.is_all_day
    new_start_time = data.start_time if "start_time" in fields else ev.start_time
    new_end_time = data.end_time if "end_time" in fields else ev.end_time
    if not new_all_day and new_start_time and new_end_time and new_end_time <= new_start_time:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_time must be strictly after start_time")

    for attr in ("subject_id", "title", "event_type", "event_date", "end_date", "start_time", "end_time", "is_all_day", "location", "description", "color"):
        if attr in fields:
            setattr(ev, attr, getattr(data, attr))
    if ev.is_all_day:
        ev.start_time = None
        ev.end_time = None

    ev.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(ev)
    return _to_event_out(ev)


def delete_calendar_event(db: Session, event_id: int) -> None:
    ev = db.query(CalendarEvent).filter(CalendarEvent.id == event_id).first()
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Calendar event not found")
    sem = resolve_semester(db, ev.semester_id, create_if_missing=False)
    if sem:
        ensure_semester_writable(sem)
    db.delete(ev)
    db.commit()


def get_unified_calendar_feed(
    db: Session,
    semester_id: Optional[int] = None,
    all_semesters: bool = False,
    date_from_str: Optional[str] = None,
    date_to_str: Optional[str] = None,
    categories: Optional[Set[str]] = None,
    subject_id: Optional[int] = None,
) -> UnifiedCalendarFeedOut:
    """
    Dynamically aggregates academic calendar items across authoritative domain tables
    plus user-defined CalendarEvent records without creating redundant duplicates.
    """
    d_from, d_to = _resolve_date_window(date_from_str, date_to_str)
    from_str = d_from.isoformat()
    to_str = d_to.isoformat()

    resolved_sem: Optional[Semester] = None
    if all_semesters:
        semesters = db.query(Semester).order_by(Semester.semester_number.asc().nullslast(), Semester.id.asc()).all()
    else:
        resolved_sem = resolve_semester(db, semester_id, create_if_missing=False)
        semesters = [resolved_sem] if resolved_sem else []

    if not semesters:
        return UnifiedCalendarFeedOut(
            date_from=from_str,
            date_to=to_str,
            semester_id=semester_id,
            all_semesters=all_semesters,
            timetable_recurrence_status="no_sessions",
            items=[],
        )

    sem_map: Dict[int, Semester] = {s.id: s for s in semesters}
    sem_ids = list(sem_map.keys())

    subj_query = db.query(Subject).filter(Subject.semester_id.in_(sem_ids))
    if subject_id is not None:
        subj_query = subj_query.filter(Subject.id == subject_id)
    subjects = subj_query.all()
    subj_map: Dict[int, Subject] = {s.id: s for s in subjects}
    subj_ids = list(subj_map.keys())

    items: List[UnifiedCalendarItemOut] = []
    holiday_dates_by_sem: Dict[int, Set[str]] = {}
    cancelled_subject_dates: Set[Tuple[int, str]] = set()

    def want(cat: str) -> bool:
        return not categories or cat in categories

    # 1. User-created CalendarEvents (holidays, personal events, milestones, cancelled_session, custom exams)
    ev_query = db.query(CalendarEvent).filter(CalendarEvent.semester_id.in_(sem_ids))
    if subject_id is not None:
        ev_query = ev_query.filter(
            (CalendarEvent.subject_id == subject_id) | (CalendarEvent.event_type == "holiday")
        )
    custom_events = ev_query.all()

    for ev in custom_events:
        try:
            ev_start = date.fromisoformat(ev.event_date)
            ev_end = date.fromisoformat(ev.end_date) if ev.end_date else ev_start
        except ValueError:
            continue
        if ev_end < d_from or ev_start > d_to:
            continue

        clamped_start = max(ev_start, d_from)
        clamped_end = min(ev_end, d_to)
        if ev.event_type == "holiday":
            cur = clamped_start
            while cur <= clamped_end:
                holiday_dates_by_sem.setdefault(ev.semester_id, set()).add(cur.isoformat())
                cur += timedelta(days=1)
        elif ev.event_type == "cancelled_session" and ev.subject_id is not None:
            cur = clamped_start
            while cur <= clamped_end:
                cancelled_subject_dates.add((ev.subject_id, cur.isoformat()))
                cur += timedelta(days=1)

        if want(ev.event_type):
            sem_obj = sem_map.get(ev.semester_id)
            subj_obj = subj_map.get(ev.subject_id) if ev.subject_id else None
            default_color = (
                "#EF4444" if ev.event_type == "holiday"
                else "#F59E0B" if ev.event_type == "milestone"
                else "#6B7280" if ev.event_type == "cancelled_session"
                else "#8B5CF6"
            )
            cur = clamped_start
            while cur <= clamped_end:
                d_iso = cur.isoformat()
                items.append(
                    UnifiedCalendarItemOut(
                        uid=f"ce-{ev.id}-{d_iso}",
                        source="custom_event",
                        source_id=ev.id,
                        semester_id=ev.semester_id,
                        semester_name=sem_obj.name if sem_obj else None,
                        subject_id=ev.subject_id,
                        subject_code=subj_obj.code if subj_obj else None,
                        subject_name=subj_obj.name if subj_obj else None,
                        title=ev.title,
                        category=ev.event_type,
                        date=d_iso,
                        start_date=ev.event_date,
                        end_date=ev.end_date,
                        start_time=ev.start_time,
                        end_time=ev.end_time,
                        is_all_day=bool(ev.is_all_day),
                        is_editable=(sem_obj.status != "archived") if sem_obj else False,
                        location=ev.location,
                        description=ev.description,
                        color=ev.color or (subj_obj.color if subj_obj else default_color),
                        deep_link_tab="calendar",
                    )
                )
                cur += timedelta(days=1)

    # 2. Semester Start / End Boundary Markers
    if want("semester"):
        for sem_obj in semesters:
            if sem_obj.start_date and from_str <= sem_obj.start_date <= to_str:
                items.append(
                    UnifiedCalendarItemOut(
                        uid=f"sem-start-{sem_obj.id}",
                        source="semester_boundary",
                        source_id=sem_obj.id,
                        semester_id=sem_obj.id,
                        semester_name=sem_obj.name,
                        title=f"{sem_obj.name} Begins",
                        category="semester",
                        date=sem_obj.start_date,
                        is_all_day=True,
                        is_editable=False,
                        color="#10B981",
                        deep_link_tab="semesters",
                    )
                )
            if sem_obj.end_date and from_str <= sem_obj.end_date <= to_str:
                items.append(
                    UnifiedCalendarItemOut(
                        uid=f"sem-end-{sem_obj.id}",
                        source="semester_boundary",
                        source_id=sem_obj.id,
                        semester_id=sem_obj.id,
                        semester_name=sem_obj.name,
                        title=f"{sem_obj.name} Ends",
                        category="semester",
                        date=sem_obj.end_date,
                        is_all_day=True,
                        is_editable=False,
                        color="#6366F1",
                        deep_link_tab="semesters",
                    )
                )

    # 3. Assignments (using local YYYY-MM-DD prefix cleanly)
    linked_assignment_ids: Set[int] = set()
    if subj_ids and want("assignment"):
        assigns = db.query(Assignment).filter(Assignment.subject_id.in_(subj_ids)).all()
        for a in assigns:
            a_date = (a.due_date or "").strip()[:10]
            if len(a_date) != 10 or not (from_str <= a_date <= to_str):
                continue
            subj_obj = subj_map.get(a.subject_id)
            sem_obj = sem_map.get(subj_obj.semester_id) if subj_obj else None
            linked_assignment_ids.add(a.id)
            items.append(
                UnifiedCalendarItemOut(
                    uid=f"assign-{a.id}",
                    source="assignment",
                    source_id=a.id,
                    semester_id=subj_obj.semester_id if subj_obj else (resolved_sem.id if resolved_sem else 0),
                    semester_name=sem_obj.name if sem_obj else None,
                    subject_id=a.subject_id,
                    subject_code=subj_obj.code if subj_obj else None,
                    subject_name=subj_obj.name if subj_obj else None,
                    title=a.title,
                    category="assignment",
                    date=a_date,
                    is_all_day=True,
                    is_editable=False,
                    status=a.status,
                    description=a.description,
                    color=subj_obj.color if subj_obj else "#3B82F6",
                    deep_link_tab="assignments",
                )
            )

    # 4. Exams
    linked_exam_ids: Set[int] = set()
    if subj_ids and want("exam"):
        exams = db.query(Exam).filter(
            Exam.subject_id.in_(subj_ids),
            Exam.exam_date >= from_str,
            Exam.exam_date <= to_str,
        ).all()
        for ex in exams:
            subj_obj = subj_map.get(ex.subject_id)
            sem_obj = sem_map.get(subj_obj.semester_id) if subj_obj else None
            linked_exam_ids.add(ex.id)
            items.append(
                UnifiedCalendarItemOut(
                    uid=f"exam-{ex.id}",
                    source="exam",
                    source_id=ex.id,
                    semester_id=subj_obj.semester_id if subj_obj else (resolved_sem.id if resolved_sem else 0),
                    semester_name=sem_obj.name if sem_obj else None,
                    subject_id=ex.subject_id,
                    subject_code=subj_obj.code if subj_obj else None,
                    subject_name=subj_obj.name if subj_obj else None,
                    title=ex.title,
                    category="exam",
                    date=ex.exam_date,
                    start_time=ex.start_time,
                    end_time=ex.end_time,
                    is_all_day=False,
                    is_editable=False,
                    location=ex.location,
                    description=ex.notes,
                    color="#DC2626",
                    deep_link_tab="exams",
                )
            )

    # 5. Internal Assessments (strictly deduplicated against already-linked Exam / Assignment items!)
    if subj_ids and want("assessment"):
        ias = db.query(InternalAssessment).filter(
            InternalAssessment.subject_id.in_(subj_ids),
            InternalAssessment.assessment_date.isnot(None),
            InternalAssessment.assessment_date >= from_str,
            InternalAssessment.assessment_date <= to_str,
        ).all()
        for ia in ias:
            if ia.exam_id and ia.exam_id in linked_exam_ids:
                continue
            if ia.assignment_id and ia.assignment_id in linked_assignment_ids:
                continue
            subj_obj = subj_map.get(ia.subject_id)
            sem_obj = sem_map.get(ia.semester_id)
            items.append(
                UnifiedCalendarItemOut(
                    uid=f"ia-{ia.id}",
                    source="internal_assessment",
                    source_id=ia.id,
                    semester_id=ia.semester_id,
                    semester_name=sem_obj.name if sem_obj else None,
                    subject_id=ia.subject_id,
                    subject_code=subj_obj.code if subj_obj else None,
                    subject_name=subj_obj.name if subj_obj else None,
                    title=f"{ia.title} ({ia.max_marks:g}m)",
                    category="assessment",
                    date=ia.assessment_date or "",
                    is_all_day=True,
                    is_editable=False,
                    status=ia.status,
                    description=ia.notes,
                    color=subj_obj.color if subj_obj else "#0EA5E9",
                    deep_link_tab="internal-marks",
                )
            )

    # 6. Bounded Weekly Timetable Recurrence (strictly inside Semester.start_date..end_date)
    sessions = (
        db.query(ClassSession).filter(ClassSession.subject_id.in_(subj_ids)).all()
        if subj_ids
        else []
    )
    recurrence_status = "no_sessions"
    timetable_notice: Optional[str] = None

    if sessions:
        sessions_by_sem_weekday: Dict[Tuple[int, int], List[ClassSession]] = {}
        missing_dates_sems: List[str] = []
        active_date_sems: List[Tuple[Semester, date, date]] = []

        for cs in sessions:
            subj_obj = subj_map.get(cs.subject_id)
            if subj_obj:
                sessions_by_sem_weekday.setdefault((subj_obj.semester_id, cs.day_of_week), []).append(cs)

        for sem_obj in semesters:
            has_sem_sessions = any(
                subj_map.get(cs.subject_id) and subj_map[cs.subject_id].semester_id == sem_obj.id
                for cs in sessions
            )
            if not has_sem_sessions:
                continue
            if not sem_obj.start_date or not sem_obj.end_date:
                missing_dates_sems.append(sem_obj.name)
                continue
            try:
                s_start = date.fromisoformat(sem_obj.start_date)
                s_end = date.fromisoformat(sem_obj.end_date)
                if s_end >= s_start:
                    active_date_sems.append((sem_obj, s_start, s_end))
            except ValueError:
                missing_dates_sems.append(sem_obj.name)

        if active_date_sems:
            recurrence_status = "active"
            if want("timetable"):
                for sem_obj, s_start, s_end in active_date_sems:
                    w_start = max(d_from, s_start)
                    w_end = min(d_to, s_end)
                    if w_end < w_start:
                        continue
                    sem_holidays = holiday_dates_by_sem.get(sem_obj.id, set())
                    cur = w_start
                    while cur <= w_end:
                        d_iso = cur.isoformat()
                        if d_iso not in sem_holidays:
                            for cs in sessions_by_sem_weekday.get((sem_obj.id, cur.weekday()), []):
                                if (cs.subject_id, d_iso) in cancelled_subject_dates:
                                    continue
                                subj_obj = subj_map.get(cs.subject_id)
                                items.append(
                                    UnifiedCalendarItemOut(
                                        uid=f"tt-{cs.id}-{d_iso}",
                                        source="timetable",
                                        source_id=cs.id,
                                        semester_id=sem_obj.id,
                                        semester_name=sem_obj.name,
                                        subject_id=cs.subject_id,
                                        subject_code=subj_obj.code if subj_obj else None,
                                        subject_name=subj_obj.name if subj_obj else None,
                                        title=f"{subj_obj.code if subj_obj else ''} {cs.session_type}".strip(),
                                        category="timetable",
                                        date=d_iso,
                                        start_time=cs.start_time,
                                        end_time=cs.end_time,
                                        is_all_day=False,
                                        is_editable=False,
                                        location=cs.room,
                                        color=subj_obj.color if subj_obj else "#6366F1",
                                        deep_link_tab="timetable",
                                    )
                                )
                        cur += timedelta(days=1)
        elif missing_dates_sems:
            recurrence_status = "dates_required"
            timetable_notice = (
                f"Set start and end dates on {', '.join(missing_dates_sems)} to project recurring weekly classes onto the calendar."
            )

        if active_date_sems and missing_dates_sems:
            timetable_notice = (
                f"Recurring classes omitted for {', '.join(missing_dates_sems)} (semester start/end dates not configured)."
            )

    items.sort(key=lambda item: (item.date, 0 if item.is_all_day else 1, item.start_time or "99:99", item.title))

    return UnifiedCalendarFeedOut(
        date_from=from_str,
        date_to=to_str,
        semester_id=resolved_sem.id if resolved_sem else semester_id,
        all_semesters=all_semesters,
        timetable_recurrence_status=recurrence_status,  # type: ignore[arg-type]
        timetable_notice=timetable_notice,
        items=items,
    )
