from datetime import date, timedelta
from fractions import Fraction
from typing import Dict, List, Optional, Set, Tuple
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.models.models import (
    AttendanceRecord,
    CalendarEvent,
    ClassSession,
    Semester,
    Setting,
    StudentProfile,
    Subject,
)
from backend.app.schemas.schemas import (
    AttendanceSimulationOut,
    AttendanceSimulationRequest,
    OverallAttendanceSummary,
    SubjectAttendanceStats,
)
from backend.app.services.calculators.attendance_predictor import (
    ExcusedPolicy,
    calculate_attendance_projection,
    count_remaining_scheduled_sessions,
)
from backend.app.services.semester_service import resolve_semester


def get_warning_threshold(db: Session) -> float:
    setting = db.query(Setting).filter(Setting.key == "attendance_threshold").first()
    if setting and setting.value:
        try:
            val = float(setting.value)
            if 1.0 <= val <= 100.0:
                return val
        except ValueError:
            pass
    profile = db.query(StudentProfile).first()
    if profile and profile.attendance_target and 1.0 <= profile.attendance_target <= 100.0:
        return float(profile.attendance_target)
    return 75.0


def get_attendance_policies(db: Session) -> Tuple[ExcusedPolicy, str]:
    excused_setting = db.query(Setting).filter(Setting.key == "attendance_excused_policy").first()
    excused_policy: ExcusedPolicy = (
        "count_as_attended"
        if excused_setting and excused_setting.value == "count_as_attended"
        else "exclude"
    )
    cancelled_setting = db.query(Setting).filter(Setting.key == "attendance_cancelled_policy").first()
    cancelled_policy = cancelled_setting.value if cancelled_setting and cancelled_setting.value == "exclude" else "exclude"
    return excused_policy, cancelled_policy


def _expand_date_span(start_str: str, end_str: Optional[str]) -> List[str]:
    try:
        d1 = date.fromisoformat(start_str)
        d2 = date.fromisoformat(end_str) if end_str else d1
    except ValueError:
        return []
    if d2 < d1 or (d2 - d1).days > 366:
        return [start_str]
    out: List[str] = []
    cur = d1
    while cur <= d2:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


def _get_semester_excluded_dates(
    db: Session,
    semester_id: int,
) -> Tuple[Set[str], Dict[int, Set[str]]]:
    events = (
        db.query(CalendarEvent)
        .filter(
            CalendarEvent.semester_id == semester_id,
            CalendarEvent.event_type.in_(["holiday", "cancelled_session"]),
        )
        .all()
    )
    holiday_dates: Set[str] = set()
    subject_cancelled_dates: Dict[int, Set[str]] = {}
    for ev in events:
        days = _expand_date_span(ev.event_date, ev.end_date)
        if ev.event_type == "holiday":
            holiday_dates.update(days)
        elif ev.event_type == "cancelled_session":
            if ev.subject_id is not None:
                subject_cancelled_dates.setdefault(ev.subject_id, set()).update(days)
            else:
                holiday_dates.update(days)
    return holiday_dates, subject_cancelled_dates


def _tally_records(records: List[AttendanceRecord]) -> Tuple[int, int, int, int]:
    attended = absent = excused = cancelled = 0
    for r in records:
        st = (r.status or "").lower()
        if st == "present":
            attended += 1
        elif st == "absent":
            absent += 1
        elif st == "excused":
            excused += 1
        elif st == "cancelled":
            cancelled += 1
    return attended, absent, excused, cancelled


def _map_status_label(state: str) -> str:
    if state in ("above_threshold", "at_threshold"):
        return "on_track"
    if state in ("below_threshold", "impossible"):
        return "at_risk"
    if state == "unconfigured":
        return "threshold_unconfigured"
    return "no_records"


def calculate_subject_attendance(
    db: Session,
    subject: Subject,
    warning_threshold: float,
    excused_policy: Optional[ExcusedPolicy] = None,
    semester_obj: Optional[Semester] = None,
    holiday_dates: Optional[Set[str]] = None,
    subject_cancelled_dates: Optional[Set[str]] = None,
) -> SubjectAttendanceStats:
    if excused_policy is None:
        excused_policy, _ = get_attendance_policies(db)

    records = db.query(AttendanceRecord).filter(AttendanceRecord.subject_id == subject.id).all()
    attended, absent, excused, cancelled = _tally_records(records)

    eff_threshold = (
        float(subject.attendance_target_override)
        if subject.attendance_target_override is not None
        else float(warning_threshold)
    )
    is_override = subject.attendance_target_override is not None
    source = "subject_override" if is_override else "global_setting"

    sem = semester_obj or db.query(Semester).filter(Semester.id == subject.semester_id).first()
    sessions = db.query(ClassSession).filter(ClassSession.subject_id == subject.id).all()

    excluded_dates: Set[str] = set()
    if holiday_dates:
        excluded_dates |= holiday_dates
    if subject_cancelled_dates:
        excluded_dates |= subject_cancelled_dates

    remaining_classes: Optional[int] = None
    schedule_note: Optional[str] = None
    if sem and sem.start_date and sem.end_date and sessions:
        remaining_classes = count_remaining_scheduled_sessions(
            [s.day_of_week for s in sessions],
            sem.start_date,
            sem.end_date,
            excluded_dates=excluded_dates,
        )
    elif not sem or not sem.start_date or not sem.end_date:
        schedule_note = "Set semester start and end dates to project remaining scheduled classes."
    elif not sessions:
        schedule_note = "Add weekly timetable sessions for this subject to project remaining classes."

    proj = calculate_attendance_projection(
        attended=attended,
        absent=absent,
        excused=excused,
        cancelled=cancelled,
        threshold_pct=eff_threshold,
        threshold_source=source,
        is_threshold_override=is_override,
        excused_policy=excused_policy,
        remaining_scheduled_classes=remaining_classes,
        schedule_projection_note=schedule_note,
    )

    achievable_in_rem: Optional[bool] = None
    if remaining_classes is not None:
        max_elig = proj.total_eligible + remaining_classes
        if max_elig > 0 and eff_threshold > 0:
            max_att = proj.effective_attended + remaining_classes
            achievable_in_rem = Fraction(max_att, max_elig) >= Fraction(str(eff_threshold)) / 100

    return SubjectAttendanceStats(
        subject_id=subject.id,
        subject_name=subject.name,
        subject_code=subject.code,
        subject_color=subject.color,
        attended=attended,
        absent=absent,
        excused=excused,
        cancelled=cancelled,
        total_eligible=proj.total_eligible,
        percentage=proj.percentage,
        is_warning=proj.is_warning,
        target_threshold=proj.effective_threshold,
        is_custom_threshold=is_override,
        safe_to_miss=proj.safe_to_miss,
        classes_needed_to_recover=proj.classes_needed_to_recover,
        attendance_deficit=proj.attendance_deficit,
        recovery_feasible=proj.recovery_feasible,
        remaining_scheduled_classes=proj.remaining_scheduled_classes,
        projected_max_percentage=proj.max_achievable_percentage,
        achievable_in_remaining=achievable_in_rem,
        projection_note=proj.schedule_projection_note or proj.explanation,
        status_label=_map_status_label(proj.status_state),
    )


def get_overall_attendance_summary(
    db: Session,
    semester_id: Optional[int] = None,
) -> OverallAttendanceSummary:
    threshold = get_warning_threshold(db)
    excused_policy, cancelled_policy = get_attendance_policies(db)
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return OverallAttendanceSummary(
            semester_id=None,
            total_attended=0,
            total_absent=0,
            total_excused=0,
            total_cancelled=0,
            total_eligible=0,
            overall_percentage=None,
            is_warning=False,
            warning_threshold=threshold,
            excused_policy=excused_policy,
            cancelled_policy=cancelled_policy,
            safe_to_miss=0,
            classes_needed_to_recover=0,
            attendance_deficit=0,
            recovery_feasible=True,
            status_label="no_records",
            subjects=[],
        )

    subjects = (
        db.query(Subject)
        .filter(Subject.semester_id == sem.id)
        .order_by(Subject.name)
        .all()
    )
    holiday_dates, subject_cancelled_map = _get_semester_excluded_dates(db, sem.id)

    total_attended = total_absent = total_excused = total_cancelled = 0
    subject_stats: List[SubjectAttendanceStats] = []
    for subj in subjects:
        stats = calculate_subject_attendance(
            db,
            subj,
            threshold,
            excused_policy=excused_policy,
            semester_obj=sem,
            holiday_dates=holiday_dates,
            subject_cancelled_dates=subject_cancelled_map.get(subj.id),
        )
        subject_stats.append(stats)
        total_attended += stats.attended
        total_absent += stats.absent
        total_excused += stats.excused
        total_cancelled += stats.cancelled

    overall_proj = calculate_attendance_projection(
        attended=total_attended,
        absent=total_absent,
        excused=total_excused,
        cancelled=total_cancelled,
        threshold_pct=threshold,
        excused_policy=excused_policy,
    )

    return OverallAttendanceSummary(
        semester_id=sem.id,
        total_attended=total_attended,
        total_absent=total_absent,
        total_excused=total_excused,
        total_cancelled=total_cancelled,
        total_eligible=overall_proj.total_eligible,
        overall_percentage=overall_proj.percentage,
        is_warning=overall_proj.is_warning,
        warning_threshold=threshold,
        excused_policy=excused_policy,
        cancelled_policy=cancelled_policy,
        safe_to_miss=overall_proj.safe_to_miss,
        classes_needed_to_recover=overall_proj.classes_needed_to_recover,
        attendance_deficit=overall_proj.attendance_deficit,
        recovery_feasible=overall_proj.recovery_feasible,
        status_label=_map_status_label(overall_proj.status_state),
        subjects=subject_stats,
    )


def simulate_attendance_projection(
    db: Session,
    req: AttendanceSimulationRequest,
) -> AttendanceSimulationOut:
    """
    Temporary what-if simulation of future attended/missed/excused sessions or hypothetical threshold.
    Strictly read-only: never modifies any AttendanceRecord or Subject row.
    """
    default_threshold = get_warning_threshold(db)
    default_excused, _ = get_attendance_policies(db)
    eff_excused: ExcusedPolicy = (
        "count_as_attended"
        if (req.excused_policy_override or default_excused) == "count_as_attended"
        else "exclude"
    )

    if req.subject_id is not None:
        subj = db.query(Subject).filter(Subject.id == req.subject_id).first()
        if not subj:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
        if req.semester_id is not None and subj.semester_id != req.semester_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found in semester")
        records = db.query(AttendanceRecord).filter(AttendanceRecord.subject_id == subj.id).all()
        attended, absent, excused, cancelled = _tally_records(records)
        eff_threshold = (
            float(req.threshold_override)
            if req.threshold_override is not None
            else (float(subj.attendance_target_override) if subj.attendance_target_override is not None else default_threshold)
        )
        scope = "subject"
        subj_name = subj.name
    else:
        sem = resolve_semester(db, req.semester_id, create_if_missing=False)
        attended = absent = excused = cancelled = 0
        if sem:
            subj_ids = [s.id for s in db.query(Subject).filter(Subject.semester_id == sem.id).all()]
            if subj_ids:
                records = db.query(AttendanceRecord).filter(AttendanceRecord.subject_id.in_(subj_ids)).all()
                attended, absent, excused, cancelled = _tally_records(records)
        eff_threshold = float(req.threshold_override) if req.threshold_override is not None else default_threshold
        scope = "overall"
        subj_name = None

    baseline_proj = calculate_attendance_projection(
        attended=attended,
        absent=absent,
        excused=excused,
        cancelled=cancelled,
        threshold_pct=eff_threshold,
        threshold_source="simulation",
        is_threshold_override=req.threshold_override is not None,
        excused_policy=eff_excused,
    )
    sim_proj = calculate_attendance_projection(
        attended=attended + req.additional_present,
        absent=absent + req.additional_absent,
        excused=excused + req.additional_excused,
        cancelled=cancelled,
        threshold_pct=eff_threshold,
        threshold_source="simulation",
        is_threshold_override=req.threshold_override is not None,
        excused_policy=eff_excused,
    )

    return AttendanceSimulationOut(
        is_simulation=True,
        scope=scope,
        subject_id=req.subject_id,
        subject_name=subj_name,
        baseline_attended=baseline_proj.effective_attended,
        baseline_eligible=baseline_proj.total_eligible,
        baseline_percentage=baseline_proj.percentage,
        simulated_attended=sim_proj.effective_attended,
        simulated_eligible=sim_proj.total_eligible,
        simulated_percentage=sim_proj.percentage,
        target_threshold=sim_proj.effective_threshold,
        is_below_threshold=sim_proj.is_warning,
        safe_to_miss=sim_proj.safe_to_miss,
        classes_needed_to_recover=sim_proj.classes_needed_to_recover,
        attendance_deficit=sim_proj.attendance_deficit,
        recovery_feasible=sim_proj.recovery_feasible,
        status_label=_map_status_label(sim_proj.status_state),
        projection_note=sim_proj.explanation,
    )
