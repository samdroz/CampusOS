from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.schemas.regulations import (
    AcademicProfileImportPreviewOut,
    AcademicProfileRawImportRequest,
    AcademicRegulationProfileCreate,
    AcademicRegulationProfileOut,
    AcademicRegulationProfileUpdate,
    AcademicRegulationVersionCreate,
    AcademicRegulationVersionOut,
    AcademicRulesConfig,
    AssignSemesterRegulationRequest,
    GpaPreviewOut,
    GpaPreviewRequest,
    SharedAcademicProfilePackage,
)
from backend.app.schemas.schemas import SemesterOut
from backend.app.services.calculators.academic_rules import calculate_semester_gpa
from backend.app.services.profile_sharing_service import (
    commit_profile_import,
    export_regulation_profile_package,
    parse_and_preview_profile_import,
)
from backend.app.services.regulation_service import (
    assign_version_to_semester,
    create_profile,
    create_profile_version,
    delete_profile,
    delete_version,
    get_profile,
    list_profiles,
    lock_version,
    parse_rules_json,
    update_profile_metadata,
    update_version_rules,
)
from backend.app.models.models import AcademicRegulationVersion

router = APIRouter(prefix="/regulations", tags=["Academic Regulations"])


@router.get("", response_model=List[AcademicRegulationProfileOut])
def get_regulation_profiles(db: Session = Depends(get_db)):
    return list_profiles(db)


@router.post(
    "",
    response_model=AcademicRegulationProfileOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_protection)],
)
def create_regulation_profile(
    data: AcademicRegulationProfileCreate,
    db: Session = Depends(get_db),
):
    return create_profile(db, data)


@router.post(
    "/import/preview",
    response_model=AcademicProfileImportPreviewOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def preview_import_profile(
    req: AcademicProfileRawImportRequest,
    db: Session = Depends(get_db),
):
    return parse_and_preview_profile_import(db, req.payload)


@router.post(
    "/import",
    response_model=AcademicRegulationProfileOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_protection)],
)
def import_profile(
    req: AcademicProfileRawImportRequest,
    db: Session = Depends(get_db),
):
    return commit_profile_import(db, req)


@router.post(
    "/semesters/{semester_id}/assign",
    response_model=SemesterOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def assign_regulation_to_semester(
    semester_id: int,
    req: AssignSemesterRegulationRequest,
    db: Session = Depends(get_db),
):
    return assign_version_to_semester(db, semester_id, req.regulation_version_id)


@router.post(
    "/versions/{version_id}/preview-gpa",
    response_model=GpaPreviewOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def preview_gpa_with_version(
    version_id: int,
    req: GpaPreviewRequest,
    db: Session = Depends(get_db),
):
    ver = (
        db.query(AcademicRegulationVersion)
        .filter(AcademicRegulationVersion.id == version_id)
        .first()
    )
    if not ver:
        from fastapi import HTTPException

        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation version not found")
    rules: AcademicRulesConfig = parse_rules_json(ver.rules_json)
    return calculate_semester_gpa(rules, req)


@router.put(
    "/versions/{version_id}",
    response_model=AcademicRegulationVersionOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def update_regulation_version(
    version_id: int,
    data: AcademicRegulationVersionCreate,
    db: Session = Depends(get_db),
):
    return update_version_rules(db, version_id, data)


@router.post(
    "/versions/{version_id}/lock",
    response_model=AcademicRegulationVersionOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def lock_regulation_version(
    version_id: int,
    db: Session = Depends(get_db),
):
    return lock_version(db, version_id)


@router.delete(
    "/versions/{version_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf_protection)],
)
def remove_regulation_version(
    version_id: int,
    db: Session = Depends(get_db),
):
    delete_version(db, version_id)
    return None


@router.get("/{profile_id}", response_model=AcademicRegulationProfileOut)
def get_regulation_profile(profile_id: int, db: Session = Depends(get_db)):
    return get_profile(db, profile_id)


@router.put(
    "/{profile_id}",
    response_model=AcademicRegulationProfileOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def update_regulation_profile(
    profile_id: int,
    data: AcademicRegulationProfileUpdate,
    db: Session = Depends(get_db),
):
    return update_profile_metadata(db, profile_id, data)


@router.delete(
    "/{profile_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf_protection)],
)
def remove_regulation_profile(
    profile_id: int,
    db: Session = Depends(get_db),
):
    delete_profile(db, profile_id)
    return None


@router.post(
    "/{profile_id}/versions",
    response_model=AcademicRegulationVersionOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_protection)],
)
def create_regulation_version(
    profile_id: int,
    data: AcademicRegulationVersionCreate,
    db: Session = Depends(get_db),
):
    return create_profile_version(db, profile_id, data)


@router.get("/{profile_id}/export", response_model=SharedAcademicProfilePackage)
def export_regulation_profile(
    profile_id: int,
    version_id: Optional[int] = Query(None),
    include_semester_templates: bool = Query(False),
    include_notes: bool = Query(False),
    db: Session = Depends(get_db),
):
    return export_regulation_profile_package(
        db,
        profile_id=profile_id,
        version_id=version_id,
        include_semester_templates=include_semester_templates,
        include_notes=include_notes,
    )
