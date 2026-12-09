from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from backend.app.core.database import get_db
from backend.app.models.models import Subject, Assignment, Exam, Note, Semester, CalendarEvent
from backend.app.schemas.schemas import SearchResult, SearchItem
from backend.app.services.semester_service import resolve_semester

router = APIRouter(prefix="/search", tags=["Global Search"])


@router.get("", response_model=SearchResult)
def search_entities(
    q: str = Query("", min_length=1),
    semester_id: Optional[int] = Query(None),
    all_semesters: bool = Query(False),
    db: Session = Depends(get_db),
):
    query_str = q.strip()
    if not query_str:
        return SearchResult(query=q, semester_id=semester_id, all_semesters=all_semesters, results=[])

    target_sem: Optional[Semester] = None
    if not all_semesters:
        target_sem = resolve_semester(db, semester_id, create_if_missing=False)
        if not target_sem:
            return SearchResult(query=query_str, semester_id=semester_id, all_semesters=False, results=[])

    pat = f"%{query_str}%"
    results: List[SearchItem] = []

    # 0. Semesters (when searching across all semesters)
    if all_semesters:
        sems = (
            db.query(Semester)
            .filter((Semester.name.ilike(pat)) | (Semester.academic_year.ilike(pat)))
            .limit(4)
            .all()
        )
        for sem in sems:
            results.append(
                SearchItem(
                    entity_type="semester",
                    id=sem.id,
                    title=sem.name,
                    subtitle=f"{sem.academic_year or 'Academic Term'} · {sem.status.title()}",
                    badge="Semester",
                    color="#3B82F6",
                    url="/semesters",
                    semester_id=sem.id,
                    semester_name=sem.name,
                )
            )

    # 1. Subjects
    subj_q = db.query(Subject).join(Semester)
    if target_sem is not None:
        subj_q = subj_q.filter(Subject.semester_id == target_sem.id)
    subjects = (
        subj_q.filter(
            (Subject.name.ilike(pat)) | (Subject.code.ilike(pat)) | (Subject.instructor.ilike(pat))
        )
        .limit(6)
        .all()
    )
    for s in subjects:
        results.append(
            SearchItem(
                entity_type="subject",
                id=s.id,
                title=s.name,
                subtitle=f"{s.code} · {s.instructor or 'No instructor'}",
                badge="Subject",
                color=s.color,
                url="/subjects",
                semester_id=s.semester_id,
                semester_name=s.semester.name if s.semester else None,
            )
        )

    # 2. Assignments
    assign_q = db.query(Assignment).join(Subject).join(Semester)
    if target_sem is not None:
        assign_q = assign_q.filter(Subject.semester_id == target_sem.id)
    assignments = (
        assign_q.filter(
            (Assignment.title.ilike(pat)) | (Assignment.description.ilike(pat))
        )
        .limit(8)
        .all()
    )
    for a in assignments:
        results.append(
            SearchItem(
                entity_type="assignment",
                id=a.id,
                title=a.title,
                subtitle=f"{a.subject.code if a.subject else ''} · Due {a.due_date[:10]} · {a.status.replace('_', ' ').title()}",
                badge="Assignment",
                color=a.subject.color if a.subject else "#6366F1",
                url="/assignments",
                semester_id=a.subject.semester_id if a.subject else None,
                semester_name=a.subject.semester.name if a.subject and a.subject.semester else None,
            )
        )

    # 3. Exams
    exam_q = db.query(Exam).join(Subject).join(Semester)
    if target_sem is not None:
        exam_q = exam_q.filter(Subject.semester_id == target_sem.id)
    exams = (
        exam_q.filter(
            (Exam.title.ilike(pat)) | (Exam.location.ilike(pat)) | (Exam.notes.ilike(pat))
        )
        .limit(6)
        .all()
    )
    for e in exams:
        results.append(
            SearchItem(
                entity_type="exam",
                id=e.id,
                title=e.title,
                subtitle=f"{e.subject.code if e.subject else ''} · {e.exam_date} at {e.start_time}",
                badge="Exam",
                color=e.subject.color if e.subject else "#EF4444",
                url="/exams",
                semester_id=e.subject.semester_id if e.subject else None,
                semester_name=e.subject.semester.name if e.subject and e.subject.semester else None,
            )
        )

    # 4. Notes
    note_q = db.query(Note).join(Semester).outerjoin(Subject)
    if target_sem is not None:
        note_q = note_q.filter(Note.semester_id == target_sem.id)
    notes = (
        note_q.filter(
            (Note.title.ilike(pat)) | (Note.content.ilike(pat)) | (Note.tags.ilike(pat))
        )
        .limit(6)
        .all()
    )
    for n in notes:
        results.append(
            SearchItem(
                entity_type="note",
                id=n.id,
                title=n.title,
                subtitle=f"{n.subject.code if n.subject else 'General'} · {n.tags or 'Note'}",
                badge="Note",
                color=n.subject.color if n.subject else "#8B5CF6",
                url="/notes",
                semester_id=n.semester_id,
                semester_name=n.semester.name if n.semester else None,
            )
        )

    # 5. Calendar Events (Holidays, Milestones, Personal Events)
    cal_q = db.query(CalendarEvent).join(Semester).outerjoin(Subject)
    if target_sem is not None:
        cal_q = cal_q.filter(CalendarEvent.semester_id == target_sem.id)
    cal_events = (
        cal_q.filter(
            (CalendarEvent.title.ilike(pat))
            | (CalendarEvent.location.ilike(pat))
            | (CalendarEvent.description.ilike(pat))
        )
        .limit(6)
        .all()
    )
    for ce in cal_events:
        results.append(
            SearchItem(
                entity_type="calendar_event",
                id=ce.id,
                title=ce.title,
                subtitle=f"{ce.event_type.replace('_', ' ').title()} · {ce.event_date}",
                badge=ce.event_type.replace("_", " ").title(),
                color=ce.color or (ce.subject.color if ce.subject else "#10B981"),
                url="/calendar",
                semester_id=ce.semester_id,
                semester_name=ce.semester.name if ce.semester else None,
            )
        )

    return SearchResult(
        query=query_str,
        semester_id=target_sem.id if target_sem else semester_id,
        all_semesters=all_semesters,
        results=results,
    )
