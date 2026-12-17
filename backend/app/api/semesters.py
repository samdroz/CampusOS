from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import Semester, SemesterMilestone
from backend.app.schemas.schemas import (
    SemesterCreate,
    SemesterDeleteRequest,
    SemesterMilestoneCreate,
    SemesterMilestoneOut,
    SemesterMilestoneUpdate,
    SemesterOut,
    SemesterRolloverPreviewOut,
    SemesterUpdate,
)
from backend.app.services import semester_service

router = APIRouter(prefix="/semesters", tags=["Semesters"])


@router.get("", response_model=List[SemesterOut])
def get_semesters(db: Session = Depends(get_db)):
    return semester_service.list_semesters(db)


@router.get("/active", response_model=SemesterOut)
def get_active_semester(db: Session = Depends(get_db)):
    sem = semester_service.get_active_semester(db)
    if not sem:
        from fastapi import HTTPException

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active semester configured.",
        )
    return semester_service.semester_to_out(db, sem)


@router.post("", response_model=SemesterOut, status_code=status.HTTP_201_CREATED)
def create_semester(
    request: Request,
    data: SemesterCreate,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    sem = semester_service.create_semester(db, data)
    return semester_service.semester_to_out(db, sem)


@router.get("/{semester_id}", response_model=SemesterOut)
def get_semester(semester_id: int, db: Session = Depends(get_db)):
    sem = semester_service.resolve_semester(db, semester_id)
    return semester_service.semester_to_out(db, sem)


@router.get("/{semester_id}/rollover-preview", response_model=SemesterRolloverPreviewOut)
def get_semester_rollover_preview(semester_id: int, db: Session = Depends(get_db)):
    return semester_service.get_semester_rollover_preview(db, semester_id)


@router.put("/{semester_id}", response_model=SemesterOut)
def update_semester(
    semester_id: int,
    request: Request,
    data: SemesterUpdate,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    sem = semester_service.update_semester(db, semester_id, data)
    return semester_service.semester_to_out(db, sem)


@router.post("/{semester_id}/activate", response_model=SemesterOut)
def activate_semester(
    semester_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    sem = semester_service.activate_semester(db, semester_id)
    return semester_service.semester_to_out(db, sem)


@router.post("/{semester_id}/archive", response_model=SemesterOut)
def archive_semester(
    semester_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    sem = semester_service.archive_semester(db, semester_id)
    return semester_service.semester_to_out(db, sem)


@router.post("/{semester_id}/reopen", response_model=SemesterOut)
def reopen_semester(
    semester_id: int,
    request: Request,
    set_as_current: bool = False,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    sem = semester_service.reopen_semester(db, semester_id, set_as_current=set_as_current)
    return semester_service.semester_to_out(db, sem)


@router.delete("/{semester_id}", response_model=Dict[str, Any])
def delete_semester(
    semester_id: int,
    request: Request,
    payload: Optional[SemesterDeleteRequest] = Body(default=None),
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    confirmed = bool(payload.confirm) if payload is not None else False
    backup_path = semester_service.delete_semester(db, semester_id, confirm=confirmed)
    return {
        "status": "success",
        "message": "Semester deleted successfully.",
        "backup_path": backup_path,
    }


@router.get("/{semester_id}/milestones", response_model=List[SemesterMilestoneOut])
def get_semester_milestones(semester_id: int, db: Session = Depends(get_db)):
    sem = db.query(Semester).filter(Semester.id == semester_id).first()
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    return (
        db.query(SemesterMilestone)
        .filter(SemesterMilestone.semester_id == semester_id)
        .order_by(SemesterMilestone.sort_order.asc(), SemesterMilestone.id.asc())
        .all()
    )


@router.post("/{semester_id}/milestones", response_model=SemesterMilestoneOut, status_code=status.HTTP_201_CREATED)
def create_semester_milestone(
    semester_id: int,
    data: SemesterMilestoneCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    sem = db.query(Semester).filter(Semester.id == semester_id).first()
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    semester_service.ensure_semester_writable(sem)
    row = SemesterMilestone(
        semester_id=semester_id,
        title=data.title.strip(),
        target_date=data.target_date,
        is_completed=data.is_completed,
        sort_order=data.sort_order,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.patch("/milestones/{milestone_id}", response_model=SemesterMilestoneOut)
def update_semester_milestone(
    milestone_id: int,
    data: SemesterMilestoneUpdate,
    request: Request,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    row = db.query(SemesterMilestone).filter(SemesterMilestone.id == milestone_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Milestone not found")
    sem = db.query(Semester).filter(Semester.id == row.semester_id).first()
    if sem:
        semester_service.ensure_semester_writable(sem)
    if data.title is not None:
        row.title = data.title.strip()
    if "target_date" in data.model_fields_set:
        row.target_date = data.target_date
    if data.is_completed is not None:
        row.is_completed = data.is_completed
    if data.sort_order is not None:
        row.sort_order = data.sort_order
    db.commit()
    db.refresh(row)
    return row


@router.delete("/milestones/{milestone_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_semester_milestone(
    milestone_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    row = db.query(SemesterMilestone).filter(SemesterMilestone.id == milestone_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Milestone not found")
    sem = db.query(Semester).filter(Semester.id == row.semester_id).first()
    if sem:
        semester_service.ensure_semester_writable(sem)
    db.delete(row)
    db.commit()
    return None
