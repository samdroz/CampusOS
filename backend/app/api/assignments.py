from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List, Optional
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import Assignment, Subject
from backend.app.schemas.schemas import AssignmentCreate, AssignmentUpdate, AssignmentOut
from backend.app.services.semester_service import ensure_subject_writable, resolve_semester

router = APIRouter(prefix="/assignments", tags=["Assignments"])


def assignment_to_out(a: Assignment, today_str: str) -> AssignmentOut:
    is_completed = (a.status == "completed")
    due_date_str = a.due_date[:10] if a.due_date else ""
    is_overdue = (not is_completed) and (due_date_str < today_str)

    return AssignmentOut(
        id=a.id,
        subject_id=a.subject_id,
        semester_id=a.subject.semester_id if a.subject else None,
        title=a.title,
        description=a.description,
        due_date=a.due_date,
        priority=a.priority,
        status=a.status,
        completed_at=a.completed_at,
        created_at=a.created_at,
        updated_at=a.updated_at,
        subject_name=a.subject.name if a.subject else None,
        subject_code=a.subject.code if a.subject else None,
        subject_color=a.subject.color if a.subject else "#6366F1",
        is_overdue=is_overdue,
    )


@router.get("", response_model=List[AssignmentOut])
def get_assignments(
    semester_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    subject_id: Optional[int] = None,
    priority: Optional[str] = None,
    search: Optional[str] = None,
    sort_by: str = Query("due_date", pattern="^(due_date|created_at|priority)$"),
    sort_order: str = Query("asc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []

    today_str = datetime.now().strftime("%Y-%m-%d")
    query = db.query(Assignment).join(Subject).filter(Subject.semester_id == sem.id)

    if status_filter:
        query = query.filter(Assignment.status == status_filter)
    if subject_id:
        query = query.filter(Assignment.subject_id == subject_id)
    if priority:
        query = query.filter(Assignment.priority == priority)
    if search:
        search_pattern = f"%{search.strip()}%"
        query = query.filter(
            (Assignment.title.ilike(search_pattern)) | (Assignment.description.ilike(search_pattern))
        )

    if sort_by == "due_date":
        order_col = Assignment.due_date.desc() if sort_order == "desc" else Assignment.due_date.asc()
    elif sort_by == "created_at":
        order_col = Assignment.created_at.desc() if sort_order == "desc" else Assignment.created_at.asc()
    else:
        order_col = Assignment.priority.desc() if sort_order == "desc" else Assignment.priority.asc()

    assignments = query.order_by(order_col).all()
    return [assignment_to_out(a, today_str) for a in assignments]


@router.post("", response_model=AssignmentOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf_protection)])
def create_assignment(data: AssignmentCreate, db: Session = Depends(get_db)):
    subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    ensure_subject_writable(db, subject)

    completed_at = datetime.utcnow() if data.status == "completed" else None
    assignment = Assignment(
        subject_id=data.subject_id,
        title=data.title.strip(),
        description=data.description,
        due_date=data.due_date,
        priority=data.priority,
        status=data.status,
        completed_at=completed_at,
    )
    db.add(assignment)
    db.commit()
    db.refresh(assignment)
    today_str = datetime.now().strftime("%Y-%m-%d")
    return assignment_to_out(assignment, today_str)


@router.get("/{assignment_id}", response_model=AssignmentOut)
def get_assignment(
    assignment_id: int,
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment or (semester_id is not None and assignment.subject and assignment.subject.semester_id != semester_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    today_str = datetime.now().strftime("%Y-%m-%d")
    return assignment_to_out(assignment, today_str)


@router.put("/{assignment_id}", response_model=AssignmentOut, dependencies=[Depends(verify_csrf_protection)])
def update_assignment(assignment_id: int, data: AssignmentUpdate, db: Session = Depends(get_db)):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment or not assignment.subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")

    ensure_subject_writable(db, assignment.subject)

    if data.subject_id is not None and data.subject_id != assignment.subject_id:
        subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
        if not subject:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
        if subject.semester_id != assignment.subject.semester_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot reassign an assignment to a subject in another semester.",
            )
        assignment.subject_id = data.subject_id

    if data.title is not None:
        assignment.title = data.title.strip()
    if data.description is not None:
        assignment.description = data.description
    if data.due_date is not None:
        assignment.due_date = data.due_date
    if data.priority is not None:
        assignment.priority = data.priority
    if data.status is not None:
        if data.status == "completed" and assignment.status != "completed":
            assignment.completed_at = datetime.utcnow()
        elif data.status != "completed":
            assignment.completed_at = None
        assignment.status = data.status

    db.commit()
    db.refresh(assignment)
    today_str = datetime.now().strftime("%Y-%m-%d")
    return assignment_to_out(assignment, today_str)


@router.delete("/{assignment_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(verify_csrf_protection)])
def delete_assignment(assignment_id: int, db: Session = Depends(get_db)):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment or not assignment.subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    ensure_subject_writable(db, assignment.subject)
    db.delete(assignment)
    db.commit()
    return None
