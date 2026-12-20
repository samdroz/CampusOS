from datetime import datetime, timedelta
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import threading
import uuid
from typing import Dict, Any, List, Optional
from sqlalchemy.orm import Session
from backend.app.core.config import get_app_data_dir
from backend.app.core.security import validate_avatar_data_url
from backend.app.models.models import (
    AcademicRegulationProfile,
    AcademicRegulationVersion,
    AssessmentComponent,
    AssessmentScheme,
    BackupHistory,
    CalendarEvent,
    InternalAssessment,
    Semester,
    SemesterAcademicRecord,
    Subject,
    SubjectResult,
    ClassSession,
    Assignment,
    Exam,
    AttendanceRecord,
    Note,
    Setting,
    StudentProfile,
)
from backend.app.services.migration_service import (
    CURRENT_SCHEMA_VERSION,
    _migration_lock,
    create_sqlite_backup,
    restore_sqlite_backup,
)
from backend.app.services.semester_service import (
    ensure_semester_writable,
    resolve_semester,
    sync_profile_semester_compat,
)


def export_all_data(db: Session) -> Dict[str, Any]:
    reg_profiles = db.query(AcademicRegulationProfile).order_by(AcademicRegulationProfile.id.asc()).all()
    reg_versions = db.query(AcademicRegulationVersion).order_by(AcademicRegulationVersion.id.asc()).all()
    semesters = db.query(Semester).order_by(Semester.id.asc()).all()
    sem_records = db.query(SemesterAcademicRecord).order_by(SemesterAcademicRecord.id.asc()).all()
    subjects = db.query(Subject).order_by(Subject.id.asc()).all()
    subject_results = db.query(SubjectResult).order_by(SubjectResult.id.asc()).all()
    internal_assessments = db.query(InternalAssessment).order_by(InternalAssessment.id.asc()).all()
    assessment_schemes = db.query(AssessmentScheme).order_by(AssessmentScheme.id.asc()).all()
    sessions = db.query(ClassSession).order_by(ClassSession.id.asc()).all()
    assignments = db.query(Assignment).order_by(Assignment.id.asc()).all()
    exams = db.query(Exam).order_by(Exam.id.asc()).all()
    attendance = db.query(AttendanceRecord).order_by(AttendanceRecord.id.asc()).all()
    notes = db.query(Note).order_by(Note.id.asc()).all()
    calendar_events = db.query(CalendarEvent).order_by(CalendarEvent.id.asc()).all()
    settings = db.query(Setting).all()
    profile = db.query(StudentProfile).first()

    return {
        "version": "1.1",
        "exported_at": datetime.utcnow().isoformat(),
        "regulation_profiles": [
            {
                "id": rp.id,
                "name": rp.name,
                "code": rp.code,
                "institution": rp.institution,
                "university": rp.university,
                "degree": rp.degree,
                "programme": rp.programme,
                "department": rp.department,
                "regulation_year": rp.regulation_year,
                "mode": rp.mode,
                "description": rp.description,
                "is_archived": bool(rp.is_archived),
            }
            for rp in reg_profiles
        ],
        "regulation_versions": [
            {
                "id": rv.id,
                "profile_id": rv.profile_id,
                "version_number": rv.version_number,
                "version_label": rv.version_label,
                "is_locked": bool(rv.is_locked),
                "rules_json": rv.rules_json,
                "notes": rv.notes,
            }
            for rv in reg_versions
        ],
        "semesters": [
            {
                "id": sem.id,
                "name": sem.name,
                "semester_number": sem.semester_number,
                "academic_year": sem.academic_year,
                "start_date": sem.start_date,
                "end_date": sem.end_date,
                "status": sem.status,
                "is_current": bool(sem.is_current),
                "is_legacy_migrated": bool(sem.is_legacy_migrated),
                "is_historical_only": bool(sem.is_historical_only),
                "official_gpa": sem.official_gpa,
                "official_credits": sem.official_credits,
                "regulation_version_id": sem.regulation_version_id,
                "notes": sem.notes,
                "archived_at": sem.archived_at.isoformat() if sem.archived_at else None,
            }
            for sem in semesters
        ],
        "subjects": [
            {
                "id": s.id,
                "semester_id": s.semester_id,
                "name": s.name,
                "code": s.code,
                "short_name": s.short_name,
                "subject_type": s.subject_type,
                "description": s.description,
                "color": s.color,
                "instructor": s.instructor,
                "credits": s.credits,
                "category": s.category,
                "rule_override_json": s.rule_override_json,
                "attendance_target_override": s.attendance_target_override,
            }
            for s in subjects
        ],
        "class_sessions": [
            {
                "subject_id": s.subject_id,
                "semester_id": s.subject.semester_id if s.subject else None,
                "subject_code": s.subject.code if s.subject else None,
                "day_of_week": s.day_of_week,
                "start_time": s.start_time,
                "end_time": s.end_time,
                "room": s.room,
                "instructor": s.instructor,
                "session_type": s.session_type,
            }
            for s in sessions
        ],
        "assignments": [
            {
                "id": a.id,
                "subject_id": a.subject_id,
                "semester_id": a.subject.semester_id if a.subject else None,
                "subject_code": a.subject.code if a.subject else None,
                "title": a.title,
                "description": a.description,
                "due_date": a.due_date,
                "priority": a.priority,
                "status": a.status,
            }
            for a in assignments
        ],
        "exams": [
            {
                "id": e.id,
                "subject_id": e.subject_id,
                "semester_id": e.subject.semester_id if e.subject else None,
                "subject_code": e.subject.code if e.subject else None,
                "title": e.title,
                "exam_date": e.exam_date,
                "start_time": e.start_time,
                "end_time": e.end_time,
                "location": e.location,
                "weight": e.weight,
                "notes": e.notes,
            }
            for e in exams
        ],
        "semester_academic_records": [
            {
                "semester_id": sr.semester_id,
                "official_gpa": sr.official_gpa,
                "official_cgpa": sr.official_cgpa,
                "official_earned_credits": sr.official_earned_credits,
                "official_attempted_credits": sr.official_attempted_credits,
                "official_internal_marks_note": sr.official_internal_marks_note,
                "is_official_confirmed": bool(sr.is_official_confirmed),
                "is_historical_rounded": bool(sr.is_historical_rounded),
                "notes": sr.notes,
            }
            for sr in sem_records
        ],
        "subject_results": [
            {
                "id": res.id,
                "semester_id": res.semester_id,
                "subject_id": res.subject_id,
                "subject_code": res.subject.code if res.subject else None,
                "canonical_course_key": res.canonical_course_key,
                "linked_previous_result_id": res.linked_previous_result_id,
                "attempt_number": res.attempt_number,
                "attempt_type": res.attempt_type,
                "exam_date": res.exam_date,
                "credits": res.credits,
                "internal_marks_obtained": res.internal_marks_obtained,
                "internal_marks_max": res.internal_marks_max,
                "external_marks_obtained": res.external_marks_obtained,
                "external_marks_max": res.external_marks_max,
                "total_marks_obtained": res.total_marks_obtained,
                "total_marks_max": res.total_marks_max,
                "total_percentage": res.total_percentage,
                "grade_letter": res.grade_letter,
                "grade_point": res.grade_point,
                "is_passed": res.is_passed,
                "is_absent": bool(res.is_absent),
                "is_official": bool(res.is_official),
                "result_status": res.result_status,
                "notes": res.notes,
            }
            for res in subject_results
        ],
        "internal_assessments": [
            {
                "id": ia.id,
                "semester_id": ia.semester_id,
                "subject_id": ia.subject_id,
                "subject_code": ia.subject.code if ia.subject else None,
                "exam_id": ia.exam_id,
                "assignment_id": ia.assignment_id,
                "component_id": ia.component_id,
                "title": ia.title,
                "category": ia.category,
                "assessment_date": ia.assessment_date,
                "max_marks": ia.max_marks,
                "obtained_marks": ia.obtained_marks,
                "weight": ia.weight,
                "status": ia.status,
                "counts_toward_internal": bool(ia.counts_toward_internal),
                "is_official": bool(ia.is_official),
                "notes": ia.notes,
            }
            for ia in internal_assessments
        ],
        "assessment_schemes": [
            {
                "id": sch.id,
                "semester_id": sch.semester_id,
                "subject_category": sch.subject_category,
                "subject_id": sch.subject_id,
                "template_name": sch.template_name,
                "calculation_method": sch.calculation_method,
                "best_n_count": sch.best_n_count,
                "final_max_marks": sch.final_max_marks,
                "rounding_mode": sch.rounding_mode,
                "min_passing_marks": sch.min_passing_marks,
                "manual_final_only": bool(sch.manual_final_only),
                "components": [
                    {
                        "id": c.id,
                        "name": c.name,
                        "component_type": c.component_type,
                        "max_marks": c.max_marks,
                        "weight": c.weight,
                        "is_required": bool(c.is_required),
                        "is_included": bool(c.is_included),
                        "is_enabled": bool(c.is_enabled),
                        "is_archived": bool(c.is_archived),
                        "sort_order": c.sort_order,
                    }
                    for c in sorted(sch.components, key=lambda x: (x.sort_order, x.id))
                ],
            }
            for sch in assessment_schemes
        ],
        "attendance": [
            {
                "subject_id": att.subject_id,
                "semester_id": att.subject.semester_id if att.subject else None,
                "subject_code": att.subject.code if att.subject else None,
                "date": att.date,
                "status": att.status,
                "session_name": att.session_name,
                "notes": att.notes,
            }
            for att in attendance
        ],
        "notes": [
            {
                "semester_id": n.semester_id,
                "subject_id": n.subject_id,
                "subject_code": n.subject.code if n.subject else None,
                "title": n.title,
                "content": n.content,
                "tags": n.tags,
                "is_pinned": n.is_pinned,
            }
            for n in notes
        ],
        "calendar_events": [
            {
                "id": ce.id,
                "semester_id": ce.semester_id,
                "subject_id": ce.subject_id,
                "subject_code": ce.subject.code if ce.subject else None,
                "title": ce.title,
                "event_type": ce.event_type,
                "event_date": ce.event_date,
                "end_date": ce.end_date,
                "start_time": ce.start_time,
                "end_time": ce.end_time,
                "is_all_day": bool(ce.is_all_day),
                "location": ce.location,
                "description": ce.description,
                "color": ce.color,
            }
            for ce in calendar_events
        ],
        "settings": {s.key: s.value for s in settings},
        "profile": {
            "full_name": profile.full_name,
            "preferred_name": profile.preferred_name,
            "roll_number": profile.roll_number,
            "register_number": profile.register_number,
            "email": profile.email,
            "institution": profile.institution,
            "degree": profile.degree,
            "department": profile.department,
            "admission_year": profile.admission_year,
            "academic_year": profile.academic_year,
            "semester": profile.semester,
            "university": profile.university,
            "total_semesters": profile.total_semesters,
            "attendance_target": profile.attendance_target,
            "onboarding_completed": profile.onboarding_completed,
            "avatar_mode": getattr(profile, "avatar_mode", None) or "initials",
            "avatar_id": getattr(profile, "avatar_id", None),
            "avatar_initials_color": getattr(profile, "avatar_initials_color", None) or "#2F3A8F",
            "avatar_image_data": getattr(profile, "avatar_image_data", None),
        } if profile else None,
    }


def _resolve_subject_id_for_import(
    item: Dict[str, Any],
    old_subj_id_to_new: Dict[int, int],
    sem_code_to_new_subj_id: Dict[tuple[int, str], Optional[int]],
    old_sem_id_to_new: Dict[int, int],
    default_new_sem_id: int,
    fallback_code_to_new: Dict[str, Optional[int]],
) -> Optional[int]:
    old_sid = item.get("subject_id")
    if old_sid is not None and old_sid in old_subj_id_to_new:
        return old_subj_id_to_new[old_sid]

    code = (item.get("subject_code") or "").strip().upper()
    if not code:
        return None

    old_sem_id = item.get("semester_id")
    def unambiguous(mapping, key):
        if key in mapping and mapping[key] is None:
            raise ValueError(f"Ambiguous subject code '{code}'; a subject ID is required.")
        return mapping.get(key)

    if old_sem_id is not None and old_sem_id in old_sem_id_to_new:
        target_sem_id = old_sem_id_to_new[old_sem_id]
        return unambiguous(sem_code_to_new_subj_id, (target_sem_id, code))

    if (default_new_sem_id, code) in sem_code_to_new_subj_id:
        return unambiguous(sem_code_to_new_subj_id, (default_new_sem_id, code))

    return unambiguous(fallback_code_to_new, code)


def import_all_data(
    db: Session,
    data: Dict[str, Any],
    wipe_existing: bool = True,
    target_semester_id: Optional[int] = None,
) -> Dict[str, int]:
    """
    Imports JSON backup data atomically.
    Supports both v1.1+ multi-semester backups and legacy v1.0 single-semester backups.
    When target_semester_id is provided with wipe_existing=False, imports only into that semester
    without touching unrelated semesters.
    """
    if "subjects" not in data or not isinstance(data["subjects"], list):
        raise ValueError("Invalid format: 'subjects' list is required in backup data")

    try:
        if wipe_existing:
            db.query(CalendarEvent).delete()
            db.query(InternalAssessment).delete()
            db.query(AssessmentComponent).delete()
            db.query(AssessmentScheme).delete()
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
            db.flush()

        old_reg_prof_to_new: Dict[int, int] = {}
        old_reg_ver_to_new: Dict[int, int] = {}
        old_sem_id_to_new: Dict[int, int] = {}
        old_subj_id_to_new: Dict[int, int] = {}
        old_assign_id_to_new: Dict[int, int] = {}
        old_exam_id_to_new: Dict[int, int] = {}
        old_result_id_to_new: Dict[int, int] = {}
        sem_code_to_new_subj_id: Dict[tuple[int, str], Optional[int]] = {}
        fallback_code_to_new: Dict[str, Optional[int]] = {}

        counts = {
            "regulation_profiles": 0,
            "regulation_versions": 0,
            "semesters": 0,
            "semester_academic_records": 0,
            "subjects": 0,
            "subject_results": 0,
            "internal_assessments": 0,
            "sessions": 0,
            "assignments": 0,
            "exams": 0,
            "attendance": 0,
            "notes": 0,
            "calendar_events": 0,
        }

        if wipe_existing:
            for rp_data in data.get("regulation_profiles", []) or []:
                rp = AcademicRegulationProfile(
                    name=(rp_data.get("name") or "Imported Rules").strip(),
                    code=rp_data.get("code"),
                    institution=rp_data.get("institution"),
                    university=rp_data.get("university"),
                    degree=rp_data.get("degree"),
                    programme=rp_data.get("programme"),
                    department=rp_data.get("department"),
                    regulation_year=rp_data.get("regulation_year"),
                    mode=rp_data.get("mode", "basic"),
                    description=rp_data.get("description"),
                    is_archived=bool(rp_data.get("is_archived", False)),
                )
                db.add(rp)
                db.flush()
                if rp_data.get("id") is not None:
                    old_reg_prof_to_new[int(rp_data["id"])] = rp.id
                counts["regulation_profiles"] += 1

            for rv_data in data.get("regulation_versions", []) or []:
                old_pid = rv_data.get("profile_id")
                if old_pid is None or int(old_pid) not in old_reg_prof_to_new:
                    continue
                rv = AcademicRegulationVersion(
                    profile_id=old_reg_prof_to_new[int(old_pid)],
                    version_number=int(rv_data.get("version_number", 1)),
                    version_label=rv_data.get("version_label"),
                    is_locked=bool(rv_data.get("is_locked", False)),
                    rules_json=rv_data["rules_json"],
                    notes=rv_data.get("notes"),
                )
                db.add(rv)
                db.flush()
                if rv_data.get("id") is not None:
                    old_reg_ver_to_new[int(rv_data["id"])] = rv.id
                counts["regulation_versions"] += 1

        default_new_sem_id: Optional[int] = target_semester_id

        # 1. Semesters
        raw_semesters = data.get("semesters")
        if raw_semesters and isinstance(raw_semesters, list) and target_semester_id is None:
            current_assigned = False
            for idx, sem_data in enumerate(raw_semesters):
                want_current = bool(sem_data.get("is_current", False)) and sem_data.get("status") != "archived"
                if want_current and current_assigned:
                    want_current = False
                if want_current:
                    current_assigned = True

                archived_at = None
                if sem_data.get("archived_at"):
                    try:
                        archived_at = datetime.fromisoformat(sem_data["archived_at"])
                    except ValueError:
                        archived_at = datetime.utcnow()

                reg_ver_id = sem_data.get("regulation_version_id")
                mapped_reg_ver_id = (
                    old_reg_ver_to_new.get(int(reg_ver_id))
                    if reg_ver_id is not None and int(reg_ver_id) in old_reg_ver_to_new
                    else None
                )

                sem = Semester(
                    name=(sem_data.get("name") or f"Semester {idx + 1}").strip(),
                    semester_number=sem_data.get("semester_number"),
                    academic_year=sem_data.get("academic_year"),
                    start_date=sem_data.get("start_date"),
                    end_date=sem_data.get("end_date"),
                    status=sem_data.get("status", "active"),
                    is_current=want_current,
                    is_legacy_migrated=bool(sem_data.get("is_legacy_migrated", False)),
                    is_historical_only=bool(sem_data.get("is_historical_only", False)),
                    regulation_version_id=mapped_reg_ver_id,
                    notes=sem_data.get("notes"),
                    archived_at=archived_at,
                )
                db.add(sem)
                db.flush()
                # Preserve legacy official_gpa / official_credits from earlier v1.1 backups into SemesterAcademicRecord
                if sem_data.get("official_gpa") is not None or sem_data.get("official_credits") is not None:
                    db.add(
                        SemesterAcademicRecord(
                            semester_id=sem.id,
                            official_gpa=sem_data.get("official_gpa"),
                            official_earned_credits=sem_data.get("official_credits"),
                            is_official_confirmed=True,
                            is_historical_rounded=bool(sem_data.get("official_gpa") is not None),
                        )
                    )
                    counts["semester_academic_records"] += 1
                if "id" in sem_data and sem_data["id"] is not None:
                    old_sem_id_to_new[int(sem_data["id"])] = sem.id
                if default_new_sem_id is None:
                    default_new_sem_id = sem.id
                if want_current:
                    default_new_sem_id = sem.id
                counts["semesters"] += 1
        elif default_new_sem_id is None:
            # Legacy v1.0 backup without semesters list
            prof_data = data.get("profile") or {}
            sem_label = (prof_data.get("semester") or "").strip() if isinstance(prof_data, dict) else ""
            acad_year = (prof_data.get("academic_year") or "").strip() if isinstance(prof_data, dict) else ""
            sem = Semester(
                name=sem_label or "Imported Semester",
                semester_number=1,
                academic_year=acad_year or None,
                status="active",
                is_current=True,
                is_legacy_migrated=True,
            )
            db.add(sem)
            db.flush()
            default_new_sem_id = sem.id
            counts["semesters"] += 1

        if default_new_sem_id is None:
            raise ValueError("Unable to resolve target semester during import")

        # 2. Subjects
        for s_data in data.get("subjects", []):
            code = s_data["code"].strip().upper()
            old_sem_id = s_data.get("semester_id")
            if target_semester_id is not None:
                sem_id = target_semester_id
            elif old_sem_id is not None and int(old_sem_id) in old_sem_id_to_new:
                sem_id = old_sem_id_to_new[int(old_sem_id)]
            else:
                sem_id = default_new_sem_id

            subject = Subject(
                semester_id=sem_id,
                name=s_data["name"],
                code=code,
                short_name=s_data.get("short_name"),
                subject_type=s_data.get("subject_type", "theory"),
                description=s_data.get("description"),
                color=s_data.get("color", "#6366F1"),
                instructor=s_data.get("instructor"),
                credits=float(s_data.get("credits", 3.0)),
                category=s_data.get("category", "theory"),
                rule_override_json=s_data.get("rule_override_json"),
                attendance_target_override=s_data.get("attendance_target_override"),
            )
            db.add(subject)
            db.flush()
            if s_data.get("id") is not None:
                old_subj_id_to_new[int(s_data["id"])] = subject.id
            sem_code_to_new_subj_id[(sem_id, code)] = None if (sem_id, code) in sem_code_to_new_subj_id else subject.id
            fallback_code_to_new[code] = None if code in fallback_code_to_new else subject.id
            counts["subjects"] += 1

        # 3. Class Sessions
        for sess_data in data.get("class_sessions", []):
            subj_id = _resolve_subject_id_for_import(
                sess_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            if subj_id:
                db.add(
                    ClassSession(
                        subject_id=subj_id,
                        day_of_week=sess_data["day_of_week"],
                        start_time=sess_data["start_time"],
                        end_time=sess_data["end_time"],
                        room=sess_data.get("room"),
                        instructor=sess_data.get("instructor"),
                        session_type=sess_data.get("session_type", "Lecture"),
                    )
                )
                counts["sessions"] += 1

        # 4. Assignments
        for a_data in data.get("assignments", []):
            subj_id = _resolve_subject_id_for_import(
                a_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            if subj_id:
                obj = Assignment(
                    subject_id=subj_id,
                    title=a_data["title"],
                    description=a_data.get("description"),
                    due_date=a_data["due_date"],
                    priority=a_data.get("priority", "medium"),
                    status=a_data.get("status", "todo"),
                )
                db.add(obj)
                db.flush()
                if a_data.get("id") is not None:
                    old_assign_id_to_new[int(a_data["id"])] = obj.id
                counts["assignments"] += 1

        # 5. Exams
        for e_data in data.get("exams", []):
            subj_id = _resolve_subject_id_for_import(
                e_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            if subj_id:
                obj = Exam(
                    subject_id=subj_id,
                    title=e_data["title"],
                    exam_date=e_data["exam_date"],
                    start_time=e_data["start_time"],
                    end_time=e_data.get("end_time"),
                    location=e_data.get("location"),
                    weight=e_data.get("weight"),
                    notes=e_data.get("notes"),
                )
                db.add(obj)
                db.flush()
                if e_data.get("id") is not None:
                    old_exam_id_to_new[int(e_data["id"])] = obj.id
                counts["exams"] += 1

        # 6. Attendance
        for att_data in data.get("attendance", []):
            subj_id = _resolve_subject_id_for_import(
                att_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            if subj_id:
                db.add(
                    AttendanceRecord(
                        subject_id=subj_id,
                        date=att_data["date"],
                        status=att_data.get("status", "present"),
                        session_name=att_data.get("session_name", "Regular Class"),
                        notes=att_data.get("notes"),
                    )
                )
                counts["attendance"] += 1

        # 7. Notes
        for n_data in data.get("notes", []):
            subj_id = _resolve_subject_id_for_import(
                n_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            old_sem_id = n_data.get("semester_id")
            if target_semester_id is not None:
                note_sem_id = target_semester_id
            elif subj_id is not None:
                subj_obj = db.query(Subject).filter(Subject.id == subj_id).first()
                note_sem_id = subj_obj.semester_id if subj_obj else default_new_sem_id
            elif old_sem_id is not None and int(old_sem_id) in old_sem_id_to_new:
                note_sem_id = old_sem_id_to_new[int(old_sem_id)]
            else:
                note_sem_id = default_new_sem_id

            db.add(
                Note(
                    semester_id=note_sem_id,
                    subject_id=subj_id,
                    title=n_data["title"],
                    content=n_data["content"],
                    tags=n_data.get("tags"),
                    is_pinned=n_data.get("is_pinned", False),
                )
            )
            counts["notes"] += 1

        # 7b. Phase 3: Semester Academic Records
        for sr_data in data.get("semester_academic_records", []) or []:
            old_sid = sr_data.get("semester_id")
            if target_semester_id is not None:
                target_sid = target_semester_id
            elif old_sid is not None and int(old_sid) in old_sem_id_to_new:
                target_sid = old_sem_id_to_new[int(old_sid)]
            else:
                continue
            existing_rec = (
                db.query(SemesterAcademicRecord)
                .filter(SemesterAcademicRecord.semester_id == target_sid)
                .first()
            )
            if existing_rec:
                existing_rec.official_gpa = sr_data.get("official_gpa")
                existing_rec.official_cgpa = sr_data.get("official_cgpa")
                existing_rec.official_earned_credits = sr_data.get("official_earned_credits")
                existing_rec.official_attempted_credits = sr_data.get("official_attempted_credits")
                existing_rec.official_internal_marks_note = sr_data.get("official_internal_marks_note")
                existing_rec.is_official_confirmed = bool(sr_data.get("is_official_confirmed", False))
                existing_rec.is_historical_rounded = bool(sr_data.get("is_historical_rounded", False))
                existing_rec.notes = sr_data.get("notes")
            else:
                db.add(
                    SemesterAcademicRecord(
                        semester_id=target_sid,
                        official_gpa=sr_data.get("official_gpa"),
                        official_cgpa=sr_data.get("official_cgpa"),
                        official_earned_credits=sr_data.get("official_earned_credits"),
                        official_attempted_credits=sr_data.get("official_attempted_credits"),
                        official_internal_marks_note=sr_data.get("official_internal_marks_note"),
                        is_official_confirmed=bool(sr_data.get("is_official_confirmed", False)),
                        is_historical_rounded=bool(sr_data.get("is_historical_rounded", False)),
                        notes=sr_data.get("notes"),
                    )
                )
                counts["semester_academic_records"] += 1

        # 7c. Phase 3: Subject Results (sorted so linked_previous_result_id resolves in dependency order)
        raw_results = list(data.get("subject_results", []) or [])
        raw_results.sort(key=lambda r: int(r.get("attempt_number") or 1))
        for res_data in raw_results:
            subj_id = _resolve_subject_id_for_import(
                res_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            if not subj_id:
                continue
            subj_obj = db.query(Subject).filter(Subject.id == subj_id).first()
            if not subj_obj:
                continue
            prev_old = res_data.get("linked_previous_result_id")
            mapped_prev = old_result_id_to_new.get(int(prev_old)) if prev_old is not None and int(prev_old) in old_result_id_to_new else None
            sr_row = SubjectResult(
                semester_id=subj_obj.semester_id,
                subject_id=subj_id,
                canonical_course_key=res_data.get("canonical_course_key"),
                linked_previous_result_id=mapped_prev,
                attempt_number=int(res_data.get("attempt_number", 1)),
                attempt_type=res_data.get("attempt_type", "regular"),
                exam_date=res_data.get("exam_date"),
                credits=float(res_data.get("credits", subj_obj.credits)),
                internal_marks_obtained=res_data.get("internal_marks_obtained"),
                internal_marks_max=res_data.get("internal_marks_max"),
                external_marks_obtained=res_data.get("external_marks_obtained"),
                external_marks_max=res_data.get("external_marks_max"),
                total_marks_obtained=res_data.get("total_marks_obtained"),
                total_marks_max=res_data.get("total_marks_max"),
                total_percentage=res_data.get("total_percentage"),
                grade_letter=res_data.get("grade_letter"),
                grade_point=res_data.get("grade_point"),
                is_passed=res_data.get("is_passed"),
                is_absent=bool(res_data.get("is_absent", False)),
                is_official=bool(res_data.get("is_official", False)),
                result_status=res_data.get("result_status", "pending"),
                notes=res_data.get("notes"),
            )
            db.add(sr_row)
            db.flush()
            if res_data.get("id") is not None:
                old_result_id_to_new[int(res_data["id"])] = sr_row.id
            counts["subject_results"] += 1

        # 7c-2. Customisable Assessment Schemes & Components
        old_comp_id_to_new: Dict[int, int] = {}
        for sch_data in data.get("assessment_schemes", []) or []:
            old_sem = sch_data.get("semester_id")
            old_subj = sch_data.get("subject_id")
            new_sem = (
                old_sem_id_to_new.get(int(old_sem))
                if old_sem is not None and int(old_sem) in old_sem_id_to_new
                else None
            )
            new_subj = (
                old_subj_id_to_new.get(int(old_subj))
                if old_subj is not None and int(old_subj) in old_subj_id_to_new
                else None
            )
            if old_sem is not None and new_sem is None:
                continue
            sch_row = AssessmentScheme(
                semester_id=new_sem,
                subject_category=sch_data.get("subject_category"),
                subject_id=new_subj,
                template_name=sch_data.get("template_name"),
                calculation_method=sch_data.get("calculation_method", "sum_applicable"),
                best_n_count=sch_data.get("best_n_count"),
                final_max_marks=float(sch_data.get("final_max_marks", 100.0)),
                rounding_mode=sch_data.get("rounding_mode", "half_up"),
                min_passing_marks=sch_data.get("min_passing_marks"),
                manual_final_only=bool(sch_data.get("manual_final_only", False)),
            )
            db.add(sch_row)
            db.flush()
            for idx, comp_data in enumerate(sch_data.get("components", []) or []):
                c_row = AssessmentComponent(
                    scheme_id=sch_row.id,
                    name=comp_data["name"],
                    component_type=comp_data.get("component_type", "exam"),
                    max_marks=float(comp_data.get("max_marks", 100.0)),
                    weight=comp_data.get("weight"),
                    is_required=bool(comp_data.get("is_required", True)),
                    is_included=bool(comp_data.get("is_included", True)),
                    is_enabled=bool(comp_data.get("is_enabled", True)),
                    is_archived=bool(comp_data.get("is_archived", False)),
                    sort_order=int(comp_data.get("sort_order", idx)),
                )
                db.add(c_row)
                db.flush()
                if comp_data.get("id") is not None:
                    old_comp_id_to_new[int(comp_data["id"])] = c_row.id

        # 7d. Phase 3: Internal Assessments
        for ia_data in data.get("internal_assessments", []) or []:
            subj_id = _resolve_subject_id_for_import(
                ia_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            if not subj_id:
                continue
            subj_obj = db.query(Subject).filter(Subject.id == subj_id).first()
            if not subj_obj:
                continue
            old_ex = ia_data.get("exam_id")
            old_as = ia_data.get("assignment_id")
            old_comp = ia_data.get("component_id")
            db.add(
                InternalAssessment(
                    semester_id=subj_obj.semester_id,
                    subject_id=subj_id,
                    exam_id=old_exam_id_to_new.get(int(old_ex)) if old_ex is not None and int(old_ex) in old_exam_id_to_new else None,
                    assignment_id=old_assign_id_to_new.get(int(old_as)) if old_as is not None and int(old_as) in old_assign_id_to_new else None,
                    component_id=old_comp_id_to_new.get(int(old_comp)) if old_comp is not None and int(old_comp) in old_comp_id_to_new else None,
                    title=ia_data["title"],
                    category=ia_data.get("category", "continuous_assessment"),
                    assessment_date=ia_data.get("assessment_date"),
                    max_marks=float(ia_data["max_marks"]),
                    obtained_marks=ia_data.get("obtained_marks"),
                    weight=ia_data.get("weight"),
                    status=ia_data.get("status", "upcoming"),
                    counts_toward_internal=bool(ia_data.get("counts_toward_internal", True)),
                    is_official=bool(ia_data.get("is_official", False)),
                    notes=ia_data.get("notes"),
                )
            )
            counts["internal_assessments"] += 1

        # 7d. Phase 4: Calendar Events
        for ce_data in data.get("calendar_events", []) or []:
            subj_id = _resolve_subject_id_for_import(
                ce_data,
                old_subj_id_to_new,
                sem_code_to_new_subj_id,
                old_sem_id_to_new,
                default_new_sem_id,
                fallback_code_to_new,
            )
            old_sem_id = ce_data.get("semester_id")
            if target_semester_id is not None:
                ce_sem_id = target_semester_id
            elif subj_id is not None:
                subj_obj = db.query(Subject).filter(Subject.id == subj_id).first()
                ce_sem_id = subj_obj.semester_id if subj_obj else default_new_sem_id
            elif old_sem_id is not None and int(old_sem_id) in old_sem_id_to_new:
                ce_sem_id = old_sem_id_to_new[int(old_sem_id)]
            else:
                ce_sem_id = default_new_sem_id

            db.add(
                CalendarEvent(
                    semester_id=ce_sem_id,
                    subject_id=subj_id,
                    title=ce_data["title"],
                    event_type=ce_data.get("event_type", "personal"),
                    event_date=ce_data["event_date"],
                    end_date=ce_data.get("end_date"),
                    start_time=ce_data.get("start_time"),
                    end_time=ce_data.get("end_time"),
                    is_all_day=bool(ce_data.get("is_all_day", True)),
                    location=ce_data.get("location"),
                    description=ce_data.get("description"),
                    color=ce_data.get("color"),
                )
            )
            counts["calendar_events"] += 1

        # 8. Settings & Profile (only on full backup restore)
        if wipe_existing:
            raw_settings = data.get("settings") or {}
            if not isinstance(raw_settings, dict):
                raise ValueError("Invalid format: 'settings' must be a JSON object.")
            for k, v in raw_settings.items():
                st = db.query(Setting).filter(Setting.key == k).first()
                if st:
                    st.value = str(v)
                else:
                    db.add(Setting(key=k, value=str(v)))

            prof_data = data.get("profile")
            if prof_data and isinstance(prof_data, dict):
                allowed_profile_fields = {
                    "full_name",
                    "preferred_name",
                    "roll_number",
                    "register_number",
                    "email",
                    "institution",
                    "degree",
                    "department",
                    "admission_year",
                    "academic_year",
                    "semester",
                    "university",
                    "total_semesters",
                    "attendance_target",
                    "onboarding_completed",
                    "avatar_mode",
                    "avatar_id",
                    "avatar_initials_color",
                    "avatar_image_data",
                }
                profile = db.query(StudentProfile).first()
                if not profile:
                    profile = StudentProfile(full_name=prof_data.get("full_name") or "Student")
                    db.add(profile)
                for k, val in prof_data.items():
                    if k not in allowed_profile_fields:
                        continue
                    if k == "avatar_image_data" and val is not None and str(val).strip():
                        val = validate_avatar_data_url(str(val))
                    elif k == "avatar_mode" and val is not None:
                        mode_val = str(val).strip().lower()
                        if mode_val not in ("initials", "builtin", "upload"):
                            raise ValueError("Invalid avatar_mode in backup profile.")
                        val = mode_val
                    elif k == "avatar_initials_color" and val is not None:
                        color_val = str(val).strip()
                        if not re.match(r"^#[0-9A-Fa-f]{6}$", color_val):
                            raise ValueError("Invalid avatar_initials_color in backup profile.")
                        val = color_val
                    setattr(profile, k, val)

            active_sem = db.query(Semester).filter(Semester.is_current == True).first()
            sync_profile_semester_compat(db, active_sem)

        db.commit()
        return counts

    except Exception as e:
        db.rollback()
        raise e


def seed_demo_data(db: Session, semester_id: Optional[int] = None) -> Dict[str, int]:
    """
    Populates realistic academic demo data into a single target or Demo semester
    without deleting unrelated user semesters.
    """
    now = datetime.now()
    today = now.date()

    if semester_id is not None:
        target_sem = resolve_semester(db, semester_id)
        ensure_semester_writable(target_sem)
        # Clear ONLY this semester's academic records
        subj_ids = [s.id for s in db.query(Subject).filter(Subject.semester_id == target_sem.id).all()]
        if subj_ids:
            db.query(AttendanceRecord).filter(AttendanceRecord.subject_id.in_(subj_ids)).delete(synchronize_session=False)
            db.query(Assignment).filter(Assignment.subject_id.in_(subj_ids)).delete(synchronize_session=False)
            db.query(Exam).filter(Exam.subject_id.in_(subj_ids)).delete(synchronize_session=False)
            db.query(ClassSession).filter(ClassSession.subject_id.in_(subj_ids)).delete(synchronize_session=False)
        db.query(CalendarEvent).filter(CalendarEvent.semester_id == target_sem.id).delete(synchronize_session=False)
        db.query(Note).filter(Note.semester_id == target_sem.id).delete(synchronize_session=False)
        db.query(Subject).filter(Subject.semester_id == target_sem.id).delete(synchronize_session=False)
        db.flush()
    else:
        existing_sems = db.query(Semester).all()
        if not existing_sems:
            target_sem = Semester(
                name="Semester 1",
                semester_number=1,
                status="active",
                is_current=True,
            )
            db.add(target_sem)
            db.flush()
        else:
            active_sem = db.query(Semester).filter(Semester.is_current == True).first()
            if active_sem and (
                db.query(Subject).filter(Subject.semester_id == active_sem.id).count() == 0
                and db.query(Note).filter(Note.semester_id == active_sem.id).count() == 0
            ):
                target_sem = active_sem
            else:
                demo_sem = (
                    db.query(Semester)
                    .filter(Semester.name == "Demo Semester", Semester.status != "archived")
                    .first()
                )
                db.query(Semester).filter(Semester.is_current == True).update({"is_current": False})
                db.flush()
                if demo_sem:
                    subj_ids = [s.id for s in db.query(Subject).filter(Subject.semester_id == demo_sem.id).all()]
                    if subj_ids:
                        db.query(AttendanceRecord).filter(AttendanceRecord.subject_id.in_(subj_ids)).delete(synchronize_session=False)
                        db.query(Assignment).filter(Assignment.subject_id.in_(subj_ids)).delete(synchronize_session=False)
                        db.query(Exam).filter(Exam.subject_id.in_(subj_ids)).delete(synchronize_session=False)
                        db.query(ClassSession).filter(ClassSession.subject_id.in_(subj_ids)).delete(synchronize_session=False)
                    db.query(Note).filter(Note.semester_id == demo_sem.id).delete(synchronize_session=False)
                    db.query(Subject).filter(Subject.semester_id == demo_sem.id).delete(synchronize_session=False)
                    demo_sem.is_current = True
                    demo_sem.status = "active"
                    target_sem = demo_sem
                    db.flush()
                else:
                    target_sem = Semester(
                        name="Demo Semester",
                        semester_number=1,
                        status="active",
                        is_current=True,
                    )
                    db.add(target_sem)
                    db.flush()

    demo_data = {
        "subjects": [
            {
                "name": "Data Structures & Algorithms",
                "code": "CS301",
                "description": "Analysis of algorithms, balanced trees, graph traversal, and dynamic programming.",
                "color": "#6366F1",
                "instructor": "Dr. Sarah Chen",
                "credits": 4,
            },
            {
                "name": "Operating Systems",
                "code": "CS305",
                "description": "Kernel architecture, virtual memory, process concurrency, and file systems.",
                "color": "#3B82F6",
                "instructor": "Prof. David Miller",
                "credits": 4,
            },
            {
                "name": "Linear Algebra & Applications",
                "code": "MATH220",
                "description": "Vector spaces, linear transformations, eigenvalues, SVD, and PCA.",
                "color": "#10B981",
                "instructor": "Dr. Elena Rostova",
                "credits": 3,
            },
            {
                "name": "Distributed Systems",
                "code": "CS340",
                "description": "Consensus protocols, fault tolerance, replication, and distributed storage.",
                "color": "#8B5CF6",
                "instructor": "Prof. Alan Thorne",
                "credits": 3,
            },
            {
                "name": "UI/UX & Human-Computer Interaction",
                "code": "DES102",
                "description": "User research, cognitive ergonomics, design systems, and rapid prototyping.",
                "color": "#F59E0B",
                "instructor": "Maya Lin",
                "credits": 3,
            },
        ],
        "class_sessions": [
            {"subject_code": "CS301", "day_of_week": 0, "start_time": "09:00", "end_time": "10:30", "room": "Turing Hall 301", "instructor": "Dr. Sarah Chen", "session_type": "Lecture"},
            {"subject_code": "MATH220", "day_of_week": 0, "start_time": "11:00", "end_time": "12:30", "room": "Euler 104", "instructor": "Dr. Elena Rostova", "session_type": "Lecture"},
            {"subject_code": "DES102", "day_of_week": 0, "start_time": "14:00", "end_time": "16:00", "room": "Design Studio B", "instructor": "Maya Lin", "session_type": "Studio"},
            {"subject_code": "CS305", "day_of_week": 1, "start_time": "10:00", "end_time": "11:30", "room": "Von Neumann 202", "instructor": "Prof. David Miller", "session_type": "Lecture"},
            {"subject_code": "CS340", "day_of_week": 1, "start_time": "13:30", "end_time": "15:00", "room": "Lovelace 405", "instructor": "Prof. Alan Thorne", "session_type": "Lecture"},
            {"subject_code": "CS301", "day_of_week": 2, "start_time": "09:00", "end_time": "10:30", "room": "Turing Hall 301", "instructor": "Dr. Sarah Chen", "session_type": "Lecture"},
            {"subject_code": "MATH220", "day_of_week": 2, "start_time": "11:00", "end_time": "12:30", "room": "Euler 104", "instructor": "Dr. Elena Rostova", "session_type": "Tutorial"},
            {"subject_code": "CS305", "day_of_week": 2, "start_time": "14:00", "end_time": "17:00", "room": "Systems Lab 3", "instructor": "Prof. David Miller", "session_type": "Lab"},
            {"subject_code": "CS340", "day_of_week": 3, "start_time": "10:00", "end_time": "11:30", "room": "Lovelace 405", "instructor": "Prof. Alan Thorne", "session_type": "Lecture"},
            {"subject_code": "DES102", "day_of_week": 3, "start_time": "13:00", "end_time": "14:30", "room": "Design Studio B", "instructor": "Maya Lin", "session_type": "Critique"},
            {"subject_code": "CS301", "day_of_week": 4, "start_time": "10:00", "end_time": "12:00", "room": "Algorithms Lab 1", "instructor": "Dr. Sarah Chen", "session_type": "Lab"},
            {"subject_code": "CS305", "day_of_week": 4, "start_time": "13:30", "end_time": "15:00", "room": "Von Neumann 202", "instructor": "Prof. David Miller", "session_type": "Seminar"},
        ],
        "assignments": [
            {
                "subject_code": "CS301",
                "title": "Red-Black Tree Insertion & Rotation",
                "description": "Implement left/right rotations and fix violations on balanced binary trees in C++.",
                "due_date": (today + timedelta(days=2)).isoformat(),
                "priority": "urgent",
                "status": "in_progress",
            },
            {
                "subject_code": "CS305",
                "title": "Multithreaded Kernel Memory Allocator",
                "description": "Build a slab allocator with thread-local caches and lock-free freelists.",
                "due_date": (today + timedelta(days=5)).isoformat(),
                "priority": "high",
                "status": "todo",
            },
            {
                "subject_code": "MATH220",
                "title": "Singular Value Decomposition Problem Set",
                "description": "Compute SVD for image compression matrices and write low-rank approximations.",
                "due_date": (today - timedelta(days=1)).isoformat(),
                "priority": "high",
                "status": "todo",
            },
            {
                "subject_code": "CS340",
                "title": "Raft Consensus Log Replication Lab",
                "description": "Verify leader election and safety invariants under network partitions.",
                "due_date": (today + timedelta(days=9)).isoformat(),
                "priority": "medium",
                "status": "todo",
            },
            {
                "subject_code": "DES102",
                "title": "High-Fidelity CampusOS Design System",
                "description": "Deliver dark-mode color tokens, typography scales, and interactive states.",
                "due_date": (today - timedelta(days=3)).isoformat(),
                "priority": "medium",
                "status": "completed",
            },
            {
                "subject_code": "CS301",
                "title": "Dijkstra and Prim Minimum Spanning Trees",
                "description": "Graph benchmarks on sparse and dense adjacency matrices.",
                "due_date": (today - timedelta(days=7)).isoformat(),
                "priority": "low",
                "status": "completed",
            },
        ],
        "exams": [
            {
                "subject_code": "CS301",
                "title": "Midterm Examination: Advanced Algorithms",
                "exam_date": (today + timedelta(days=3)).isoformat(),
                "start_time": "14:00",
                "end_time": "16:30",
                "location": "Auditorium Hall A",
                "weight": 35.0,
                "notes": "Closed book. One double-sided A4 formula sheet permitted.",
            },
            {
                "subject_code": "MATH220",
                "title": "Midterm Exam: Linear Systems & Matrix Decompositions",
                "exam_date": (today + timedelta(days=8)).isoformat(),
                "start_time": "09:30",
                "end_time": "11:30",
                "location": "Euler Complex 201",
                "weight": 30.0,
                "notes": "Non-programmable calculators allowed.",
            },
            {
                "subject_code": "CS305",
                "title": "Final Laboratory Practical Exam",
                "exam_date": (today + timedelta(days=21)).isoformat(),
                "start_time": "13:00",
                "end_time": "17:00",
                "location": "Systems Lab 3",
                "weight": 40.0,
                "notes": "Practical debugging session on xv6 kernel panics.",
            },
        ],
        "attendance": [],
        "notes": [
            {
                "subject_code": "CS301",
                "title": "Red-Black Tree Invariants & Rotation Mechanics",
                "content": "# Red-Black Tree Notes\n\n### 5 Essential Properties:\n1. Every node is either **red** or **black**.\n2. The root is always **black**.\n3. Every leaf (`NIL`) is **black**.",
                "tags": "Trees, Data Structures, Complexity",
                "is_pinned": True,
            },
            {
                "subject_code": "CS305",
                "title": "Virtual Memory Paging & TLB Hit Rate",
                "content": "# Virtual Memory & TLB\n\n- **Page Directory**: Multi-level page table reduces memory overhead.\n- **TLB**: Hardware cache for virtual-to-physical mappings.",
                "tags": "Memory, Kernel, Architecture",
                "is_pinned": True,
            },
            {
                "subject_code": "MATH220",
                "title": "Eigenvalues, Eigenvectors & Diagonalization",
                "content": "# Diagonalization Summary\n\nA matrix $A$ is diagonalizable iff it has $n$ linearly independent eigenvectors.",
                "tags": "Algebra, Matrices, Proofs",
                "is_pinned": False,
            },
            {
                "subject_code": "DES102",
                "title": "Design Principles for High-Information Apps",
                "content": "# Ergonomics in Dense Productivity Apps\n\n1. **Visual Hierarchy**: Primary data points stand out.\n2. **Quick Keyboard Navigation**: Command palette (`Ctrl+K`).",
                "tags": "UI/UX, Design",
                "is_pinned": False,
            },
        ],
    }

    attendance_records = []
    for i in range(1, 10):
        d = (today - timedelta(days=i * 2 + 1)).isoformat()
        attendance_records.append({"subject_code": "CS301", "date": d, "status": "present", "session_name": f"Session {i}"})
    attendance_records.append({"subject_code": "CS301", "date": (today - timedelta(days=22)).isoformat(), "status": "absent", "session_name": "Session 10"})

    for i in range(1, 9):
        d = (today - timedelta(days=i * 3)).isoformat()
        attendance_records.append({"subject_code": "CS305", "date": d, "status": "present", "session_name": f"OS Lab {i}"})

    for i in range(1, 6):
        d = (today - timedelta(days=i * 4)).isoformat()
        attendance_records.append({"subject_code": "MATH220", "date": d, "status": "present", "session_name": f"Math Lecture {i}"})
    for i in range(1, 4):
        d = (today - timedelta(days=i * 4 + 2)).isoformat()
        attendance_records.append({"subject_code": "MATH220", "date": d, "status": "absent", "session_name": f"Math Problem Solving {i}"})

    for i in range(1, 8):
        d = (today - timedelta(days=i * 3 + 1)).isoformat()
        attendance_records.append({"subject_code": "CS340", "date": d, "status": "present", "session_name": f"Systems Lecture {i}"})
    attendance_records.append({"subject_code": "CS340", "date": (today - timedelta(days=25)).isoformat(), "status": "absent", "session_name": "Systems Lecture 8"})
    attendance_records.append({"subject_code": "CS340", "date": (today - timedelta(days=28)).isoformat(), "status": "excused", "session_name": "Systems Lecture 9", "notes": "Medical leave approved"})

    for i in range(1, 7):
        d = (today - timedelta(days=i * 4 + 1)).isoformat()
        attendance_records.append({"subject_code": "DES102", "date": d, "status": "present", "session_name": f"Design Studio {i}"})
    attendance_records.append({"subject_code": "DES102", "date": (today - timedelta(days=27)).isoformat(), "status": "absent", "session_name": "Design Critique"})

    demo_data["attendance"] = attendance_records

    counts = import_all_data(db, demo_data, wipe_existing=False, target_semester_id=target_sem.id)
    sync_profile_semester_compat(db, target_sem)
    db.commit()
    return counts


# ===================== PHASE 5: BACKUP RELIABILITY, HISTORY & RETENTION =====================
_backup_thread_lock = threading.RLock()
MAX_SEMESTER_IMPORT_BYTES = 10 * 1024 * 1024  # 10 MiB


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _resolve_db_file(db: Session) -> Optional[Path]:
    bind = db.get_bind()
    db_name = getattr(getattr(bind, "url", None), "database", None)
    if db_name and db_name != ":memory:":
        p = Path(db_name).resolve()
        if p.exists():
            return p
    return None


def resolve_effective_backup_dir(db: Session) -> Path:
    custom = db.query(Setting).filter(Setting.key == "custom_backup_dir").first()
    if custom and custom.value and custom.value.strip():
        candidate = Path(custom.value.strip()).expanduser().resolve()
        if candidate.exists() and not candidate.is_dir():
            raise ValueError(f"Configured backup path is not a directory: {candidate}")
        candidate.mkdir(parents=True, exist_ok=True)
        return candidate

    db_file = _resolve_db_file(db)
    base = db_file.parent if db_file else get_app_data_dir()
    target = base / "backups"
    target.mkdir(parents=True, exist_ok=True)
    return target


def get_backup_config(db: Session) -> Dict[str, Any]:
    settings_map = {s.key: s.value for s in db.query(Setting).all()}
    enabled = settings_map.get("auto_backup_enabled", "false").lower() == "true"
    try:
        interval = max(1, min(720, int(settings_map.get("auto_backup_interval_hours", "24"))))
    except ValueError:
        interval = 24
    try:
        retention = max(1, min(100, int(settings_map.get("backup_retention_count", "10"))))
    except ValueError:
        retention = 10
    custom_dir = settings_map.get("custom_backup_dir", "")
    try:
        eff_dir = str(resolve_effective_backup_dir(db))
    except Exception:
        eff_dir = str(get_app_data_dir() / "backups")

    return {
        "auto_backup_enabled": enabled,
        "auto_backup_interval_hours": interval,
        "backup_retention_count": retention,
        "custom_backup_dir": custom_dir,
        "effective_backup_dir": eff_dir,
        "local_drive_notice": "Local backups are stored on this device and do not protect against physical drive failure.",
    }


def list_backup_history(db: Session) -> List[BackupHistory]:
    return (
        db.query(BackupHistory)
        .order_by(BackupHistory.created_at.desc(), BackupHistory.id.desc())
        .all()
    )


def prune_backup_history(db: Session, retention_count: Optional[int] = None) -> int:
    """
    Prunes oldest UNPROTECTED backups (auto / pre_restore) beyond retention_count.
    Manual backups (is_protected=True) are NEVER silently deleted.
    """
    if retention_count is None:
        retention_count = get_backup_config(db)["backup_retention_count"]
    retention_count = max(1, int(retention_count))

    unprotected = (
        db.query(BackupHistory)
        .filter(
            BackupHistory.is_protected == False,
            BackupHistory.backup_type.in_(["auto", "pre_restore"]),
        )
        .order_by(BackupHistory.created_at.desc(), BackupHistory.id.desc())
        .all()
    )
    removed = 0
    for row in unprotected[retention_count:]:
        try:
            Path(row.file_path).unlink(missing_ok=True)
        except OSError:
            pass
        db.delete(row)
        removed += 1
    if removed > 0:
        db.commit()
    return removed


def create_verified_backup(
    db: Session,
    backup_type: str = "manual",
    format_type: str = "sqlite",
    notes: Optional[str] = None,
) -> BackupHistory:
    """
    Creates a verified local backup snapshot (SQLite via sqlite3.Connection.backup or
    atomic JSON write) under concurrency protection and records BackupHistory ONLY after
    integrity verification succeeds.
    """
    db_file = _resolve_db_file(db)
    target_dir = resolve_effective_backup_dir(db) / backup_type
    target_dir.mkdir(parents=True, exist_ok=True)
    is_protected = backup_type in ("manual", "pre_migration", "semester_export")

    with _backup_thread_lock:
        if format_type == "sqlite" and db_file is not None:
            with _migration_lock(db_file):
                dest_path = create_sqlite_backup(
                    db_file,
                    backup_dir=target_dir,
                    prefix=f"campusos_{backup_type}",
                )
        else:
            # JSON snapshot (atomic write + parse verification)
            payload = export_all_data(db)
            raw_json = json.dumps(payload, indent=2)
            stamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
            dest_path = target_dir / f"campusos_{backup_type}_{stamp}_{uuid.uuid4().hex[:8]}.json"
            tmp_path = target_dir / f".tmp_{dest_path.name}"
            try:
                with open(tmp_path, "w", encoding="utf-8") as f:
                    f.write(raw_json)
                    f.flush()
                    os.fsync(f.fileno())
                # Verify readable valid JSON before atomic swap
                parsed = json.loads(tmp_path.read_text(encoding="utf-8"))
                if "subjects" not in parsed:
                    raise RuntimeError("Serialized JSON backup missing required subjects key.")
                os.replace(tmp_path, dest_path)
            except Exception:
                tmp_path.unlink(missing_ok=True)
                raise
            format_type = "json"

        checksum = _sha256_file(dest_path)
        size_bytes = dest_path.stat().st_size

        entry = BackupHistory(
            backup_type=backup_type,
            format_type=format_type,
            file_path=str(dest_path),
            file_size_bytes=size_bytes,
            checksum=checksum,
            schema_version=CURRENT_SCHEMA_VERSION,
            is_protected=is_protected,
            status="verified",
            notes=notes,
        )
        db.add(entry)
        db.commit()
        db.refresh(entry)

        if not is_protected:
            prune_backup_history(db)
        return entry


def create_pre_restore_snapshot(db: Session, reason: str = "Pre-restore safety backup") -> Optional[BackupHistory]:
    db_file = _resolve_db_file(db)
    fmt = "sqlite" if db_file is not None else "json"
    return create_verified_backup(db, backup_type="pre_restore", format_type=fmt, notes=reason)


def restore_from_backup_history(db: Session, history_id: int) -> Dict[str, Any]:
    row = db.query(BackupHistory).filter(BackupHistory.id == history_id).first()
    if not row:
        raise ValueError("Backup history record not found")
    src_path = Path(row.file_path)
    if not src_path.exists():
        raise ValueError(f"Backup file missing on disk: {src_path}")

    actual_hash = _sha256_file(src_path)
    if actual_hash != row.checksum:
        raise ValueError("Backup checksum mismatch: file may have been corrupted or modified.")

    # Always create a verified pre-restore backup first!
    create_pre_restore_snapshot(db, reason=f"Before restoring backup #{row.id}")

    if row.format_type == "json":
        payload = json.loads(src_path.read_text(encoding="utf-8"))
        counts = import_all_data(db, payload, wipe_existing=True)
        return {"format": "json", "restored_counts": counts}

    db_file = _resolve_db_file(db)
    if db_file is None:
        raise ValueError("Cannot restore binary SQLite snapshot into an in-memory database.")

    # Validate backup SQLite integrity before replacing live DB
    chk = sqlite3.connect(str(src_path), timeout=10.0)
    try:
        res = chk.execute("PRAGMA integrity_check").fetchone()
        if not res or res[0] != "ok":
            raise ValueError(f"SQLite backup integrity check failed: {res}")
    finally:
        chk.close()

    engine = db.get_bind()
    db.close()
    with _backup_thread_lock, _migration_lock(db_file):
        engine.dispose()
        restore_sqlite_backup(src_path, db_file)
    return {"format": "sqlite", "restored_path": str(db_file)}


def run_due_auto_backup(db: Session) -> Optional[BackupHistory]:
    cfg = get_backup_config(db)
    if not cfg["auto_backup_enabled"]:
        return None
    last_auto = (
        db.query(BackupHistory)
        .filter(BackupHistory.backup_type == "auto", BackupHistory.status == "verified")
        .order_by(BackupHistory.created_at.desc(), BackupHistory.id.desc())
        .first()
    )
    if last_auto is not None:
        elapsed = datetime.utcnow() - last_auto.created_at
        if elapsed < timedelta(hours=cfg["auto_backup_interval_hours"]):
            return None
    fmt = "sqlite" if _resolve_db_file(db) is not None else "json"
    return create_verified_backup(
        db,
        backup_type="auto",
        format_type=fmt,
        notes="Automatic scheduled local snapshot",
    )


# ===================== PHASE 5: SEMESTER-SCOPED EXPORT & IMPORT =====================
def export_semester_package(db: Session, semester_id: int) -> Dict[str, Any]:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        raise ValueError("Semester not found")

    subjects = db.query(Subject).filter(Subject.semester_id == sem.id).order_by(Subject.id.asc()).all()
    subj_ids = [s.id for s in subjects]

    reg_ver = None
    reg_prof = None
    if sem.regulation_version_id:
        reg_ver = (
            db.query(AcademicRegulationVersion)
            .filter(AcademicRegulationVersion.id == sem.regulation_version_id)
            .first()
        )
        if reg_ver:
            reg_prof = (
                db.query(AcademicRegulationProfile)
                .filter(AcademicRegulationProfile.id == reg_ver.profile_id)
                .first()
            )

    sessions = db.query(ClassSession).filter(ClassSession.subject_id.in_(subj_ids)).all() if subj_ids else []
    assignments = db.query(Assignment).filter(Assignment.subject_id.in_(subj_ids)).all() if subj_ids else []
    exams = db.query(Exam).filter(Exam.subject_id.in_(subj_ids)).all() if subj_ids else []
    attendance = db.query(AttendanceRecord).filter(AttendanceRecord.subject_id.in_(subj_ids)).all() if subj_ids else []
    notes = db.query(Note).filter(Note.semester_id == sem.id).all()
    sem_record = db.query(SemesterAcademicRecord).filter(SemesterAcademicRecord.semester_id == sem.id).first()
    results = db.query(SubjectResult).filter(SubjectResult.semester_id == sem.id).order_by(SubjectResult.id.asc()).all()
    assessments = db.query(InternalAssessment).filter(InternalAssessment.semester_id == sem.id).all()
    cal_events = db.query(CalendarEvent).filter(CalendarEvent.semester_id == sem.id).all()

    return {
        "export_kind": "semester_export",
        "schema_version": "1.1",
        "exported_at": datetime.utcnow().isoformat(),
        "semester": {
            "id": sem.id,
            "name": sem.name,
            "semester_number": sem.semester_number,
            "academic_year": sem.academic_year,
            "start_date": sem.start_date,
            "end_date": sem.end_date,
            "status": sem.status,
            "is_historical_only": bool(sem.is_historical_only),
            "notes": sem.notes,
        },
        "regulation": {
            "profile": {
                "name": reg_prof.name,
                "code": reg_prof.code,
                "institution": reg_prof.institution,
                "university": reg_prof.university,
                "degree": reg_prof.degree,
                "programme": reg_prof.programme,
                "department": reg_prof.department,
                "regulation_year": reg_prof.regulation_year,
                "mode": reg_prof.mode,
                "description": reg_prof.description,
            },
            "version": {
                "version_number": reg_ver.version_number,
                "version_label": reg_ver.version_label,
                "is_locked": bool(reg_ver.is_locked),
                "rules_json": reg_ver.rules_json,
                "notes": reg_ver.notes,
            },
        } if reg_prof and reg_ver else None,
        "subjects": [
            {
                "id": s.id,
                "name": s.name,
                "code": s.code,
                "short_name": s.short_name,
                "subject_type": s.subject_type,
                "description": s.description,
                "color": s.color,
                "instructor": s.instructor,
                "credits": s.credits,
                "category": s.category,
                "rule_override_json": s.rule_override_json,
                "attendance_target_override": s.attendance_target_override,
            }
            for s in subjects
        ],
        "class_sessions": [
            {
                "subject_id": cs.subject_id,
                "subject_code": cs.subject.code if cs.subject else None,
                "day_of_week": cs.day_of_week,
                "start_time": cs.start_time,
                "end_time": cs.end_time,
                "room": cs.room,
                "instructor": cs.instructor,
                "session_type": cs.session_type,
            }
            for cs in sessions
        ],
        "assignments": [
            {
                "id": a.id,
                "subject_id": a.subject_id,
                "subject_code": a.subject.code if a.subject else None,
                "title": a.title,
                "description": a.description,
                "due_date": a.due_date,
                "priority": a.priority,
                "status": a.status,
            }
            for a in assignments
        ],
        "exams": [
            {
                "id": e.id,
                "subject_id": e.subject_id,
                "subject_code": e.subject.code if e.subject else None,
                "title": e.title,
                "exam_date": e.exam_date,
                "start_time": e.start_time,
                "end_time": e.end_time,
                "location": e.location,
                "weight": e.weight,
                "notes": e.notes,
            }
            for e in exams
        ],
        "attendance": [
            {
                "subject_id": att.subject_id,
                "subject_code": att.subject.code if att.subject else None,
                "date": att.date,
                "status": att.status,
                "session_name": att.session_name,
                "notes": att.notes,
            }
            for att in attendance
        ],
        "notes": [
            {
                "subject_id": n.subject_id,
                "subject_code": n.subject.code if n.subject else None,
                "title": n.title,
                "content": n.content,
                "tags": n.tags,
                "is_pinned": bool(n.is_pinned),
            }
            for n in notes
        ],
        "semester_academic_record": {
            "official_gpa": sem_record.official_gpa,
            "official_cgpa": sem_record.official_cgpa,
            "official_earned_credits": sem_record.official_earned_credits,
            "official_attempted_credits": sem_record.official_attempted_credits,
            "official_internal_marks_note": sem_record.official_internal_marks_note,
            "is_official_confirmed": bool(sem_record.is_official_confirmed),
            "is_historical_rounded": bool(sem_record.is_historical_rounded),
            "notes": sem_record.notes,
        } if sem_record else None,
        "subject_results": [
            {
                "id": r.id,
                "subject_id": r.subject_id,
                "subject_code": r.subject.code if r.subject else None,
                "canonical_course_key": r.canonical_course_key,
                "linked_previous_result_id": r.linked_previous_result_id,
                "attempt_number": r.attempt_number,
                "attempt_type": r.attempt_type,
                "exam_date": r.exam_date,
                "credits": r.credits,
                "internal_marks_obtained": r.internal_marks_obtained,
                "internal_marks_max": r.internal_marks_max,
                "external_marks_obtained": r.external_marks_obtained,
                "external_marks_max": r.external_marks_max,
                "total_marks_obtained": r.total_marks_obtained,
                "total_marks_max": r.total_marks_max,
                "total_percentage": r.total_percentage,
                "grade_letter": r.grade_letter,
                "grade_point": r.grade_point,
                "is_passed": r.is_passed,
                "is_absent": bool(r.is_absent),
                "is_official": bool(r.is_official),
                "result_status": r.result_status,
                "notes": r.notes,
            }
            for r in results
        ],
        "internal_assessments": [
            {
                "subject_id": ia.subject_id,
                "subject_code": ia.subject.code if ia.subject else None,
                "exam_id": ia.exam_id,
                "assignment_id": ia.assignment_id,
                "component_id": ia.component_id,
                "title": ia.title,
                "category": ia.category,
                "assessment_date": ia.assessment_date,
                "max_marks": ia.max_marks,
                "obtained_marks": ia.obtained_marks,
                "weight": ia.weight,
                "status": ia.status,
                "counts_toward_internal": bool(ia.counts_toward_internal),
                "is_official": bool(ia.is_official),
                "notes": ia.notes,
            }
            for ia in assessments
        ],
        "calendar_events": [
            {
                "subject_id": ce.subject_id,
                "subject_code": ce.subject.code if ce.subject else None,
                "title": ce.title,
                "event_type": ce.event_type,
                "event_date": ce.event_date,
                "end_date": ce.end_date,
                "start_time": ce.start_time,
                "end_time": ce.end_time,
                "is_all_day": bool(ce.is_all_day),
                "location": ce.location,
                "description": ce.description,
                "color": ce.color,
            }
            for ce in cal_events
        ],
    }


def _parse_semester_export_json(raw_payload: str) -> Dict[str, Any]:
    if len(raw_payload.encode("utf-8")) > MAX_SEMESTER_IMPORT_BYTES:
        raise ValueError("Semester import file exceeds maximum allowed size (10 MiB).")
    try:
        data = json.loads(raw_payload)
    except Exception as exc:
        raise ValueError(f"Malformed JSON file: {exc}") from exc

    if not isinstance(data, dict):
        raise ValueError("Semester import payload must be a JSON object.")
    if data.get("export_kind") != "semester_export":
        raise ValueError("Invalid export_kind: expected 'semester_export'. Use Academic Rules for regulation-only profiles.")
    if not isinstance(data.get("semester"), dict) or not data["semester"].get("name"):
        raise ValueError("Missing valid 'semester' metadata in import payload.")
    if not isinstance(data.get("subjects"), list):
        raise ValueError("Missing 'subjects' list in semester import payload.")
    return data


def preview_semester_import(db: Session, raw_payload: str) -> Dict[str, Any]:
    try:
        data = _parse_semester_export_json(raw_payload)
    except ValueError as exc:
        return {
            "valid": False,
            "counts": {},
            "conflicting_semester_names": [],
            "has_cross_semester_repeat_links": False,
            "warnings": [],
            "errors": [str(exc)],
        }

    sem_info = data["semester"]
    sem_name = str(sem_info["name"]).strip()
    existing_names = [
        s.name for s in db.query(Semester).all() if s.name.strip().lower() == sem_name.lower()
    ]

    in_sem_result_ids = {
        int(r["id"]) for r in data.get("subject_results", []) if isinstance(r, dict) and r.get("id") is not None
    }
    has_external_links = any(
        isinstance(r, dict)
        and r.get("linked_previous_result_id") is not None
        and int(r["linked_previous_result_id"]) not in in_sem_result_ids
        for r in data.get("subject_results", [])
    )

    warnings: List[str] = []
    if existing_names:
        warnings.append(
            f"A semester named '{sem_name}' already exists; importing will create a distinct renamed semester without overwriting existing records."
        )
    if has_external_links:
        warnings.append(
            "Some subject results reference earlier-semester attempt IDs outside this export; canonical_course_key is preserved while external FK pointers are cleared safely."
        )

    return {
        "valid": True,
        "export_kind": data.get("export_kind"),
        "schema_version": str(data.get("schema_version") or "1.1"),
        "semester_name": sem_name,
        "academic_year": sem_info.get("academic_year"),
        "counts": {
            "subjects": len(data.get("subjects", [])),
            "sessions": len(data.get("class_sessions", [])),
            "assignments": len(data.get("assignments", [])),
            "exams": len(data.get("exams", [])),
            "attendance": len(data.get("attendance", [])),
            "notes": len(data.get("notes", [])),
            "subject_results": len(data.get("subject_results", [])),
            "internal_assessments": len(data.get("internal_assessments", [])),
            "calendar_events": len(data.get("calendar_events", [])),
        },
        "conflicting_semester_names": existing_names,
        "has_cross_semester_repeat_links": has_external_links,
        "warnings": warnings,
        "errors": [],
    }


def commit_semester_import(
    db: Session,
    raw_payload: str,
    confirm: bool = False,
    custom_semester_name: Optional[str] = None,
) -> Dict[str, Any]:
    if not confirm:
        raise ValueError("Semester import requires explicit confirmation (confirm=true).")

    data = _parse_semester_export_json(raw_payload)
    sem_info = data["semester"]
    base_name = (custom_semester_name or sem_info["name"]).strip()[:100]
    if not base_name:
        raise ValueError("Target semester name cannot be empty.")

    existing_lower = {s.name.strip().lower() for s in db.query(Semester).all()}
    final_name = base_name
    if final_name.lower() in existing_lower:
        suffix_num = 1
        while True:
            candidate = f"{base_name} (Imported)" if suffix_num == 1 else f"{base_name} (Imported {suffix_num})"
            if candidate.lower() not in existing_lower:
                final_name = candidate[:120]
                break
            suffix_num += 1

    try:
        # 1. Optional regulation resolution (reuse exact profile+version if present, else create standalone)
        reg_ver_id: Optional[int] = None
        reg_block = data.get("regulation")
        if isinstance(reg_block, dict) and isinstance(reg_block.get("profile"), dict) and isinstance(reg_block.get("version"), dict):
            rp_in = reg_block["profile"]
            rv_in = reg_block["version"]
            rp_name = (rp_in.get("name") or "Imported Rules").strip()
            existing_rp = (
                db.query(AcademicRegulationProfile)
                .filter(AcademicRegulationProfile.name == rp_name)
                .first()
            )
            if existing_rp:
                match_rv = (
                    db.query(AcademicRegulationVersion)
                    .filter(
                        AcademicRegulationVersion.profile_id == existing_rp.id,
                        AcademicRegulationVersion.rules_json == rv_in.get("rules_json"),
                    )
                    .first()
                )
                if match_rv:
                    reg_ver_id = match_rv.id
                else:
                    max_num = max((v.version_number for v in existing_rp.versions), default=0) + 1
                    new_rv = AcademicRegulationVersion(
                        profile_id=existing_rp.id,
                        version_number=max_num,
                        version_label=rv_in.get("version_label") or f"v{max_num}.0",
                        is_locked=bool(rv_in.get("is_locked", False)),
                        rules_json=rv_in["rules_json"],
                        notes=rv_in.get("notes"),
                    )
                    db.add(new_rv)
                    db.flush()
                    reg_ver_id = new_rv.id
            else:
                new_rp = AcademicRegulationProfile(
                    name=rp_name,
                    code=rp_in.get("code"),
                    institution=rp_in.get("institution"),
                    university=rp_in.get("university"),
                    degree=rp_in.get("degree"),
                    programme=rp_in.get("programme"),
                    department=rp_in.get("department"),
                    regulation_year=rp_in.get("regulation_year"),
                    mode=rp_in.get("mode", "basic"),
                    description=rp_in.get("description"),
                )
                db.add(new_rp)
                db.flush()
                new_rv = AcademicRegulationVersion(
                    profile_id=new_rp.id,
                    version_number=int(rv_in.get("version_number") or 1),
                    version_label=rv_in.get("version_label") or "v1.0",
                    is_locked=bool(rv_in.get("is_locked", False)),
                    rules_json=rv_in["rules_json"],
                    notes=rv_in.get("notes"),
                )
                db.add(new_rv)
                db.flush()
                reg_ver_id = new_rv.id

        # 2. Create distinct Semester (never steals active is_current flag silently)
        new_sem = Semester(
            name=final_name,
            semester_number=sem_info.get("semester_number"),
            academic_year=sem_info.get("academic_year"),
            start_date=sem_info.get("start_date"),
            end_date=sem_info.get("end_date"),
            status="planned" if sem_info.get("status") == "archived" else (sem_info.get("status") or "planned"),
            is_current=False,
            is_legacy_migrated=False,
            is_historical_only=bool(sem_info.get("is_historical_only", False)),
            regulation_version_id=reg_ver_id,
            notes=sem_info.get("notes"),
        )
        db.add(new_sem)
        db.flush()

        # 3. Subjects (remap IDs & preserve fractional credits + attendance overrides)
        old_subj_to_new: Dict[int, int] = {}
        code_to_new: Dict[str, Optional[int]] = {}
        for s in data["subjects"]:
            code_u = str(s["code"]).strip().upper()
            obj = Subject(
                semester_id=new_sem.id,
                name=str(s["name"]).strip(),
                code=code_u,
                short_name=s.get("short_name"),
                subject_type=s.get("subject_type", "theory"),
                description=s.get("description"),
                color=s.get("color", "#6366F1"),
                instructor=s.get("instructor"),
                credits=float(s.get("credits", 3.0)),
                category=s.get("category", "theory"),
                rule_override_json=s.get("rule_override_json"),
                attendance_target_override=s.get("attendance_target_override"),
            )
            db.add(obj)
            db.flush()
            if s.get("id") is not None:
                old_subj_to_new[int(s["id"])] = obj.id
            code_to_new[code_u] = None if code_u in code_to_new else obj.id

        def _map_subj(item: Dict[str, Any]) -> Optional[int]:
            if item.get("subject_id") is not None and int(item["subject_id"]) in old_subj_to_new:
                return old_subj_to_new[int(item["subject_id"])]
            code = str(item.get("subject_code") or "").strip().upper()
            if code in code_to_new and code_to_new[code] is None:
                raise ValueError(f"Ambiguous subject code '{code}'; a subject ID is required.")
            return code_to_new.get(code) if code else None

        # 4. Sessions, Assignments, Exams, Attendance, Notes
        for cs in data.get("class_sessions", []):
            sid = _map_subj(cs)
            if sid:
                db.add(
                    ClassSession(
                        subject_id=sid,
                        day_of_week=cs["day_of_week"],
                        start_time=cs["start_time"],
                        end_time=cs["end_time"],
                        room=cs.get("room"),
                        instructor=cs.get("instructor"),
                        session_type=cs.get("session_type", "Lecture"),
                    )
                )

        old_assign_to_new: Dict[int, int] = {}
        for a in data.get("assignments", []):
            sid = _map_subj(a)
            if sid:
                obj = Assignment(
                    subject_id=sid,
                    title=a["title"],
                    description=a.get("description"),
                    due_date=a["due_date"],
                    priority=a.get("priority", "medium"),
                    status=a.get("status", "todo"),
                )
                db.add(obj)
                db.flush()
                if a.get("id") is not None:
                    old_assign_to_new[int(a["id"])] = obj.id

        old_exam_to_new: Dict[int, int] = {}
        for ex in data.get("exams", []):
            sid = _map_subj(ex)
            if sid:
                obj = Exam(
                    subject_id=sid,
                    title=ex["title"],
                    exam_date=ex["exam_date"],
                    start_time=ex["start_time"],
                    end_time=ex.get("end_time"),
                    location=ex.get("location"),
                    weight=ex.get("weight"),
                    notes=ex.get("notes"),
                )
                db.add(obj)
                db.flush()
                if ex.get("id") is not None:
                    old_exam_to_new[int(ex["id"])] = obj.id

        for att in data.get("attendance", []):
            sid = _map_subj(att)
            if sid:
                db.add(
                    AttendanceRecord(
                        subject_id=sid,
                        date=att["date"],
                        status=att.get("status", "present"),
                        session_name=att.get("session_name", "Regular Class"),
                        notes=att.get("notes"),
                    )
                )

        for n in data.get("notes", []):
            db.add(
                Note(
                    semester_id=new_sem.id,
                    subject_id=_map_subj(n),
                    title=n["title"],
                    content=n["content"],
                    tags=n.get("tags"),
                    is_pinned=bool(n.get("is_pinned", False)),
                )
            )

        sr_in = data.get("semester_academic_record")
        if isinstance(sr_in, dict):
            db.add(
                SemesterAcademicRecord(
                    semester_id=new_sem.id,
                    official_gpa=sr_in.get("official_gpa"),
                    official_cgpa=sr_in.get("official_cgpa"),
                    official_earned_credits=sr_in.get("official_earned_credits"),
                    official_attempted_credits=sr_in.get("official_attempted_credits"),
                    official_internal_marks_note=sr_in.get("official_internal_marks_note"),
                    is_official_confirmed=bool(sr_in.get("is_official_confirmed", False)),
                    is_historical_rounded=bool(sr_in.get("is_historical_rounded", False)),
                    notes=sr_in.get("notes"),
                )
            )

        old_res_to_new: Dict[int, int] = {}
        for r in data.get("subject_results", []):
            sid = _map_subj(r)
            if not sid:
                continue
            prev_id = r.get("linked_previous_result_id")
            mapped_prev = old_res_to_new.get(int(prev_id)) if prev_id is not None and int(prev_id) in old_res_to_new else None
            obj = SubjectResult(
                semester_id=new_sem.id,
                subject_id=sid,
                canonical_course_key=r.get("canonical_course_key"),
                linked_previous_result_id=mapped_prev,
                attempt_number=int(r.get("attempt_number", 1)),
                attempt_type=r.get("attempt_type", "regular"),
                exam_date=r.get("exam_date"),
                credits=float(r.get("credits", 3.0)),
                internal_marks_obtained=r.get("internal_marks_obtained"),
                internal_marks_max=r.get("internal_marks_max"),
                external_marks_obtained=r.get("external_marks_obtained"),
                external_marks_max=r.get("external_marks_max"),
                total_marks_obtained=r.get("total_marks_obtained"),
                total_marks_max=r.get("total_marks_max"),
                total_percentage=r.get("total_percentage"),
                grade_letter=r.get("grade_letter"),
                grade_point=r.get("grade_point"),
                is_passed=r.get("is_passed"),
                is_absent=bool(r.get("is_absent", False)),
                is_official=bool(r.get("is_official", True)),
                result_status=r.get("result_status", "pending"),
                notes=r.get("notes"),
            )
            db.add(obj)
            db.flush()
            if r.get("id") is not None:
                old_res_to_new[int(r["id"])] = obj.id

        for ia in data.get("internal_assessments", []):
            sid = _map_subj(ia)
            if not sid:
                continue
            ex_id = ia.get("exam_id")
            as_id = ia.get("assignment_id")
            db.add(
                InternalAssessment(
                    semester_id=new_sem.id,
                    subject_id=sid,
                    exam_id=old_exam_to_new.get(int(ex_id)) if ex_id is not None and int(ex_id) in old_exam_to_new else None,
                    assignment_id=old_assign_to_new.get(int(as_id)) if as_id is not None and int(as_id) in old_assign_to_new else None,
                    title=ia["title"],
                    category=ia.get("category", "continuous_assessment"),
                    assessment_date=ia.get("assessment_date"),
                    max_marks=float(ia["max_marks"]),
                    obtained_marks=ia.get("obtained_marks"),
                    weight=ia.get("weight"),
                    status=ia.get("status", "upcoming"),
                    counts_toward_internal=bool(ia.get("counts_toward_internal", True)),
                    is_official=bool(ia.get("is_official", False)),
                    notes=ia.get("notes"),
                )
            )

        for ce in data.get("calendar_events", []):
            db.add(
                CalendarEvent(
                    semester_id=new_sem.id,
                    subject_id=_map_subj(ce),
                    title=ce["title"],
                    event_type=ce.get("event_type", "personal"),
                    event_date=ce["event_date"],
                    end_date=ce.get("end_date"),
                    start_time=ce.get("start_time"),
                    end_time=ce.get("end_time"),
                    is_all_day=bool(ce.get("is_all_day", True)),
                    location=ce.get("location"),
                    description=ce.get("description"),
                    color=ce.get("color"),
                )
            )

        db.commit()
        db.refresh(new_sem)
        return {
            "semester_id": new_sem.id,
            "semester_name": new_sem.name,
            "subjects_count": len(old_subj_to_new),
        }
    except Exception:
        db.rollback()
        raise
