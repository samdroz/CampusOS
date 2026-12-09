"""
Deterministic Phase 5 Academic Risk Engine.

Evaluates attendance standing, internal marks against configured passing rules,
external target feasibility, overdue/upcoming assignments, imminent examinations,
and unresolved failed/arrear attempts using transparent deterministic rules.
Missing or unconfigured data is reported as insufficient_data rather than failure.
"""

from datetime import date
from typing import Dict, List, Optional, Tuple

from backend.app.schemas.analytics import AcademicRiskAlert, AcademicRiskOverviewOut
from backend.app.schemas.performance import (
    InternalExternalPredictorOut,
    SubjectInternalBreakdownOut,
)
from backend.app.schemas.regulations import AcademicRulesConfig
from backend.app.schemas.schemas import (
    AssignmentOut,
    ExamOut,
    SubjectAttendanceStats,
)
from backend.app.services.calculators.academic_rules import resolve_subject_effective_rules


_SEVERITY_ORDER = {"high": 0, "medium": 1, "info": 2}


def evaluate_semester_risks(
    semester_id: int,
    semester_name: str,
    rules: AcademicRulesConfig,
    attendance_subjects: List[SubjectAttendanceStats],
    internal_breakdowns: List[SubjectInternalBreakdownOut],
    predictors_by_subject: Dict[int, InternalExternalPredictorOut],
    assignments: List[AssignmentOut],
    exams: List[ExamOut],
    unresolved_arrears: List[Tuple[int, str, str, int]],  # (subject_id, code, name, attempt_count)
    reference_date: Optional[date] = None,
) -> AcademicRiskOverviewOut:
    today = reference_date or date.today()
    today_str = today.isoformat()
    alerts_by_uid: Dict[str, AcademicRiskAlert] = {}
    insufficient_notes: List[str] = []

    def add_alert(alert: AcademicRiskAlert) -> None:
        if alert.uid not in alerts_by_uid:
            alerts_by_uid[alert.uid] = alert

    # 1. Attendance Risks (below configured threshold or impossible recovery)
    no_att_count = 0
    for att in attendance_subjects:
        if att.total_eligible == 0 or att.percentage is None:
            no_att_count += 1
            continue
        if att.is_warning:
            thresh = att.target_threshold or 75.0
            if att.recovery_feasible is False or att.classes_needed_to_recover is None:
                add_alert(
                    AcademicRiskAlert(
                        uid=f"att-{att.subject_id}",
                        severity="high",
                        category="attendance",
                        semester_id=semester_id,
                        semester_name=semester_name,
                        subject_id=att.subject_id,
                        subject_code=att.subject_code,
                        subject_name=att.subject_name,
                        title=f"Attendance target ({thresh:g}%) unreachable in {att.subject_code}",
                        reason=(
                            f"Current attendance is {att.percentage:.1f}% ({att.attended}/{att.total_eligible} eligible), "
                            f"below your configured {thresh:g}% threshold and mathematically unreachable with current rule."
                        ),
                        supporting_metric=f"{att.percentage:.1f}% < {thresh:g}%",
                        suggested_action="Review attendance policy or contact your faculty advisor about condonation/excused records.",
                        deep_link_tab="attendance",
                    )
                )
            else:
                needed = att.classes_needed_to_recover
                sev = "high" if (att.target_threshold or 75.0) - att.percentage >= 10.0 else "medium"
                add_alert(
                    AcademicRiskAlert(
                        uid=f"att-{att.subject_id}",
                        severity=sev,  # type: ignore[arg-type]
                        category="attendance",
                        semester_id=semester_id,
                        semester_name=semester_name,
                        subject_id=att.subject_id,
                        subject_code=att.subject_code,
                        subject_name=att.subject_name,
                        title=f"Low attendance in {att.subject_code} ({att.percentage:.1f}%)",
                        reason=(
                            f"Attendance is {att.percentage:.1f}% ({att.attended}/{att.total_eligible}), "
                            f"below the {thresh:g}% requirement (deficit: {att.attendance_deficit or 0})."
                        ),
                        supporting_metric=f"Need {needed} consecutive present",
                        suggested_action=f"Attend the next {needed} consecutive class{'es' if needed != 1 else ''} in {att.subject_code}.",
                        deep_link_tab="attendance",
                    )
                )
    if no_att_count > 0:
        insufficient_notes.append(
            f"{no_att_count} course{'s' if no_att_count != 1 else ''} ha{'ve' if no_att_count != 1 else 's'} no attendance logs yet (not flagged as risk)."
        )

    # 2. Internal Marks & External Target Feasibility Risks
    for bk in internal_breakdowns:
        eff_rules = resolve_subject_effective_rules(rules, bk.subject_category or "theory")
        min_int = eff_rules.passing_requirements.min_internal_percentage
        current_int = bk.calculated_internal_percentage
        if current_int is None and bk.official_internal_obtained is not None and bk.official_internal_max:
            current_int = round((bk.official_internal_obtained / bk.official_internal_max) * 100.0, 2)

        if min_int is not None and current_int is not None and current_int < min_int:
            add_alert(
                AcademicRiskAlert(
                    uid=f"int-{bk.subject_id}",
                    severity="high",
                    category="internal_marks",
                    semester_id=semester_id,
                    semester_name=semester_name,
                    subject_id=bk.subject_id,
                    subject_code=bk.subject_code,
                    subject_name=bk.subject_name,
                    title=f"Internal marks below passing minimum in {bk.subject_code}",
                    reason=(
                        f"Current internal score is {current_int:.1f}% which is below the configured "
                        f"{min_int:g}% internal passing minimum."
                    ),
                    supporting_metric=f"{current_int:.1f}% < {min_int:g}%",
                    suggested_action=f"Focus on remaining internal assessments or verify marks in {bk.subject_code}.",
                    deep_link_tab="internal-marks",
                )
            )

        pred = predictors_by_subject.get(bk.subject_id)
        if pred and pred.feasibility_status == "mathematically_impossible":
            req_ext = pred.required_external_percentage
            add_alert(
                AcademicRiskAlert(
                    uid=f"target-{bk.subject_id}",
                    severity="high",
                    category="target",
                    semester_id=semester_id,
                    semester_name=semester_name,
                    subject_id=bk.subject_id,
                    subject_code=bk.subject_code,
                    subject_name=bk.subject_name,
                    title=f"Passing overall requirement unreachable in {bk.subject_code}",
                    reason=pred.explanation,
                    supporting_metric=(f"Req ext: {req_ext:.1f}%" if req_ext is not None else "Unachievable"),
                    suggested_action="Review remaining internal weightage or passing thresholds in Academic Rules.",
                    deep_link_tab="internal-marks",
                )
            )
        elif pred and pred.required_external_percentage is not None and pred.required_external_percentage >= 80.0:
            add_alert(
                AcademicRiskAlert(
                    uid=f"target-stretch-{bk.subject_id}",
                    severity="medium",
                    category="target",
                    semester_id=semester_id,
                    semester_name=semester_name,
                    subject_id=bk.subject_id,
                    subject_code=bk.subject_code,
                    subject_name=bk.subject_name,
                    title=f"High external score needed in {bk.subject_code}",
                    reason=(
                        f"To satisfy configured passing requirements, {bk.subject_code} requires at least "
                        f"{pred.required_external_percentage:.1f}% in the external examination."
                    ),
                    supporting_metric=f"Need ≥ {pred.required_external_percentage:.1f}% ext",
                    suggested_action="Prioritize exam preparation for this course.",
                    deep_link_tab="internal-marks",
                )
            )

    if rules.mode == "basic":
        insufficient_notes.append(
            "Basic academic mode active: internal/external passing-threshold risk checks are skipped unless configured in Academic Rules."
        )

    # 3. Unresolved Failed Subjects / Arrears
    for subj_id, code, name, attempt_cnt in unresolved_arrears:
        add_alert(
            AcademicRiskAlert(
                uid=f"arrear-{subj_id}",
                severity="high",
                category="arrears",
                semester_id=semester_id,
                semester_name=semester_name,
                subject_id=subj_id,
                subject_code=code,
                subject_name=name,
                title=f"Unresolved failed / arrear attempt in {code}",
                reason=(
                    f"{code} ({name}) has {attempt_cnt} recorded attempt(s) without a passing grade."
                ),
                supporting_metric="Arrear pending",
                suggested_action="Record a supplementary/arrear attempt or review result status in Performance.",
                deep_link_tab="performance",
            )
        )

    # 4. Overdue & Imminent Assignments (next 3 days)
    for assign in assignments:
        if assign.status == "completed":
            continue
        due_only = (assign.due_date or "")[:10]
        if len(due_only) != 10:
            continue
        if due_only < today_str:
            add_alert(
                AcademicRiskAlert(
                    uid=f"assign-overdue-{assign.id}",
                    severity="high",
                    category="assignment",
                    semester_id=semester_id,
                    semester_name=semester_name,
                    subject_id=assign.subject_id,
                    subject_code=assign.subject_code,
                    subject_name=assign.subject_name,
                    title=f"Overdue assignment: {assign.title}",
                    reason=f"Due {due_only} for {assign.subject_code or 'course'} and still marked {assign.status.replace('_', ' ')}.",
                    supporting_metric=f"Due {due_only}",
                    suggested_action="Complete or update this assignment status immediately.",
                    deep_link_tab="assignments",
                )
            )
        else:
            try:
                days_left = (date.fromisoformat(due_only) - today).days
            except ValueError:
                continue
            if 0 <= days_left <= 3:
                add_alert(
                    AcademicRiskAlert(
                        uid=f"assign-due-{assign.id}",
                        severity="medium",
                        category="assignment",
                        semester_id=semester_id,
                        semester_name=semester_name,
                        subject_id=assign.subject_id,
                        subject_code=assign.subject_code,
                        subject_name=assign.subject_name,
                        title=f"Assignment due soon: {assign.title}",
                        reason=f"Due in {days_left} day{'s' if days_left != 1 else ''} ({due_only}).",
                        supporting_metric=("Due today" if days_left == 0 else f"In {days_left}d"),
                        suggested_action="Finish and submit before the deadline.",
                        deep_link_tab="assignments",
                    )
                )

    # 5. Imminent Examinations (next 7 days)
    for ex in exams:
        if ex.is_past:
            continue
        if 0 <= ex.days_remaining <= 7:
            sev: str = "medium" if ex.days_remaining <= 3 else "info"
            add_alert(
                AcademicRiskAlert(
                    uid=f"exam-{ex.id}",
                    severity=sev,  # type: ignore[arg-type]
                    category="exam",
                    semester_id=semester_id,
                    semester_name=semester_name,
                    subject_id=ex.subject_id,
                    subject_code=ex.subject_code,
                    subject_name=ex.subject_name,
                    title=f"Upcoming exam: {ex.title}",
                    reason=(
                        f"Scheduled on {ex.exam_date} at {ex.start_time}"
                        f"{f' ({ex.location})' if ex.location else ''}."
                    ),
                    supporting_metric=("Today" if ex.days_remaining == 0 else f"In {ex.days_remaining}d"),
                    suggested_action="Review syllabus and check required exam marks.",
                    deep_link_tab="exams",
                )
            )

    alerts = sorted(
        alerts_by_uid.values(),
        key=lambda a: (_SEVERITY_ORDER.get(a.severity, 9), a.category, a.uid),
    )

    high_cnt = sum(1 for a in alerts if a.severity == "high")
    med_cnt = sum(1 for a in alerts if a.severity == "medium")
    info_cnt = sum(1 for a in alerts if a.severity == "info")

    if high_cnt > 0:
        overall = "at_risk"
    elif med_cnt > 0 or info_cnt > 0:
        overall = "attention_needed"
    elif not attendance_subjects and not assignments and not exams and not internal_breakdowns:
        overall = "insufficient_data"
    else:
        overall = "healthy"

    return AcademicRiskOverviewOut(
        semester_id=semester_id,
        semester_name=semester_name,
        overall_health=overall,
        high_risk_count=high_cnt,
        medium_risk_count=med_cnt,
        info_count=info_cnt,
        alerts=alerts,
        insufficient_data_notes=insufficient_notes,
    )
