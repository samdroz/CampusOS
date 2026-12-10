from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import List, Optional
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import Subject
from backend.app.schemas.schemas import SubjectCreate, SubjectUpdate, SubjectOut
from backend.app.services.semester_service import (
    ensure_semester_writable,
    ensure_subject_writable,
    resolve_semester,
)

router = APIRouter(prefix="/subjects", tags=["Subjects"])


@router.get("", response_model=List[SubjectOut])
def get_subjects(
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []
    return (
        db.query(Subject)
        .filter(Subject.semester_id == sem.id)
        .order_by(Subject.name.asc())
        .all()
    )


@router.post("", response_model=SubjectOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf_protection)])
def create_subject(data: SubjectCreate, db: Session = Depends(get_db)):
    sem = resolve_semester(db, data.semester_id, create_if_missing=True)
    ensure_semester_writable(sem)

    code_upper = data.code.strip().upper()
    existing = (
        db.query(Subject)
        .filter(Subject.semester_id == sem.id, Subject.code == code_upper)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Subject code '{code_upper}' already exists in {sem.name}.",
        )
    subject = Subject(
        semester_id=sem.id,
        name=data.name.strip(),
        code=code_upper,
        short_name=data.short_name.strip() if data.short_name else None,
        subject_type=data.subject_type,
        description=data.description,
        color=data.color,
        instructor=data.instructor,
        credits=data.credits,
        category=data.category,
        rule_override_json=data.rule_override.model_dump_json() if data.rule_override else None,
        attendance_target_override=data.attendance_target_override,
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return subject


@router.get("/{subject_id}", response_model=SubjectOut)
def get_subject(
    subject_id: int,
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    subject = db.query(Subject).filter(Subject.id == subject_id).first()
    if not subject or (semester_id is not None and subject.semester_id != semester_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return subject


@router.put("/{subject_id}", response_model=SubjectOut, dependencies=[Depends(verify_csrf_protection)])
def update_subject(subject_id: int, data: SubjectUpdate, db: Session = Depends(get_db)):
    subject = db.query(Subject).filter(Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    if data.semester_id is not None and data.semester_id != subject.semester_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot move an existing subject to a different semester.",
        )

    ensure_subject_writable(db, subject)

    if data.code is not None:
        code_upper = data.code.strip().upper()
        existing = (
            db.query(Subject)
            .filter(
                Subject.semester_id == subject.semester_id,
                Subject.code == code_upper,
                Subject.id != subject_id,
            )
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Subject code '{code_upper}' already belongs to another subject in this semester.",
            )
        subject.code = code_upper

    if data.name is not None:
        subject.name = data.name.strip()
    if "short_name" in data.model_fields_set:
        subject.short_name = data.short_name.strip() if data.short_name else None
    if data.subject_type is not None:
        subject.subject_type = data.subject_type
    if data.description is not None:
        subject.description = data.description
    if data.color is not None:
        subject.color = data.color
    if data.instructor is not None:
        subject.instructor = data.instructor
    if data.credits is not None:
        subject.credits = data.credits
    if data.category is not None:
        subject.category = data.category
    if "rule_override" in data.model_fields_set:
        subject.rule_override_json = data.rule_override.model_dump_json() if data.rule_override else None
    if "attendance_target_override" in data.model_fields_set:
        subject.attendance_target_override = data.attendance_target_override
    if "attendance_target_override" in data.model_fields_set:
        subject.attendance_target_override = data.attendance_target_override

    db.commit()
    db.refresh(subject)
    return subject


@router.delete("/{subject_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(verify_csrf_protection)])
def delete_subject(subject_id: int, db: Session = Depends(get_db)):
    subject = db.query(Subject).filter(Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    ensure_subject_writable(db, subject)

    # Cascade deletes sessions, assignments, exams, attendance records, notes
    db.delete(subject)
    db.commit()
    return None
