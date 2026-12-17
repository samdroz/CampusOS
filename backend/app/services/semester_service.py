from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional
import re
from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.models.models import (
    AcademicRegulationProfile,
    AcademicRegulationVersion,
    AssessmentComponent,
    AssessmentScheme,
    Assignment,
    AttendanceRecord,
    CalendarEvent,
    ClassSession,
    Exam,
    Note,
    PeriodTiming,
    Semester,
    SemesterAcademicRecord,
    SemesterScheduleDay,
    StudentProfile,
    Subject,
)
from backend.app.schemas.schemas import SemesterCreate, SemesterOut, SemesterUpdate
from backend.app.services.migration_service import create_sqlite_backup


def _derive_initial_semester_label(db: Session) -> tuple[str, int, Optional[str]]:
    profile = db.query(StudentProfile).first()
    if profile and profile.semester and profile.semester.strip():
        raw = profile.semester.strip()
        m = re.search(r"(\d+)", raw)
        num = int(m.group(1)) if m else 1
        num = max(1, min(num, 30))
        name = f"Semester {num}" if re.fullmatch(r"\d+", raw) else raw[:120]
        acad = profile.academic_year.strip() if profile.academic_year and profile.academic_year.strip() else None
        return name, num, acad
    acad = profile.academic_year.strip() if profile and profile.academic_year and profile.academic_year.strip() else None
    return "Semester 1", 1, acad


def get_active_semester(db: Session) -> Optional[Semester]:
    """Single authoritative lookup for the student's current active semester."""
    return db.query(Semester).filter(Semester.is_current == True).first()


def sync_profile_semester_compat(db: Session, active_semester: Optional[Semester]) -> None:
    """
    Keeps StudentProfile.semester / academic_year synchronized as compatibility metadata
    without treating StudentProfile as a competing source of truth.
    """
    profile = db.query(StudentProfile).first()
    if not profile:
        return
    if active_semester:
        profile.semester = active_semester.name[:20]
        if active_semester.academic_year:
            profile.academic_year = active_semester.academic_year[:20]
    else:
        profile.semester = ""
    profile.updated_at = datetime.utcnow()


def get_or_create_active_semester(db: Session) -> Semester:
    active = get_active_semester(db)
    if active:
        return active

    # If a non-archived semester already exists without is_current, promote the most recent one
    existing = (
        db.query(Semester)
        .filter(Semester.status != "archived")
        .order_by(Semester.semester_number.desc().nullslast(), Semester.id.desc())
        .first()
    )
    if existing:
        existing.is_current = True
        existing.status = "active"
        sync_profile_semester_compat(db, existing)
        db.flush()
        return existing

    name, num, acad = _derive_initial_semester_label(db)
    sem = Semester(
        name=name,
        semester_number=num,
        academic_year=acad,
        status="active",
        is_current=True,
    )
    db.add(sem)
    db.flush()
    sync_profile_semester_compat(db, sem)
    return sem


def resolve_semester(
    db: Session,
    semester_id: Optional[int] = None,
    create_if_missing: bool = False,
) -> Optional[Semester]:
    if semester_id is not None:
        sem = db.query(Semester).filter(Semester.id == semester_id).first()
        if not sem:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Semester {semester_id} not found",
            )
        return sem

    if create_if_missing:
        return get_or_create_active_semester(db)
    return get_active_semester(db)


def ensure_semester_writable(semester: Semester) -> None:
    if semester.status == "archived":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Semester '{semester.name}' is archived and read-only. Reopen it before making changes.",
        )


def ensure_subject_writable(db: Session, subject: Subject) -> Semester:
    sem = db.query(Semester).filter(Semester.id == subject.semester_id).first()
    if not sem:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Parent semester not found",
        )
    ensure_semester_writable(sem)
    return sem


def get_semester_counts(db: Session, semester_id: int) -> Dict[str, int]:
    subj_ids_subq = db.query(Subject.id).filter(Subject.semester_id == semester_id)
    subjects_count = db.query(func.count(Subject.id)).filter(Subject.semester_id == semester_id).scalar() or 0
    assignments_count = (
        db.query(func.count(Assignment.id)).filter(Assignment.subject_id.in_(subj_ids_subq)).scalar() or 0
    )
    exams_count = (
        db.query(func.count(Exam.id)).filter(Exam.subject_id.in_(subj_ids_subq)).scalar() or 0
    )
    attendance_count = (
        db.query(func.count(AttendanceRecord.id)).filter(AttendanceRecord.subject_id.in_(subj_ids_subq)).scalar() or 0
    )
    notes_count = db.query(func.count(Note.id)).filter(Note.semester_id == semester_id).scalar() or 0
    calendar_events_count = db.query(func.count(CalendarEvent.id)).filter(CalendarEvent.semester_id == semester_id).scalar() or 0
    return {
        "subjects_count": int(subjects_count),
        "assignments_count": int(assignments_count),
        "exams_count": int(exams_count),
        "attendance_count": int(attendance_count),
        "notes_count": int(notes_count),
        "calendar_events_count": int(calendar_events_count),
    }


def _validate_regulation_version(db: Session, regulation_version_id: Optional[int]) -> Optional[AcademicRegulationVersion]:
    if regulation_version_id is None:
        return None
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
    return ver


def semester_to_out(db: Session, sem: Semester) -> SemesterOut:
    counts = get_semester_counts(db, sem.id)
    reg_profile_name: Optional[str] = None
    reg_ver_label: Optional[str] = None
    if sem.regulation_version_id:
        ver = (
            db.query(AcademicRegulationVersion)
            .filter(AcademicRegulationVersion.id == sem.regulation_version_id)
            .first()
        )
        if ver:
            reg_ver_label = ver.version_label or f"v{ver.version_number}"
            prof = (
                db.query(AcademicRegulationProfile)
                .filter(AcademicRegulationProfile.id == ver.profile_id)
                .first()
            )
            if prof:
                reg_profile_name = prof.name
    return SemesterOut(
        id=sem.id,
        name=sem.name,
        semester_number=sem.semester_number,
        academic_year=sem.academic_year,
        start_date=sem.start_date,
        end_date=sem.end_date,
        status=sem.status,
        is_current=bool(sem.is_current),
        is_legacy_migrated=bool(sem.is_legacy_migrated),
        is_historical_only=bool(sem.is_historical_only),
        official_gpa=sem.official_gpa,
        official_credits=sem.official_credits,
        regulation_version_id=sem.regulation_version_id,
        regulation_profile_name=reg_profile_name,
        regulation_version_label=reg_ver_label,
        notes=sem.notes,
        archived_at=sem.archived_at,
        created_at=sem.created_at,
        updated_at=sem.updated_at,
        **counts,
    )


def list_semesters(db: Session) -> List[SemesterOut]:
    sems = (
        db.query(Semester)
        .order_by(
            Semester.is_current.desc(),
            Semester.semester_number.desc().nullslast(),
            Semester.id.desc(),
        )
        .all()
    )
    return [semester_to_out(db, s) for s in sems]


def _sync_semester_official_record(
    db: Session,
    semester_id: int,
    official_gpa: Optional[float],
    official_credits: Optional[float],
    is_historical_only: bool,
) -> None:
    """Keeps SemesterAcademicRecord as the single persisted source of truth for official semester GPA & credits."""
    rec = (
        db.query(SemesterAcademicRecord)
        .filter(SemesterAcademicRecord.semester_id == semester_id)
        .first()
    )
    if official_gpa is None and official_credits is None and not is_historical_only and rec is None:
        return
    if rec is None:
        rec = SemesterAcademicRecord(
            semester_id=semester_id,
            official_gpa=official_gpa,
            official_earned_credits=official_credits,
            is_official_confirmed=bool(official_gpa is not None or official_credits is not None),
            is_historical_rounded=bool(official_gpa is not None),
        )
        db.add(rec)
    else:
        rec.official_gpa = official_gpa
        rec.official_earned_credits = official_credits
        rec.is_official_confirmed = bool(official_gpa is not None or official_credits is not None or rec.official_cgpa is not None)
        if official_gpa is not None:
            rec.is_historical_rounded = True
        rec.updated_at = datetime.utcnow()


def get_semester_rollover_preview(db: Session, semester_id: int) -> dict:
    source_sem = db.query(Semester).filter(Semester.id == semester_id).first()
    if not source_sem:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source semester {semester_id} not found",
        )

    reg_profile_name = None
    reg_version_label = None
    if source_sem.regulation_version_id is not None:
        ver = (
            db.query(AcademicRegulationVersion)
            .filter(AcademicRegulationVersion.id == source_sem.regulation_version_id)
            .first()
        )
        if ver:
            reg_version_label = ver.version_label
            prof = (
                db.query(AcademicRegulationProfile)
                .filter(AcademicRegulationProfile.id == ver.profile_id)
                .first()
            )
            if prof:
                reg_profile_name = prof.name

    subjects = (
        db.query(Subject)
        .filter(Subject.semester_id == source_sem.id)
        .order_by(Subject.id.asc())
        .all()
    )
    subject_ids = [s.id for s in subjects]
    sessions_count = (
        db.query(func.count(ClassSession.id))
        .filter(ClassSession.subject_id.in_(subject_ids))
        .scalar()
        or 0
        if subject_ids
        else 0
    )
    timings_count = (
        db.query(func.count(PeriodTiming.id))
        .filter(PeriodTiming.semester_id == source_sem.id)
        .scalar()
        or 0
    )
    schemes = (
        db.query(AssessmentScheme)
        .filter(AssessmentScheme.semester_id == source_sem.id)
        .all()
    )
    subject_specific_count = sum(1 for s in schemes if s.subject_id is not None)

    return {
        "source_semester_id": source_sem.id,
        "source_semester_name": source_sem.name,
        "regulation_version_id": source_sem.regulation_version_id,
        "regulation_profile_name": reg_profile_name,
        "regulation_version_label": reg_version_label,
        "subjects": [
            {
                "id": s.id,
                "name": s.name,
                "code": s.code,
                "credits": float(s.credits),
                "category": s.category or "core",
                "subject_type": s.subject_type or "theory",
            }
            for s in subjects
        ],
        "subjects_count": len(subjects),
        "timetable_sessions_count": int(sessions_count),
        "period_timings_count": int(timings_count),
        "assessment_schemes_count": len(schemes),
        "subject_specific_schemes_count": int(subject_specific_count),
    }


def create_semester(db: Session, data: SemesterCreate) -> Semester:
    if data.status == "archived" and data.set_as_current:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An archived semester cannot be set as the current active semester.",
        )

    source_sem: Optional[Semester] = None
    if data.copy_from_semester_id is not None:
        source_sem = db.query(Semester).filter(Semester.id == data.copy_from_semester_id).first()
        if not source_sem:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Source semester {data.copy_from_semester_id} not found for copying",
            )
        if data.copy_timetable and data.copy_subject_ids is not None and len(data.copy_subject_ids) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot copy timetable without copying subjects.",
            )

    effective_reg_version_id = (
        data.regulation_version_id
        if data.regulation_version_id is not None
        else (source_sem.regulation_version_id if source_sem else None)
    )
    if effective_reg_version_id is not None:
        _validate_regulation_version(db, effective_reg_version_id)

    try:
        existing_current = get_active_semester(db)
        should_be_current = data.set_as_current or (existing_current is None and data.status == "active")

        if should_be_current:
            db.query(Semester).filter(Semester.is_current == True).update({"is_current": False})
            db.flush()

        sem = Semester(
            name=data.name.strip(),
            semester_number=data.semester_number,
            academic_year=data.academic_year.strip() if data.academic_year else None,
            start_date=data.start_date,
            end_date=data.end_date,
            status=data.status,
            is_current=should_be_current,
            is_historical_only=data.is_historical_only,
            regulation_version_id=effective_reg_version_id,
            notes=data.notes,
            archived_at=datetime.utcnow() if data.status == "archived" else None,
        )
        if sem.status == "archived" and sem.regulation_version_id is not None:
            ver = _validate_regulation_version(db, sem.regulation_version_id)
            if ver:
                ver.is_locked = True
        db.add(sem)
        db.flush()
        _sync_semester_official_record(
            db,
            sem.id,
            data.official_gpa,
            data.official_credits,
            data.is_historical_only,
        )

        # Selective rollover copying: subject definitions, assessment setup, and optionally timetable/schedule.
        # Never copies attendance, marks, grade attempts, official GPA/CGPA, exams, assignments, or notes.
        if source_sem is not None:
            subj_query = db.query(Subject).filter(Subject.semester_id == source_sem.id)
            if data.copy_subject_ids is not None:
                if len(data.copy_subject_ids) == 0:
                    source_subjects = []
                else:
                    subj_query = subj_query.filter(Subject.id.in_(data.copy_subject_ids))
                    source_subjects = subj_query.all()
            else:
                source_subjects = subj_query.all()

            old_to_new_subj: Dict[int, int] = {}
            for src in source_subjects:
                cloned = Subject(
                    semester_id=sem.id,
                    name=src.name,
                    code=src.code,
                    short_name=src.short_name,
                    subject_type=src.subject_type,
                    description=src.description,
                    color=src.color,
                    instructor=src.instructor,
                    credits=src.credits,
                    category=src.category,
                    rule_override_json=src.rule_override_json,
                    attendance_target_override=src.attendance_target_override,
                )
                db.add(cloned)
                db.flush()
                old_to_new_subj[src.id] = cloned.id

            if data.copy_assessments:
                src_schemes = (
                    db.query(AssessmentScheme)
                    .filter(AssessmentScheme.semester_id == source_sem.id)
                    .all()
                )
                for src_scheme in src_schemes:
                    mapped_subject_id: Optional[int] = None
                    if src_scheme.subject_id is not None:
                        if src_scheme.subject_id not in old_to_new_subj:
                            continue
                        mapped_subject_id = old_to_new_subj[src_scheme.subject_id]

                    copied_scheme = AssessmentScheme(
                        semester_id=sem.id,
                        subject_category=src_scheme.subject_category,
                        subject_id=mapped_subject_id,
                        calculation_method=src_scheme.calculation_method,
                        best_n_count=src_scheme.best_n_count,
                        final_max_marks=src_scheme.final_max_marks,
                        rounding_mode=src_scheme.rounding_mode,
                        min_passing_marks=src_scheme.min_passing_marks,
                        manual_final_only=src_scheme.manual_final_only,
                    )
                    db.add(copied_scheme)
                    db.flush()

                    src_components = (
                        db.query(AssessmentComponent)
                        .filter(AssessmentComponent.scheme_id == src_scheme.id)
                        .order_by(AssessmentComponent.sort_order.asc(), AssessmentComponent.id.asc())
                        .all()
                    )
                    for comp in src_components:
                        db.add(
                            AssessmentComponent(
                                scheme_id=copied_scheme.id,
                                name=comp.name,
                                component_type=comp.component_type,
                                max_marks=comp.max_marks,
                                weight=comp.weight,
                                is_required=comp.is_required,
                                is_included=comp.is_included,
                                is_enabled=comp.is_enabled,
                                is_archived=comp.is_archived,
                                sort_order=comp.sort_order,
                            )
                        )

            if data.copy_timetable:
                if not old_to_new_subj:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Cannot copy timetable without copying subjects.",
                    )
                src_sessions = (
                    db.query(ClassSession)
                    .filter(ClassSession.subject_id.in_(list(old_to_new_subj.keys())))
                    .all()
                )
                for sess in src_sessions:
                    db.add(
                        ClassSession(
                            subject_id=old_to_new_subj[sess.subject_id],
                            day_of_week=sess.day_of_week,
                            start_time=sess.start_time,
                            end_time=sess.end_time,
                            room=sess.room,
                            instructor=sess.instructor,
                            session_type=sess.session_type,
                        )
                    )

                src_timings = (
                    db.query(PeriodTiming)
                    .filter(PeriodTiming.semester_id == source_sem.id)
                    .order_by(PeriodTiming.sort_order.asc(), PeriodTiming.id.asc())
                    .all()
                )
                for t in src_timings:
                    db.add(
                        PeriodTiming(
                            semester_id=sem.id,
                            day_of_week=t.day_of_week,
                            label=t.label,
                            start_time=t.start_time,
                            end_time=t.end_time,
                            kind=t.kind,
                            sort_order=t.sort_order,
                        )
                    )

                src_days = (
                    db.query(SemesterScheduleDay)
                    .filter(SemesterScheduleDay.semester_id == source_sem.id)
                    .all()
                )
                for d in src_days:
                    db.add(
                        SemesterScheduleDay(
                            semester_id=sem.id,
                            day_of_week=d.day_of_week,
                            is_non_teaching=d.is_non_teaching,
                        )
                    )

        if should_be_current:
            sync_profile_semester_compat(db, sem)

        db.commit()
        db.refresh(sem)
        return sem
    except Exception:
        db.rollback()
        raise


def update_semester(db: Session, semester_id: int, data: SemesterUpdate) -> Semester:
    sem = resolve_semester(db, semester_id)
    ensure_semester_writable(sem)

    new_start = data.start_date if data.start_date is not None else sem.start_date
    new_end = data.end_date if data.end_date is not None else sem.end_date
    if new_start and new_end and new_end < new_start:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Semester end_date must be on or after start_date",
        )

    update_data = data.model_dump(exclude_unset=True)
    if "regulation_version_id" in update_data:
        _validate_regulation_version(db, update_data["regulation_version_id"])

    has_official_gpa = "official_gpa" in update_data
    has_official_credits = "official_credits" in update_data
    new_official_gpa = update_data.pop("official_gpa", sem.official_gpa)
    new_official_credits = update_data.pop("official_credits", sem.official_credits)

    for field, value in update_data.items():
        if field == "academic_year" and isinstance(value, str):
            value = value.strip() or None
        setattr(sem, field, value)

    if has_official_gpa or has_official_credits or "is_historical_only" in update_data:
        _sync_semester_official_record(
            db,
            sem.id,
            new_official_gpa,
            new_official_credits,
            bool(sem.is_historical_only),
        )

    sem.updated_at = datetime.utcnow()
    if sem.is_current:
        sync_profile_semester_compat(db, sem)

    db.commit()
    db.refresh(sem)
    return sem


def activate_semester(db: Session, semester_id: int) -> Semester:
    sem = resolve_semester(db, semester_id)
    if sem.status == "archived":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Semester '{sem.name}' is archived. Reopen it before setting it as active.",
        )

    db.query(Semester).filter(Semester.is_current == True, Semester.id != sem.id).update({"is_current": False})
    db.flush()

    sem.is_current = True
    sem.status = "active"
    sem.updated_at = datetime.utcnow()
    sync_profile_semester_compat(db, sem)
    db.commit()
    db.refresh(sem)
    return sem


def archive_semester(db: Session, semester_id: int) -> Semester:
    sem = resolve_semester(db, semester_id)
    if sem.status == "archived":
        return sem

    was_current = bool(sem.is_current)
    sem.status = "archived"
    sem.is_current = False
    sem.archived_at = datetime.utcnow()
    sem.updated_at = datetime.utcnow()

    if was_current:
        sync_profile_semester_compat(db, None)

    # Lock referenced regulation version once a semester using it becomes archived
    if sem.regulation_version_id:
        ver = (
            db.query(AcademicRegulationVersion)
            .filter(AcademicRegulationVersion.id == sem.regulation_version_id)
            .first()
        )
        if ver:
            ver.is_locked = True

    db.commit()
    db.refresh(sem)
    return sem


def reopen_semester(db: Session, semester_id: int, set_as_current: bool = False) -> Semester:
    sem = resolve_semester(db, semester_id)
    if sem.status != "archived":
        return sem

    sem.status = "active"
    sem.archived_at = None
    sem.updated_at = datetime.utcnow()

    if set_as_current:
        db.query(Semester).filter(Semester.is_current == True, Semester.id != sem.id).update({"is_current": False})
        db.flush()
        sem.is_current = True
        sync_profile_semester_compat(db, sem)

    db.commit()
    db.refresh(sem)
    return sem


def delete_semester(db: Session, semester_id: int, confirm: bool) -> Optional[str]:
    if not confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Deleting a semester requires explicit confirmation ({'confirm': true}).",
        )

    sem = resolve_semester(db, semester_id)
    ensure_semester_writable(sem)

    if sem.is_current:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete active semester '{sem.name}'. Activate another semester first.",
        )

    counts = get_semester_counts(db, sem.id)
    has_records = any(v > 0 for v in counts.values())
    backup_path_str: Optional[str] = None

    if has_records:
        # Create a consistent pre-delete SQLite backup for file-backed DBs; abort if backup fails.
        bind = db.get_bind()
        db_name = getattr(getattr(bind, "url", None), "database", None)
        if db_name and db_name != ":memory:":
            db_path = Path(db_name).resolve()
            if not db_path.exists():
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail=f"Aborting semester deletion: database file missing for mandatory pre-delete backup ({db_path}).",
                )
            backup_dir = db_path.parent / "backups" / "pre_delete"
            try:
                backup_file = create_sqlite_backup(
                    db_path,
                    backup_dir=backup_dir,
                    prefix=f"campusos_pre_delete_sem_{sem.id}",
                )
                if not backup_file.exists():
                    raise RuntimeError(f"Backup file not created at {backup_file}")
                backup_path_str = str(backup_file)
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail=f"Aborting semester deletion: mandatory pre-delete backup failed ({exc}).",
                ) from exc

    db.delete(sem)
    db.commit()
    return backup_path_str
