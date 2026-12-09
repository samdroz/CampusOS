from datetime import date, datetime
from decimal import Decimal
from typing import Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from backend.app.models.models import (
    Assignment,
    Exam,
    InternalAssessment,
    Semester,
    Subject,
    SubjectResult,
)
from backend.app.schemas.analytics import (
    AcademicRiskOverviewOut,
    DegreeAnalyticsSummary,
    HistoricalAnalyticsOverviewOut,
    SemesterAnalyticsRow,
    SubjectAnalyticsRow,
)
from backend.app.schemas.performance import (
    InternalExternalPredictorOut,
    InternalExternalPredictorRequest,
)
from backend.app.schemas.schemas import AssignmentOut, ExamOut
from backend.app.services.attendance_service import get_overall_attendance_summary
from backend.app.services.calculators.academic_rules import resolve_subject_effective_rules, round_credits
from backend.app.services.calculators.performance_predictor import (
    compute_semester_performance,
    compute_subject_internal_breakdown,
    predict_internal_external_outcome,
    resolve_semester_rules,
)
from backend.app.services.calculators.risk_engine import evaluate_semester_risks
from backend.app.services.semester_service import resolve_semester


def _find_unresolved_arrears(results: List[SubjectResult], subjects_map: Dict[int, Subject]) -> List[Tuple[int, str, str, int]]:
    by_subj: Dict[int, List[SubjectResult]] = {}
    for res in results:
        by_subj.setdefault(res.subject_id, []).append(res)

    unresolved: List[Tuple[int, str, str, int]] = []
    for subj_id, attempts in by_subj.items():
        has_pass = any(a.is_passed is True or a.result_status == "passed" for a in attempts)
        has_fail = any(a.is_passed is False or a.result_status == "failed" for a in attempts)
        if has_fail and not has_pass:
            subj = subjects_map.get(subj_id)
            if subj:
                unresolved.append((subj.id, subj.code, subj.name, len(attempts)))
    return unresolved


def get_semester_risk_overview(db: Session, semester_id: Optional[int] = None) -> AcademicRiskOverviewOut:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return AcademicRiskOverviewOut(
            semester_id=None,
            semester_name=None,
            overall_health="insufficient_data",
            alerts=[],
            insufficient_data_notes=["Create or select a semester to view academic risk insights."],
        )

    today = date.today()
    today_str = today.isoformat()
    rules, _, _ = resolve_semester_rules(sem)
    att_summary = get_overall_attendance_summary(db, semester_id=sem.id)

    subjects = db.query(Subject).filter(Subject.semester_id == sem.id).order_by(Subject.code.asc()).all()
    subj_map = {s.id: s for s in subjects}

    results = db.query(SubjectResult).filter(SubjectResult.semester_id == sem.id).all()
    assessments = db.query(InternalAssessment).filter(InternalAssessment.semester_id == sem.id).all()

    results_by_subj: Dict[int, List[SubjectResult]] = {}
    for r in results:
        results_by_subj.setdefault(r.subject_id, []).append(r)

    assess_by_subj: Dict[int, List[InternalAssessment]] = {}
    for ia in assessments:
        assess_by_subj.setdefault(ia.subject_id, []).append(ia)

    breakdowns = []
    predictors_by_subj: Dict[int, InternalExternalPredictorOut] = {}
    for subj in subjects:
        s_results = sorted(results_by_subj.get(subj.id, []), key=lambda x: (x.attempt_number, x.id))
        latest_res = s_results[-1] if s_results else None
        s_assess = assess_by_subj.get(subj.id, [])
        bk = compute_subject_internal_breakdown(rules, subj, s_assess, official_result=latest_res)
        breakdowns.append(bk)

        eff_rules = resolve_subject_effective_rules(rules, subj.category or "theory")
        min_overall = eff_rules.passing_requirements.min_overall_percentage
        # Only run passing-feasibility risk when a rule configures min_overall AND internal data exists
        if min_overall is not None and (bk.calculated_internal_percentage is not None or bk.official_internal_obtained is not None):
            pred = predict_internal_external_outcome(
                rules=rules,
                subject=subj,
                assessments=s_assess,
                req=InternalExternalPredictorRequest(
                    subject_id=subj.id,
                    target_overall_percentage=min_overall,
                ),
                official_result=latest_res,
            )
            predictors_by_subj[subj.id] = pred

    raw_assigns = (
        db.query(Assignment).join(Subject).filter(Subject.semester_id == sem.id).all()
    )
    assigns_out = [
        AssignmentOut(
            id=a.id,
            subject_id=a.subject_id,
            semester_id=sem.id,
            title=a.title,
            description=a.description,
            due_date=a.due_date,
            priority=a.priority,
            status=a.status,
            completed_at=a.completed_at,
            created_at=a.created_at,
            updated_at=a.updated_at,
            subject_name=a.subject.name if a.subject else None,
            subject_code=a.subject.code if a.subject else None,
            subject_color=a.subject.color if a.subject else "#6366F1",
            is_overdue=(a.status != "completed" and (a.due_date or "")[:10] < today_str),
        )
        for a in raw_assigns
    ]

    raw_exams = db.query(Exam).join(Subject).filter(Subject.semester_id == sem.id).all()
    exams_out: List[ExamOut] = []
    for e in raw_exams:
        try:
            ex_d = datetime.strptime(e.exam_date, "%Y-%m-%d").date()
            days_rem = (ex_d - today).days
        except ValueError:
            days_rem = 999
        exams_out.append(
            ExamOut(
                id=e.id,
                subject_id=e.subject_id,
                semester_id=sem.id,
                title=e.title,
                exam_date=e.exam_date,
                start_time=e.start_time,
                end_time=e.end_time,
                location=e.location,
                weight=e.weight,
                notes=e.notes,
                created_at=e.created_at,
                subject_name=e.subject.name if e.subject else None,
                subject_code=e.subject.code if e.subject else None,
                subject_color=e.subject.color if e.subject else "#6366F1",
                days_remaining=days_rem,
                is_imminent=(0 <= days_rem <= 3),
                is_past=(days_rem < 0),
            )
        )

    unresolved = _find_unresolved_arrears(results, subj_map)

    return evaluate_semester_risks(
        semester_id=sem.id,
        semester_name=sem.name,
        rules=rules,
        attendance_subjects=att_summary.subjects,
        internal_breakdowns=breakdowns,
        predictors_by_subject=predictors_by_subj,
        assignments=assigns_out,
        exams=exams_out,
        unresolved_arrears=unresolved,
        reference_date=today,
    )


def get_historical_analytics_overview(
    db: Session,
    semester_id: Optional[int] = None,
    subject_id: Optional[int] = None,
) -> HistoricalAnalyticsOverviewOut:
    """
    Computes multi-semester GPA/CGPA progression, attendance trends, internal marks performance,
    assignment completion rates, failed/repeat counts, and degree credit completion without
    duplicating core GPA/CGPA/assessment math or fabricating missing zeros.
    """
    all_semesters = (
        db.query(Semester)
        .order_by(Semester.semester_number.asc().nullslast(), Semester.id.asc())
        .all()
    )
    today_str = date.today().isoformat()
    notes: List[str] = []

    if not all_semesters:
        return HistoricalAnalyticsOverviewOut(
            filtered_semester_id=semester_id,
            filtered_subject_id=subject_id,
            degree_summary=DegreeAnalyticsSummary(),
            semester_trends=[],
            subject_analytics=[],
            notes=["No semesters exist yet. Create a semester to track historical analytics."],
        )

    semester_trends: List[SemesterAnalyticsRow] = []
    subject_analytics: List[SubjectAnalyticsRow] = []

    total_earned_dec = Decimal("0")
    total_attempted_dec = Decimal("0")
    total_assign_all = 0
    total_assign_done = 0
    total_att_attended = 0
    total_att_eligible = 0
    total_failed_attempts = 0
    total_repeated_attempts = 0
    total_unresolved_arrears = 0

    latest_grad_req: Optional[float] = None
    latest_cgpa: Optional[float] = None
    latest_cgpa_label = "insufficient_data"
    latest_cgpa_approx = False
    latest_cgpa_blocked: Optional[str] = None

    for sem in all_semesters:
        rules, _, _ = resolve_semester_rules(sem)
        if rules.graduation_credits_required is not None:
            latest_grad_req = rules.graduation_credits_required

        perf = compute_semester_performance(sem, all_semesters)
        att = get_overall_attendance_summary(db, semester_id=sem.id)
        att_by_subj = {s.subject_id: s for s in att.subjects}

        subjects = db.query(Subject).filter(Subject.semester_id == sem.id).order_by(Subject.code.asc()).all()
        subj_map = {s.id: s for s in subjects}

        results = db.query(SubjectResult).filter(Subject.semester_id if False else SubjectResult.semester_id == sem.id).all()
        assessments = db.query(InternalAssessment).filter(InternalAssessment.semester_id == sem.id).all()
        assigns = db.query(Assignment).join(Subject).filter(Subject.semester_id == sem.id).all()

        results_by_subj: Dict[int, List[SubjectResult]] = {}
        for r in results:
            results_by_subj.setdefault(r.subject_id, []).append(r)

        assess_by_subj: Dict[int, List[InternalAssessment]] = {}
        for ia in assessments:
            assess_by_subj.setdefault(ia.subject_id, []).append(ia)

        failed_cnt = sum(1 for r in results if r.is_passed is False or r.result_status == "failed")
        repeat_cnt = sum(1 for r in results if (r.attempt_number or 1) > 1)
        unresolved_list = _find_unresolved_arrears(results, subj_map)

        total_failed_attempts += failed_cnt
        total_repeated_attempts += repeat_cnt
        total_unresolved_arrears += len(unresolved_list)

        sem_assign_total = len(assigns)
        sem_assign_done = sum(1 for a in assigns if a.status == "completed")
        sem_assign_overdue = sum(
            1 for a in assigns if a.status != "completed" and (a.due_date or "")[:10] < today_str
        )
        assign_pct = (
            round((sem_assign_done / sem_assign_total) * 100.0, 1) if sem_assign_total > 0 else None
        )

        total_assign_all += sem_assign_total
        total_assign_done += sem_assign_done
        total_att_attended += att.total_attended
        total_att_eligible += att.total_eligible

        # Earned/attempted credits for degree summary (prefers official when historical-only/manual)
        sem_earned = (
            perf.official_earned_credits
            if perf.official_earned_credits is not None and perf.earned_credits == 0
            else perf.earned_credits
        )
        sem_attempted = (
            perf.official_earned_credits
            if perf.official_earned_credits is not None and perf.attempted_credits == 0
            else perf.attempted_credits
        )
        total_earned_dec += Decimal(str(sem_earned or 0.0))
        total_attempted_dec += Decimal(str(sem_attempted or 0.0))

        # Subject-level breakdowns & internal marks average (missing never treated as 0)
        internal_pcts: List[float] = []
        for subj in subjects:
            s_results = sorted(results_by_subj.get(subj.id, []), key=lambda x: (x.attempt_number, x.id))
            latest_res = s_results[-1] if s_results else None
            bk = compute_subject_internal_breakdown(
                rules, subj, assess_by_subj.get(subj.id, []), official_result=latest_res
            )
            eff_int = bk.calculated_internal_percentage
            off_int: Optional[float] = None
            if bk.official_internal_obtained is not None and bk.official_internal_max:
                off_int = round((bk.official_internal_obtained / bk.official_internal_max) * 100.0, 2)
                if eff_int is None:
                    eff_int = off_int
            if eff_int is not None:
                internal_pcts.append(eff_int)

            # Include in subject_analytics if matches optional filters
            if (semester_id is None or sem.id == semester_id) and (subject_id is None or subj.id == subject_id):
                s_att = att_by_subj.get(subj.id)
                best_pass = next(
                    (r for r in reversed(s_results) if r.is_passed is True),
                    latest_res,
                )
                result_label: str = (
                    "official"
                    if best_pass and best_pass.is_official
                    else "calculated"
                    if best_pass
                    else "pending"
                )
                subject_analytics.append(
                    SubjectAnalyticsRow(
                        semester_id=sem.id,
                        semester_name=sem.name,
                        subject_id=subj.id,
                        subject_code=subj.code,
                        subject_name=subj.name,
                        credits=float(subj.credits),
                        category=subj.category or "theory",
                        attendance_percentage=s_att.percentage if s_att else None,
                        attendance_is_warning=s_att.is_warning if s_att else False,
                        attendance_threshold=s_att.target_threshold if s_att else None,
                        internal_percentage=bk.calculated_internal_percentage,
                        internal_status_label=bk.status_label,
                        official_internal_percentage=off_int,
                        grade_letter=best_pass.grade_letter if best_pass else None,
                        grade_point=best_pass.grade_point if best_pass else None,
                        is_passed=best_pass.is_passed if best_pass else None,
                        result_source_label=result_label,  # type: ignore[arg-type]
                        attempts_count=len(s_results),
                        has_arrear_history=any(
                            r.is_passed is False or (r.attempt_number or 1) > 1 for r in s_results
                        ),
                    )
                )

        internal_avg = round(sum(internal_pcts) / len(internal_pcts), 2) if internal_pcts else None

        if perf.official_gpa is not None:
            disp_gpa = perf.official_gpa
            gpa_label = "official"
        elif perf.calculated_gpa is not None:
            disp_gpa = perf.calculated_gpa
            gpa_label = "calculated"
        else:
            disp_gpa = None
            gpa_label = "incomplete"

        eff_cgpa = perf.official_cgpa if perf.official_cgpa is not None else perf.calculated_cgpa
        if eff_cgpa is not None:
            latest_cgpa = eff_cgpa
            latest_cgpa_label = perf.cumulative_source_label
            latest_cgpa_approx = perf.cumulative_is_approximate
        if perf.cumulative_blocked_reason:
            latest_cgpa_blocked = perf.cumulative_blocked_reason

        if semester_id is None or sem.id == semester_id:
            semester_trends.append(
                SemesterAnalyticsRow(
                    semester_id=sem.id,
                    semester_name=sem.name,
                    semester_number=sem.semester_number,
                    academic_year=sem.academic_year,
                    status=sem.status,
                    is_current=bool(sem.is_current),
                    is_historical_only=bool(sem.is_historical_only),
                    mode=perf.mode,
                    official_gpa=perf.official_gpa,
                    calculated_gpa=perf.calculated_gpa,
                    display_gpa=disp_gpa,
                    gpa_source_label=gpa_label,  # type: ignore[arg-type]
                    cumulative_cgpa=eff_cgpa,
                    cgpa_source_label=perf.cumulative_source_label,
                    cgpa_is_approximate=perf.cumulative_is_approximate,
                    cgpa_blocked_reason=perf.cumulative_blocked_reason,
                    earned_credits=sem_earned,
                    attempted_credits=sem_attempted,
                    gpa_credits=perf.gpa_credits,
                    attendance_percentage=att.overall_percentage,
                    attendance_threshold=att.warning_threshold,
                    internal_average_percentage=internal_avg,
                    subjects_count=len(subjects),
                    internal_subjects_with_marks=len(internal_pcts),
                    graded_subjects_count=sum(
                        1 for s in subjects if any(r.grade_point is not None or r.grade_letter for r in results_by_subj.get(s.id, []))
                    ),
                    total_assignments=sem_assign_total,
                    completed_assignments=sem_assign_done,
                    overdue_assignments=sem_assign_overdue,
                    assignment_completion_percentage=assign_pct,
                    failed_attempts_count=failed_cnt,
                    repeated_attempts_count=repeat_cnt,
                    unresolved_arrears_count=len(unresolved_list),
                )
            )

    total_earned = round_credits(total_earned_dec)
    total_attempted = round_credits(total_attempted_dec)
    degree_pct: Optional[float] = None
    if latest_grad_req is not None and latest_grad_req > 0:
        degree_pct = min(100.0, round((total_earned / latest_grad_req) * 100.0, 2))
    else:
        notes.append(
            "Total graduation credits required is not configured; degree completion percentage is omitted instead of fabricated."
        )

    if latest_cgpa_blocked:
        notes.append(latest_cgpa_blocked)

    overall_att_pct = (
        round((total_att_attended / total_att_eligible) * 100.0, 1) if total_att_eligible > 0 else None
    )
    overall_assign_pct = (
        round((total_assign_done / total_assign_all) * 100.0, 1) if total_assign_all > 0 else None
    )

    degree_summary = DegreeAnalyticsSummary(
        semesters_count=len(all_semesters),
        completed_semesters_count=sum(1 for s in all_semesters if s.status == "archived"),
        total_earned_credits=total_earned,
        total_attempted_credits=total_attempted,
        graduation_credits_required=latest_grad_req,
        degree_completion_percentage=degree_pct,
        latest_cgpa=latest_cgpa,
        cgpa_source_label=latest_cgpa_label,
        cgpa_is_approximate=latest_cgpa_approx,
        cgpa_blocked_reason=latest_cgpa_blocked,
        overall_attendance_percentage=overall_att_pct,
        overall_assignment_completion_percentage=overall_assign_pct,
        total_failed_attempts=total_failed_attempts,
        total_repeated_attempts=total_repeated_attempts,
        unresolved_arrears_count=total_unresolved_arrears,
    )

    return HistoricalAnalyticsOverviewOut(
        filtered_semester_id=semester_id,
        filtered_subject_id=subject_id,
        degree_summary=degree_summary,
        semester_trends=semester_trends,
        subject_analytics=subject_analytics,
        notes=notes,
    )
