import json
from datetime import datetime
from typing import List, Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.models.models import (
    AcademicRegulationProfile,
    AcademicRegulationVersion,
    Semester,
)
from backend.app.schemas.regulations import (
    AcademicRegulationProfileCreate,
    AcademicRegulationProfileOut,
    AcademicRegulationProfileUpdate,
    AcademicRegulationVersionCreate,
    AcademicRegulationVersionOut,
    AcademicRulesConfig,
)
from backend.app.schemas.schemas import SemesterOut
from backend.app.services.semester_service import (
    ensure_semester_writable,
    resolve_semester,
    semester_to_out,
)


def parse_rules_json(rules_json: str) -> AcademicRulesConfig:
    try:
        data = json.loads(rules_json)
        return AcademicRulesConfig.model_validate(data)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Stored regulation rules JSON is invalid: {exc}",
        ) from exc


def version_to_out(db: Session, ver: AcademicRegulationVersion) -> AcademicRegulationVersionOut:
    sem_ids = [
        row[0]
        for row in db.query(Semester.id)
        .filter(Semester.regulation_version_id == ver.id)
        .order_by(Semester.id.asc())
        .all()
    ]
    return AcademicRegulationVersionOut(
        id=ver.id,
        profile_id=ver.profile_id,
        version_number=ver.version_number,
        version_label=ver.version_label,
        is_locked=bool(ver.is_locked),
        rules=parse_rules_json(ver.rules_json),
        notes=ver.notes,
        created_at=ver.created_at,
        assigned_semester_ids=sem_ids,
    )


def profile_to_out(db: Session, prof: AcademicRegulationProfile) -> AcademicRegulationProfileOut:
    versions = (
        db.query(AcademicRegulationVersion)
        .filter(AcademicRegulationVersion.profile_id == prof.id)
        .order_by(AcademicRegulationVersion.version_number.desc())
        .all()
    )
    return AcademicRegulationProfileOut(
        id=prof.id,
        name=prof.name,
        code=prof.code,
        institution=prof.institution,
        university=prof.university,
        degree=prof.degree,
        programme=prof.programme,
        department=prof.department,
        regulation_year=prof.regulation_year,
        mode=prof.mode,  # type: ignore[arg-type]
        description=prof.description,
        is_archived=bool(prof.is_archived),
        created_at=prof.created_at,
        updated_at=prof.updated_at,
        versions=[version_to_out(db, v) for v in versions],
    )


def list_profiles(db: Session) -> List[AcademicRegulationProfileOut]:
    profiles = (
        db.query(AcademicRegulationProfile)
        .order_by(AcademicRegulationProfile.is_archived.asc(), AcademicRegulationProfile.updated_at.desc())
        .all()
    )
    return [profile_to_out(db, p) for p in profiles]


def get_profile(db: Session, profile_id: int) -> AcademicRegulationProfileOut:
    prof = (
        db.query(AcademicRegulationProfile)
        .filter(AcademicRegulationProfile.id == profile_id)
        .first()
    )
    if not prof:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation profile not found")
    return profile_to_out(db, prof)


def create_profile(db: Session, data: AcademicRegulationProfileCreate) -> AcademicRegulationProfileOut:
    rules_copy = data.rules.model_copy(update={"mode": data.mode})
    prof = AcademicRegulationProfile(
        name=data.name.strip(),
        code=data.code.strip() if data.code else None,
        institution=data.institution.strip() if data.institution else None,
        university=data.university.strip() if data.university else None,
        degree=data.degree.strip() if data.degree else None,
        programme=data.programme.strip() if data.programme else None,
        department=data.department.strip() if data.department else None,
        regulation_year=data.regulation_year.strip() if data.regulation_year else None,
        mode=data.mode,
        description=data.description,
        is_archived=False,
    )
    db.add(prof)
    db.flush()

    ver = AcademicRegulationVersion(
        profile_id=prof.id,
        version_number=1,
        version_label=(data.version_label or "v1.0").strip(),
        is_locked=False,
        rules_json=rules_copy.model_dump_json(),
        notes=data.notes,
    )
    db.add(ver)
    db.commit()
    db.refresh(prof)
    return profile_to_out(db, prof)


def update_profile_metadata(
    db: Session, profile_id: int, data: AcademicRegulationProfileUpdate
) -> AcademicRegulationProfileOut:
    prof = (
        db.query(AcademicRegulationProfile)
        .filter(AcademicRegulationProfile.id == profile_id)
        .first()
    )
    if not prof:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation profile not found")

    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if isinstance(value, str) and field != "description":
            value = value.strip() or None
        setattr(prof, field, value)
    prof.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(prof)
    return profile_to_out(db, prof)


def _version_has_assigned_semester(db: Session, version_id: int) -> bool:
    return (
        db.query(Semester.id)
        .filter(Semester.regulation_version_id == version_id)
        .first()
        is not None
    )


def create_profile_version(
    db: Session, profile_id: int, data: AcademicRegulationVersionCreate
) -> AcademicRegulationVersionOut:
    prof = (
        db.query(AcademicRegulationProfile)
        .filter(AcademicRegulationProfile.id == profile_id)
        .first()
    )
    if not prof:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation profile not found")

    latest = (
        db.query(AcademicRegulationVersion)
        .filter(AcademicRegulationVersion.profile_id == profile_id)
        .order_by(AcademicRegulationVersion.version_number.desc())
        .first()
    )
    next_num = (latest.version_number + 1) if latest else 1
    label = (data.version_label or f"v{next_num}.0").strip()

    ver = AcademicRegulationVersion(
        profile_id=profile_id,
        version_number=next_num,
        version_label=label,
        is_locked=False,
        rules_json=data.rules.model_dump_json(),
        notes=data.notes,
    )
    prof.mode = data.rules.mode
    prof.updated_at = datetime.utcnow()
    db.add(ver)
    db.commit()
    db.refresh(ver)
    return version_to_out(db, ver)


def update_version_rules(
    db: Session, version_id: int, data: AcademicRegulationVersionCreate
) -> AcademicRegulationVersionOut:
    ver = (
        db.query(AcademicRegulationVersion)
        .filter(AcademicRegulationVersion.id == version_id)
        .first()
    )
    if not ver:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation version not found")

    if ver.is_locked or _version_has_assigned_semester(db, ver.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot edit a locked regulation version or one assigned to a semester. Create a new version instead.",
        )

    ver.rules_json = data.rules.model_dump_json()
    if data.version_label is not None:
        ver.version_label = data.version_label.strip() or ver.version_label
    if data.notes is not None:
        ver.notes = data.notes

    prof = (
        db.query(AcademicRegulationProfile)
        .filter(AcademicRegulationProfile.id == ver.profile_id)
        .first()
    )
    if prof:
        prof.mode = data.rules.mode
        prof.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(ver)
    return version_to_out(db, ver)


def lock_version(db: Session, version_id: int) -> AcademicRegulationVersionOut:
    ver = (
        db.query(AcademicRegulationVersion)
        .filter(AcademicRegulationVersion.id == version_id)
        .first()
    )
    if not ver:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation version not found")
    ver.is_locked = True
    db.commit()
    db.refresh(ver)
    return version_to_out(db, ver)


def delete_version(db: Session, version_id: int) -> None:
    ver = (
        db.query(AcademicRegulationVersion)
        .filter(AcademicRegulationVersion.id == version_id)
        .first()
    )
    if not ver:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation version not found")
    if ver.is_locked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a locked regulation version.",
        )
    ref_count = db.query(Semester.id).filter(Semester.regulation_version_id == ver.id).count()
    if ref_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete regulation version referenced by {ref_count} semester(s). Reassign those semesters first.",
        )
    sibling_count = (
        db.query(AcademicRegulationVersion.id)
        .filter(AcademicRegulationVersion.profile_id == ver.profile_id)
        .count()
    )
    if sibling_count <= 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete the only version of a regulation profile. Delete the profile instead.",
        )
    db.delete(ver)
    db.commit()


def delete_profile(db: Session, profile_id: int) -> None:
    prof = (
        db.query(AcademicRegulationProfile)
        .filter(AcademicRegulationProfile.id == profile_id)
        .first()
    )
    if not prof:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation profile not found")

    version_ids = [
        row[0]
        for row in db.query(AcademicRegulationVersion.id)
        .filter(AcademicRegulationVersion.profile_id == profile_id)
        .all()
    ]
    if version_ids:
        ref_count = (
            db.query(Semester.id)
            .filter(Semester.regulation_version_id.in_(version_ids))
            .count()
        )
        if ref_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot delete regulation profile because its versions are assigned to {ref_count} semester(s).",
            )
    db.delete(prof)
    db.commit()


def assign_version_to_semester(
    db: Session, semester_id: int, regulation_version_id: Optional[int]
) -> SemesterOut:
    sem = resolve_semester(db, semester_id)
    ensure_semester_writable(sem)

    if regulation_version_id is not None:
        ver = (
            db.query(AcademicRegulationVersion)
            .filter(AcademicRegulationVersion.id == regulation_version_id)
            .first()
        )
        if not ver:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Academic regulation version {regulation_version_id} not found.",
            )

    sem.regulation_version_id = regulation_version_id
    sem.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(sem)
    return semester_to_out(db, sem)
