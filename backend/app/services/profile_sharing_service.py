import json
import re
from datetime import datetime
from typing import List, Optional
from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from backend.app.models.models import (
    AcademicRegulationProfile,
    AcademicRegulationVersion,
    Semester,
    StudentProfile,
    Subject,
)
from backend.app.schemas.regulations import (
    ACADEMIC_PROFILE_SCHEMA_VERSION,
    AcademicProfileImportPreviewOut,
    AcademicProfileRawImportRequest,
    AcademicRegulationProfileOut,
    SharedAcademicProfilePackage,
    SharedProfileMetadata,
    SharedSemesterTemplate,
    SharedSubjectTemplate,
    AcademicRulesConfig,
)
from backend.app.services.regulation_service import parse_rules_json, profile_to_out

MAX_PROFILE_IMPORT_BYTES = 1_048_576  # 1 MiB strict offline sharing file limit
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")


def _scrub_free_text_pii(db: Session, text: Optional[str]) -> Optional[str]:
    """Removes emails and personal StudentProfile identifiers from free-text fields before export."""
    if text is None:
        return None
    cleaned = _EMAIL_RE.sub("[REDACTED]", text)
    student = db.query(StudentProfile).first()
    if student:
        for val in (
            student.full_name,
            student.preferred_name,
            student.email,
            student.roll_number,
            student.register_number,
        ):
            if val and len(val.strip()) >= 3:
                pattern = re.compile(re.escape(val.strip()), re.IGNORECASE)
                cleaned = pattern.sub("[REDACTED]", cleaned)
    return cleaned


def export_regulation_profile_package(
    db: Session,
    profile_id: int,
    version_id: Optional[int] = None,
    include_semester_templates: bool = False,
    include_notes: bool = False,
) -> SharedAcademicProfilePackage:
    """
    Exports an offline shareable JSON academic profile package using a strict allowlist.
    Excludes personal free-text notes/descriptions by default unless include_notes=True.
    """
    prof = (
        db.query(AcademicRegulationProfile)
        .filter(AcademicRegulationProfile.id == profile_id)
        .first()
    )
    if not prof:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation profile not found")

    query = db.query(AcademicRegulationVersion).filter(AcademicRegulationVersion.profile_id == prof.id)
    if version_id is not None:
        ver = query.filter(AcademicRegulationVersion.id == version_id).first()
    else:
        ver = query.order_by(AcademicRegulationVersion.version_number.desc()).first()

    if not ver:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regulation version not found")

    rules = parse_rules_json(ver.rules_json)

    templates: List[SharedSemesterTemplate] = []
    if include_semester_templates:
        # Export only course structure (code, name, credits, category) for semesters assigned this version
        # or sibling versions of this profile — strictly omitting instructor, marks, notes, and PII.
        ver_ids = [
            row[0]
            for row in db.query(AcademicRegulationVersion.id)
            .filter(AcademicRegulationVersion.profile_id == prof.id)
            .all()
        ]
        sems = (
            db.query(Semester)
            .filter(Semester.regulation_version_id.in_(ver_ids))
            .order_by(Semester.semester_number.asc().nullslast(), Semester.id.asc())
            .all()
        )
        for sem in sems:
            subjs = (
                db.query(Subject)
                .filter(Subject.semester_id == sem.id)
                .order_by(Subject.code.asc())
                .all()
            )
            if not subjs:
                continue
            templates.append(
                SharedSemesterTemplate(
                    semester_number=sem.semester_number,
                    label=_scrub_free_text_pii(db, sem.name) or sem.name,
                    subjects=[
                        SharedSubjectTemplate(
                            code=s.code,
                            name=_scrub_free_text_pii(db, s.name) or s.name,
                            credits=float(s.credits),
                            category=s.category or "theory",
                        )
                        for s in subjs
                    ],
                )
            )

    return SharedAcademicProfilePackage(
        schema_version=ACADEMIC_PROFILE_SCHEMA_VERSION,
        exported_at=datetime.utcnow().isoformat(),
        version_label=ver.version_label or f"v{ver.version_number}.0",
        notes=_scrub_free_text_pii(db, ver.notes) if include_notes else None,
        profile=SharedProfileMetadata(
            name=prof.name,
            code=prof.code,
            institution=prof.institution,
            university=prof.university,
            degree=prof.degree,
            programme=prof.programme,
            department=prof.department,
            regulation_year=prof.regulation_year,
            mode=prof.mode,  # type: ignore[arg-type]
            description=_scrub_free_text_pii(db, prof.description) if include_notes else None,
        ),
        rules=rules,
        semester_templates=templates,
    )


def _find_matching_profile(
    db: Session, meta: SharedProfileMetadata
) -> Optional[AcademicRegulationProfile]:
    query = db.query(AcademicRegulationProfile).filter(
        AcademicRegulationProfile.name == meta.name.strip()
    )
    if meta.institution and meta.institution.strip():
        match = query.filter(
            AcademicRegulationProfile.institution == meta.institution.strip()
        ).first()
        if match:
            return match
    return query.first()


def _build_warnings(pkg: SharedAcademicProfilePackage) -> List[str]:
    warnings: List[str] = []
    if pkg.rules.graduation_credits_required is None:
        warnings.append(
            "Graduation credits requirement is not specified; degree completion % will remain uncomputed until configured."
        )
    if pkg.profile.mode == "advanced" and len(pkg.rules.grading_scale.grade_mappings) == 0:
        warnings.append(
            "Advanced mode profile has no grade mappings configured yet."
        )
    return warnings


def parse_and_preview_profile_import(
    db: Session, raw_payload: str
) -> AcademicProfileImportPreviewOut:
    raw_bytes = raw_payload.encode("utf-8", errors="replace")
    if len(raw_bytes) > MAX_PROFILE_IMPORT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_ENTITY_TOO_LARGE,
            detail=f"Imported profile exceeds maximum allowed size ({MAX_PROFILE_IMPORT_BYTES} bytes).",
        )

    try:
        parsed = json.loads(raw_payload)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid JSON syntax in academic profile: {exc}",
        ) from exc

    if not isinstance(parsed, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Academic profile file must contain a JSON object at top level.",
        )

    schema_ver = parsed.get("schema_version")
    if schema_ver != ACADEMIC_PROFILE_SCHEMA_VERSION:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Unsupported academic profile schema_version '{schema_ver}'. "
                f"Supported version: '{ACADEMIC_PROFILE_SCHEMA_VERSION}'."
            ),
        )

    try:
        pkg = SharedAcademicProfilePackage.model_validate(parsed)
    except ValidationError as exc:
        err_msgs = [f"{'.'.join(str(x) for x in e['loc'])}: {e['msg']}" for e in exc.errors()]
        return AcademicProfileImportPreviewOut(
            valid=False,
            schema_version=str(schema_ver),
            profile=SharedProfileMetadata(name=str(parsed.get("profile", {}).get("name") or "Invalid Profile")),
            rules=AcademicRulesConfig(),
            warnings=[],
            errors=err_msgs,
        )

    existing = _find_matching_profile(db, pkg.profile)
    warnings = _build_warnings(pkg)
    if existing:
        warnings.append(
            f"A local profile named '{existing.name}' already exists (id={existing.id}). Choose how to import."
        )

    return AcademicProfileImportPreviewOut(
        valid=True,
        schema_version=pkg.schema_version,
        profile=pkg.profile,
        version_label=pkg.version_label,
        rules=pkg.rules,
        semester_templates=pkg.semester_templates,
        existing_profile_id=existing.id if existing else None,
        existing_profile_name=existing.name if existing else None,
        warnings=warnings,
        errors=[],
    )


def commit_profile_import(
    db: Session, req: AcademicProfileRawImportRequest
) -> AcademicRegulationProfileOut:
    preview = parse_and_preview_profile_import(db, req.payload)
    if not preview.valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Profile validation failed: {'; '.join(preview.errors)}",
        )

    pkg = SharedAcademicProfilePackage.model_validate(json.loads(req.payload))
    existing = _find_matching_profile(db, pkg.profile)

    try:
        if existing and req.conflict_strategy == "reject":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Regulation profile '{existing.name}' already exists.",
            )

        if existing and req.conflict_strategy == "new_version":
            latest = (
                db.query(AcademicRegulationVersion)
                .filter(AcademicRegulationVersion.profile_id == existing.id)
                .order_by(AcademicRegulationVersion.version_number.desc())
                .first()
            )
            next_num = (latest.version_number + 1) if latest else 1
            ver = AcademicRegulationVersion(
                profile_id=existing.id,
                version_number=next_num,
                version_label=(pkg.version_label or f"v{next_num}.0").strip(),
                is_locked=False,
                rules_json=pkg.rules.model_dump_json(),
                notes=pkg.notes or "Imported offline profile update",
            )
            existing.mode = pkg.profile.mode
            existing.updated_at = datetime.utcnow()
            db.add(ver)
            db.commit()
            db.refresh(existing)
            return profile_to_out(db, existing)

        # Default or create_new: create a new standalone regulation profile without modifying any existing records
        base_name = pkg.profile.name.strip()
        final_name = base_name
        if existing:
            suffix = 2
            while (
                db.query(AcademicRegulationProfile.id)
                .filter(AcademicRegulationProfile.name == f"{base_name} ({suffix})")
                .first()
                is not None
            ):
                suffix += 1
            final_name = f"{base_name} ({suffix})"

        prof = AcademicRegulationProfile(
            name=final_name,
            code=pkg.profile.code,
            institution=pkg.profile.institution,
            university=pkg.profile.university,
            degree=pkg.profile.degree,
            programme=pkg.profile.programme,
            department=pkg.profile.department,
            regulation_year=pkg.profile.regulation_year,
            mode=pkg.profile.mode,
            description=pkg.profile.description,
            is_archived=False,
        )
        db.add(prof)
        db.flush()

        ver = AcademicRegulationVersion(
            profile_id=prof.id,
            version_number=1,
            version_label=(pkg.version_label or "v1.0").strip(),
            is_locked=False,
            rules_json=pkg.rules.model_dump_json(),
            notes=pkg.notes,
        )
        db.add(ver)
        db.commit()
        db.refresh(prof)
        return profile_to_out(db, prof)
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to import academic regulation profile: {exc}",
        ) from exc
