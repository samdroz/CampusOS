from fastapi import APIRouter, Depends, HTTPException, status, Body, Request
from sqlalchemy.orm import Session
from typing import Dict, Any, Optional
from datetime import datetime
import base64
import re
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import (
    AcademicRegulationProfile, AcademicRegulationVersion,
    CalendarEvent, InternalAssessment, SemesterAcademicRecord, SubjectResult,
    StudentProfile, Setting, Semester, Subject, ClassSession, Assignment, Exam, AttendanceRecord, Note
)
from backend.app.schemas.schemas import (
    StudentProfileOut, StudentProfileUpdate, OnboardingPayload
)
from backend.app.services.semester_service import (
    ensure_semester_writable,
    get_active_semester,
    sync_profile_semester_compat,
)

router = APIRouter(prefix="/profile", tags=["Student Profile"])


def profile_to_out(db: Session, profile: StudentProfile) -> StudentProfileOut:
    active_sem = get_active_semester(db)
    return StudentProfileOut(
        id=profile.id,
        full_name=profile.full_name,
        preferred_name=profile.preferred_name,
        roll_number=profile.roll_number,
        register_number=profile.register_number,
        email=profile.email,
        institution=profile.institution,
        degree=profile.degree,
        department=profile.department,
        admission_year=profile.admission_year,
        academic_year=profile.academic_year,
        semester=active_sem.name[:20] if active_sem else profile.semester,
        university=profile.university,
        total_semesters=profile.total_semesters,
        attendance_target=profile.attendance_target,
        onboarding_completed=profile.onboarding_completed,
        avatar_mode=getattr(profile, "avatar_mode", None) or "initials",
        avatar_id=getattr(profile, "avatar_id", None),
        avatar_initials_color=getattr(profile, "avatar_initials_color", None) or "#2F3A8F",
        avatar_image_data=getattr(profile, "avatar_image_data", None),
        active_semester_id=active_sem.id if active_sem else None,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


def get_or_create_profile(db: Session) -> StudentProfile:
    profile = db.query(StudentProfile).first()
    if not profile:
        profile = StudentProfile(
            full_name="",
            preferred_name="",
            roll_number="",
            register_number="",
            email="",
            institution="",
            degree="",
            department="",
            admission_year="",
            academic_year="",
            semester="",
            university="",
            total_semesters=None,
            attendance_target=75.0,
            onboarding_completed=False,
            avatar_mode="initials",
            avatar_id=None,
            avatar_initials_color="#2F3A8F",
            avatar_image_data=None,
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def sync_settings_from_profile(db: Session, profile: StudentProfile):
    display_name = profile.preferred_name.strip() if profile.preferred_name and profile.preferred_name.strip() else profile.full_name.strip()
    if display_name:
        st = db.query(Setting).filter(Setting.key == "student_name").first()
        if st:
            st.value = display_name
        else:
            db.add(Setting(key="student_name", value=display_name))

    stu_id = profile.roll_number or profile.register_number or ""
    if stu_id:
        st = db.query(Setting).filter(Setting.key == "student_id").first()
        if st:
            st.value = stu_id
        else:
            db.add(Setting(key="student_id", value=stu_id))

    major = profile.department or profile.degree or ""
    if major:
        st = db.query(Setting).filter(Setting.key == "major").first()
        if st:
            st.value = major
        else:
            db.add(Setting(key="major", value=major))

    if profile.attendance_target:
        st = db.query(Setting).filter(Setting.key == "attendance_threshold").first()
        if st:
            st.value = str(profile.attendance_target)
        else:
            db.add(Setting(key="attendance_threshold", value=str(profile.attendance_target)))

    st = db.query(Setting).filter(Setting.key == "onboarding_completed").first()
    val = "true" if profile.onboarding_completed else "false"
    if st:
        st.value = val
    else:
        db.add(Setting(key="onboarding_completed", value=val))

    db.commit()


@router.get("", response_model=StudentProfileOut)
def get_profile(db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)

    try:
        from backend.app.main import write_onboarding_debug_log
        write_onboarding_debug_log(
            "BACKEND_GET_PROFILE",
            "Serving GET /api/profile",
            {
                "profile_id": profile.id,
                "full_name_blank": not bool(profile.full_name and profile.full_name.strip()),
                "onboarding_completed": bool(profile.onboarding_completed),
                "preferred_name_set": bool(profile.preferred_name and profile.preferred_name.strip()),
            }
        )
    except Exception:
        pass

    return profile_to_out(db, profile)


@router.put("", response_model=StudentProfileOut, dependencies=[Depends(verify_csrf_protection)])
def update_profile(updates: StudentProfileUpdate, db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)
    update_data = updates.model_dump(exclude_unset=True)

    if "full_name" in update_data and update_data["full_name"] is not None:
        clean_name = update_data["full_name"].strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Full name cannot be blank."
            )
        profile.full_name = clean_name

    for field, value in update_data.items():
        if field != "full_name":
            setattr(profile, field, value)

    profile.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(profile)

    sync_settings_from_profile(db, profile)
    return profile_to_out(db, profile)


MAX_AVATAR_BYTES = 5 * 1024 * 1024
DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$")


def _validate_avatar_data_url(data_url: str) -> str:
    if not data_url or not isinstance(data_url, str):
        raise HTTPException(status_code=400, detail="Avatar image data is required.")
    m = DATA_URL_RE.match(data_url.strip())
    if not m:
        raise HTTPException(
            status_code=400,
            detail="Invalid image format. Only PNG, JPEG, and WebP data URLs are supported.",
        )
    fmt, b64_payload = m.group(1), m.group(2)
    try:
        raw = base64.b64decode(b64_payload, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Corrupted base64 image payload.")
    if len(raw) == 0 or len(raw) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=400, detail="Avatar image must be 5 MB or smaller.")
    # Verify actual image magic bytes, not just MIME/extension
    if fmt == "png" and not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(status_code=400, detail="File content does not match PNG header.")
    if fmt == "jpeg" and not raw.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=400, detail="File content does not match JPEG header.")
    if fmt == "webp" and not (len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"):
        raise HTTPException(status_code=400, detail="File content does not match WebP header.")
    return data_url.strip()


@router.put("/avatar", response_model=StudentProfileOut, dependencies=[Depends(verify_csrf_protection)])
def update_profile_avatar(payload: Dict[str, Any] = Body(...), db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)
    mode = str(payload.get("avatar_mode") or "initials").strip().lower()
    if mode not in ("initials", "builtin", "upload"):
        raise HTTPException(status_code=400, detail="avatar_mode must be 'initials', 'builtin', or 'upload'.")

    if mode == "builtin":
        avatar_id = str(payload.get("avatar_id") or "").strip()
        if not avatar_id:
            raise HTTPException(status_code=400, detail="avatar_id is required when avatar_mode is 'builtin'.")
        profile.avatar_mode = "builtin"
        profile.avatar_id = avatar_id
        # Clean up unused uploaded photo data when switching away from upload
        profile.avatar_image_data = None
    elif mode == "upload":
        image_data = _validate_avatar_data_url(payload.get("avatar_image_data") or "")
        profile.avatar_mode = "upload"
        profile.avatar_id = None
        profile.avatar_image_data = image_data
    else:
        color = str(payload.get("avatar_initials_color") or profile.avatar_initials_color or "#2F3A8F").strip()
        if not re.match(r"^#[0-9A-Fa-f]{6}$", color):
            raise HTTPException(status_code=400, detail="avatar_initials_color must be a 6-digit hex color.")
        profile.avatar_mode = "initials"
        profile.avatar_id = None
        profile.avatar_initials_color = color
        profile.avatar_image_data = None

    if "avatar_initials_color" in payload and payload["avatar_initials_color"]:
        c = str(payload["avatar_initials_color"]).strip()
        if re.match(r"^#[0-9A-Fa-f]{6}$", c):
            profile.avatar_initials_color = c

    profile.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(profile)
    return profile_to_out(db, profile)


@router.delete("/avatar", response_model=StudentProfileOut, dependencies=[Depends(verify_csrf_protection)])
def reset_profile_avatar(db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)
    profile.avatar_mode = "initials"
    profile.avatar_id = None
    profile.avatar_image_data = None
    profile.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(profile)
    return profile_to_out(db, profile)


def _resolve_or_create_onboarding_semester(db: Session, raw_semester: Optional[str], academic_year: Optional[str]) -> Semester:
    active_sem = get_active_semester(db)
    if active_sem:
        ensure_semester_writable(active_sem)
        return active_sem

    if raw_semester and raw_semester.strip():
        cleaned = raw_semester.strip()
        m = re.search(r"(\d+)", cleaned)
        num = int(m.group(1)) if m else 1
        num = max(1, min(num, 30))
        sem_name = f"Semester {num}" if re.fullmatch(r"\d+", cleaned) else cleaned[:120]
    else:
        sem_name = "Semester 1"
        num = 1

    sem = Semester(
        name=sem_name,
        semester_number=num,
        academic_year=academic_year.strip() if academic_year and academic_year.strip() else None,
        status="active",
        is_current=True,
    )
    db.add(sem)
    db.flush()
    return sem


@router.post("/onboarding", response_model=Dict[str, Any], dependencies=[Depends(verify_csrf_protection)])
def complete_onboarding(payload: OnboardingPayload, db: Session = Depends(get_db)):
    try:
        profile_data = payload.profile
        profile = get_or_create_profile(db)

        profile.full_name = profile_data.full_name.strip()
        profile.preferred_name = profile_data.preferred_name
        profile.roll_number = profile_data.roll_number
        profile.register_number = profile_data.register_number
        profile.email = profile_data.email
        profile.institution = profile_data.institution
        profile.degree = profile_data.degree
        profile.department = profile_data.department
        profile.admission_year = profile_data.admission_year
        profile.academic_year = profile_data.academic_year
        profile.semester = profile_data.semester
        profile.university = profile_data.university
        profile.total_semesters = profile_data.total_semesters
        profile.attendance_target = profile_data.attendance_target
        profile.onboarding_completed = True
        profile.updated_at = datetime.utcnow()

        target_sem = _resolve_or_create_onboarding_semester(
            db, profile_data.semester, profile_data.academic_year
        )
        if payload.semester_start_date or payload.semester_end_date:
            s_start = payload.semester_start_date or target_sem.start_date
            s_end = payload.semester_end_date or target_sem.end_date
            if s_start and s_end and s_end < s_start:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Semester end date must be on or after start date.",
                )
            if payload.semester_start_date:
                target_sem.start_date = payload.semester_start_date
            if payload.semester_end_date:
                target_sem.end_date = payload.semester_end_date

        if payload.academic_mode or payload.graduation_credits_required is not None:
            mode_val = payload.academic_mode or "basic"
            from backend.app.schemas.regulations import AcademicRulesConfig
            rules_cfg = AcademicRulesConfig(
                mode=mode_val,  # type: ignore[arg-type]
                gpa_strategy="manual_only" if mode_val == "basic" else "credit_weighted",
                cgpa_strategy="manual_only" if mode_val == "basic" else "cumulative_credit_weighted",
                graduation_credits_required=payload.graduation_credits_required,
            )
            prof_reg = AcademicRegulationProfile(
                name=(profile_data.degree or "My Academic Rules").strip() or "My Academic Rules",
                institution=profile_data.institution,
                university=profile_data.university,
                degree=profile_data.degree,
                programme=profile_data.department,
                mode=mode_val,
            )
            db.add(prof_reg)
            db.flush()
            ver_reg = AcademicRegulationVersion(
                profile_id=prof_reg.id,
                version_number=1,
                version_label="v1.0",
                rules_json=rules_cfg.model_dump_json(),
            )
            db.add(ver_reg)
            db.flush()
            target_sem.regulation_version_id = ver_reg.id

        sync_profile_semester_compat(db, target_sem)

        # Create initial subjects scoped to target_sem
        code_to_subject_id: Dict[str, int] = {}
        for s in payload.subjects:
            code_upper = s.code.strip().upper()
            existing = (
                db.query(Subject)
                .filter(Subject.semester_id == target_sem.id, Subject.code == code_upper)
                .first()
            )
            if not existing:
                sub = Subject(
                    semester_id=target_sem.id,
                    name=s.name.strip(),
                    code=code_upper,
                    credits=s.credits,
                    instructor=s.instructor,
                    color=s.color,
                )
                db.add(sub)
                db.flush()
                code_to_subject_id[code_upper] = sub.id
            else:
                code_to_subject_id[code_upper] = existing.id

        for e in payload.exams:
            sub_id = code_to_subject_id.get(e.subject_code.strip().upper())
            if sub_id:
                db.add(
                    Exam(
                        subject_id=sub_id,
                        title=e.title,
                        exam_date=e.exam_date,
                        start_time=e.start_time,
                        end_time=e.end_time,
                        location=e.location,
                    )
                )

        for a in payload.assignments:
            sub_id = code_to_subject_id.get(a.subject_code.strip().upper())
            if sub_id:
                db.add(
                    Assignment(
                        subject_id=sub_id,
                        title=a.title,
                        due_date=a.due_date,
                        priority=a.priority,
                        status="todo",
                    )
                )

        for ses in payload.sessions:
            sub_id = code_to_subject_id.get(ses.subject_code.strip().upper())
            if sub_id:
                db.add(
                    ClassSession(
                        subject_id=sub_id,
                        day_of_week=ses.day_of_week,
                        start_time=ses.start_time,
                        end_time=ses.end_time,
                        room=ses.room,
                        session_type=ses.session_type,
                    )
                )

        db.commit()
        db.refresh(profile)
        sync_settings_from_profile(db, profile)

        try:
            from backend.app.main import write_onboarding_debug_log
            write_onboarding_debug_log(
                "BACKEND_COMPLETE_ONBOARDING",
                "Profile onboarding completed successfully",
                {
                    "profile_id": profile.id,
                    "student_name": profile.preferred_name or profile.full_name,
                    "subjects_count": len(payload.subjects),
                    "active_semester_id": target_sem.id,
                    "onboarding_completed": profile.onboarding_completed,
                }
            )
        except Exception:
            pass

        return {
            "status": "success",
            "message": "Onboarding completed successfully.",
            "profile": {
                "full_name": profile.full_name,
                "preferred_name": profile.preferred_name,
                "onboarding_completed": profile.onboarding_completed,
                "active_semester_id": target_sem.id,
            }
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to complete onboarding: {str(exc)}"
        )


@router.post("/skip-onboarding", response_model=Dict[str, Any], dependencies=[Depends(verify_csrf_protection)])
def skip_onboarding(db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)
    profile.onboarding_completed = True
    profile.updated_at = datetime.utcnow()
    db.commit()
    sync_settings_from_profile(db, profile)

    try:
        from backend.app.main import write_onboarding_debug_log
        write_onboarding_debug_log(
            "BACKEND_SKIP_ONBOARDING",
            "Student chose to skip onboarding",
            {"profile_id": profile.id, "onboarding_completed": True}
        )
    except Exception:
        pass

    return {
        "status": "success",
        "message": "Onboarding skipped. You can complete your profile anytime from Settings.",
        "onboarding_completed": True,
    }


@router.post("/reset", response_model=Dict[str, Any])
def reset_local_data(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    if not payload.get("confirm", False):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Resetting data requires deliberate confirmation. Provide {'confirm': true}."
        )

    try:
        # Wipe academic data in cascade order across all semesters
        db.query(CalendarEvent).delete()
        db.query(InternalAssessment).delete()
        db.query(SubjectResult).delete()
        db.query(SemesterAcademicRecord).delete()
        db.query(AttendanceRecord).delete()
        db.query(Assignment).delete()
        db.query(Exam).delete()
        db.query(ClassSession).delete()
        db.query(Note).delete()
        db.query(Subject).delete()
        db.query(Semester).delete()
        db.query(AcademicRegulationVersion).delete()
        db.query(AcademicRegulationProfile).delete()

        # Reset profile
        profile = db.query(StudentProfile).first()
        if profile:
            profile.full_name = ""
            profile.preferred_name = ""
            profile.roll_number = ""
            profile.register_number = ""
            profile.email = ""
            profile.institution = ""
            profile.degree = ""
            profile.department = ""
            profile.admission_year = ""
            profile.academic_year = ""
            profile.semester = ""
            profile.university = ""
            profile.total_semesters = None
            profile.attendance_target = 75.0
            profile.onboarding_completed = False
            profile.updated_at = datetime.utcnow()

        # Reset settings
        db.query(Setting).delete()
        db.commit()

        return {
            "status": "success",
            "message": "All local academic data and profiles have been successfully reset."
        }
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Reset failed: {str(exc)}"
        )
