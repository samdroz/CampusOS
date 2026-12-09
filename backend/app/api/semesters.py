from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Body, Depends, Request, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.schemas.schemas import (
    SemesterCreate,
    SemesterDeleteRequest,
    SemesterOut,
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
