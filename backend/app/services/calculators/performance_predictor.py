"""
Deterministic Phase 3 Calculation Engines:
  - Internal Marks Centre breakdown & aggregation
  - Cross-semester GPA, CGPA, earned-credit deduplication & scale checks
  - Internal & External Examination What-If Predictor
  - GPA & CGPA Target Simulator
All math uses Decimal with explicit rounding from AcademicRulesConfig.
"""

from decimal import Decimal
import json
from typing import Dict, List, Optional, Tuple

from backend.app.models.models import (
    AcademicRegulationProfile,
    AcademicRegulationVersion,
    AssessmentScheme,
    InternalAssessment,
    Semester,
    SemesterAcademicRecord,
    Subject,
    SubjectResult,
)
from backend.app.schemas.performance import (
    GpaTargetSimulatorOut,
    GpaTargetSimulatorRequest,
    InternalExternalPredictorOut,
    InternalExternalPredictorRequest,
    SemesterPerformanceSummaryOut,
    SubjectInternalBreakdownOut,
)
from backend.app.schemas.regulations import (
    AcademicRulesConfig,
    GpaPreviewRequest,
    GpaSubjectEntry,
    PrecisionConfig,
    SubjectRuleOverride,
)
from backend.app.services.calculators.academic_rules import (
    AssessmentComponentScore,
    aggregate_assessments,
    calculate_semester_gpa,
    lookup_grade_mapping,
    resolve_subject_effective_rules,
    round_credits,
    round_decimal,
    to_decimal,
)


def parse_subject_override(raw_json: Optional[str]) -> Optional[SubjectRuleOverride]:
    if not raw_json:
        return None
    try:
        return SubjectRuleOverride.model_validate(json.loads(raw_json))
    except Exception:
        return None


def default_basic_rules() -> AcademicRulesConfig:
    return AcademicRulesConfig(mode="basic", gpa_strategy="manual_only", cgpa_strategy="manual_only")


def resolve_semester_rules(sem: Semester) -> Tuple[AcademicRulesConfig, Optional[str], Optional[str]]:
    if sem.regulation_version_id and sem.regulation_version:
        ver: AcademicRegulationVersion = sem.regulation_version
        prof: Optional[AcademicRegulationProfile] = ver.profile
        rules = AcademicRulesConfig.model_validate(json.loads(ver.rules_json))
        prof_name = prof.name if prof else None
        ver_label = ver.version_label or f"v{ver.version_number}.0"
        return rules, prof_name, ver_label
    return default_basic_rules(), None, None


# ===================== INTERNAL MARKS CENTRE BREAKDOWN =====================
def compute_subject_internal_breakdown(
    rules: AcademicRulesConfig,
    subject: Subject,
    assessments: List[InternalAssessment],
    official_result: Optional[SubjectResult] = None,
    scheme: Optional[AssessmentScheme] = None,
    scheme_source: str = "default",
) -> SubjectInternalBreakdownOut:
    override = parse_subject_override(subject.rule_override_json)
    eff = resolve_subject_effective_rules(rules, subject.category or "theory", override)
    prec = rules.precision

    has_subject_rule_strategy = bool(override and override.assessment_strategy)
    if scheme is not None and (scheme_source == "subject" or not has_subject_rule_strategy):
        strategy = "manual" if scheme.manual_final_only else scheme.calculation_method
    else:
        strategy = eff.assessment_strategy
    best_n_count = (
        scheme.best_n_count
        if scheme is not None and scheme.best_n_count and (scheme_source == "subject" or not has_subject_rule_strategy)
        else eff.best_n_count
    )
    final_max_marks = float(scheme.final_max_marks) if scheme is not None else 100.0
    comp_by_id = {c.id: c for c in scheme.components} if scheme is not None else {}

    applicable_scores: List[AssessmentComponentScore] = []
    graded_count = 0
    missing_count = 0
    absent_count = 0
    excused_cancelled_count = 0
    raw_obtained_sum = Decimal("0")
    raw_max_sum = Decimal("0")
    has_raw_graded = False
    notes: List[str] = []
    manual_official_pct: Optional[float] = None

    if (
        official_result
        and official_result.internal_marks_obtained is not None
        and official_result.internal_marks_max
        and official_result.internal_marks_max > 0
    ):
        pct = (
            to_decimal(official_result.internal_marks_obtained)
            / to_decimal(official_result.internal_marks_max)
        ) * Decimal("100")
        manual_official_pct = float(round_decimal(pct, prec))

    for ia in assessments:
        linked_comp = comp_by_id.get(ia.component_id) if ia.component_id else None
        if linked_comp is not None and (
            linked_comp.is_archived or not linked_comp.is_enabled or not linked_comp.is_included
        ):
            excused_cancelled_count += 1
            continue

        comp_weight = (
            ia.weight
            if ia.weight is not None
            else (linked_comp.weight if linked_comp is not None and linked_comp.weight is not None else ia.max_marks)
        )
        st = (ia.status or "upcoming").lower()
        if st in ("excused", "cancelled", "exempted", "not_applicable") or not ia.counts_toward_internal:
            excused_cancelled_count += 1
            applicable_scores.append(
                AssessmentComponentScore(
                    obtained=0.0,
                    maximum=float(ia.max_marks),
                    weight=float(comp_weight),
                    is_applicable=False,
                    is_completed=False,
                )
            )
            continue

        if st == "absent":
            absent_count += 1
            miss_policy = rules.grading_scale.missing_grade_policy
            if miss_policy == "zero":
                notes.append(f"'{ia.title}': absent counted as 0/{ia.max_marks} per missing_grade_policy=zero.")
                applicable_scores.append(
                    AssessmentComponentScore(
                        obtained=0.0,
                        maximum=float(ia.max_marks),
                        weight=float(comp_weight),
                        is_applicable=True,
                        is_completed=True,
                    )
                )
                raw_max_sum += to_decimal(ia.max_marks)
                has_raw_graded = True
            elif miss_policy == "incomplete_block":
                notes.append(f"'{ia.title}': absent blocks internal calculation per missing_grade_policy.")
            else:
                notes.append(f"'{ia.title}': absent excluded per missing_grade_policy=exclude.")
            continue

        if st in ("upcoming", "awaiting_results") or ia.obtained_marks is None:
            missing_count += 1
            applicable_scores.append(
                AssessmentComponentScore(
                    obtained=0.0,
                    maximum=float(ia.max_marks),
                    weight=float(comp_weight),
                    is_applicable=True,
                    is_completed=False,
                )
            )
            continue

        graded_count += 1
        has_raw_graded = True
        raw_obtained_sum += to_decimal(ia.obtained_marks)
        raw_max_sum += to_decimal(ia.max_marks)
        applicable_scores.append(
            AssessmentComponentScore(
                obtained=float(ia.obtained_marks),
                maximum=float(ia.max_marks),
                weight=float(comp_weight),
                is_applicable=True,
                is_completed=True,
            )
        )

    blocked_by_absent = (
        absent_count > 0 and rules.grading_scale.missing_grade_policy == "incomplete_block"
    )

    calc_pct: Optional[float] = None
    if not blocked_by_absent:
        if strategy == "completion":
            calc_pct = aggregate_assessments(
                applicable_scores,
                strategy="completion",
                precision=prec,
            )
        elif strategy == "manual":
            calc_pct = manual_official_pct
            if calc_pct is None:
                notes.append("Strategy is 'manual'; enter official internal marks to derive percentage.")
        else:
            completed_applicable = [c for c in applicable_scores if c.is_applicable and c.is_completed]
            if completed_applicable:
                calc_pct = aggregate_assessments(
                    completed_applicable,
                    strategy=strategy,
                    best_n_count=best_n_count,
                    normalize_to=eff.normalize_to,
                    threshold_min_percentage=eff.threshold_min_percentage,
                    manual_score=manual_official_pct,
                    precision=prec,
                )
                if calc_pct is not None and strategy != "normalized":
                    calc_pct = min(calc_pct, 100.0)

    is_manual_final = strategy == "manual"
    calc_score: Optional[float] = None
    if calc_pct is not None:
        calc_score = float(
            round_decimal((to_decimal(calc_pct) / Decimal("100")) * to_decimal(final_max_marks), prec)
        )

    if blocked_by_absent:
        status_label = "blocked"
    elif is_manual_final and manual_official_pct is not None:
        status_label = "complete"
    elif len(assessments) == 0:
        status_label = "empty"
    elif missing_count > 0 or (absent_count > 0 and rules.grading_scale.missing_grade_policy == "exclude"):
        status_label = "partial"
    else:
        status_label = "complete"

    return SubjectInternalBreakdownOut(
        subject_id=subject.id,
        subject_code=subject.code,
        subject_name=subject.name,
        subject_category=subject.category or "theory",
        credits=float(subject.credits),
        strategy_used=strategy,
        internal_weight=float(eff.internal_weight),
        external_weight=float(eff.external_weight),
        total_assessments=len(assessments),
        applicable_assessments=graded_count + missing_count,
        graded_count=graded_count,
        missing_count=missing_count,
        absent_count=absent_count,
        excused_cancelled_count=excused_cancelled_count,
        raw_obtained_sum=float(round_decimal(raw_obtained_sum, prec)) if has_raw_graded else None,
        raw_max_sum=float(round_decimal(raw_max_sum, prec)) if has_raw_graded else None,
        calculated_internal_percentage=calc_pct,
        official_internal_obtained=official_result.internal_marks_obtained if official_result else None,
        official_internal_max=official_result.internal_marks_max if official_result else None,
        scheme_id=scheme.id if scheme is not None else None,
        scheme_source=scheme_source,
        final_max_marks=final_max_marks,
        calculated_internal_score=calc_score,
        is_manual_final=is_manual_final,
        is_provisional=(status_label == "partial"),
        status_label=status_label,
        breakdown_notes=notes,
    )


# ===================== CROSS-SEMESTER GPA / CGPA ENGINE =====================
def _result_identity_key(res: SubjectResult) -> str:
    """
    Only groups repeated attempts across semesters when an explicit canonical_course_key
    or linked_previous_result_id exists; otherwise scopes strictly to subject_id so
    matching course codes across different semesters are NOT conflated automatically.
    """
    if res.canonical_course_key:
        return f"canon:{res.canonical_course_key.strip().upper()}"
    return f"subject:{res.subject_id}"


def _resolve_linked_root_map(results: List[SubjectResult]) -> Dict[int, str]:
    by_id = {r.id: r for r in results}
    memo: Dict[int, str] = {}

    def _root(rid: int, seen: set[int]) -> str:
        if rid in memo:
            return memo[rid]
        row = by_id.get(rid)
        if not row:
            return f"id:{rid}"
        if row.canonical_course_key:
            key = f"canon:{row.canonical_course_key.strip().upper()}"
            memo[rid] = key
            return key
        if row.linked_previous_result_id and row.linked_previous_result_id not in seen:
            seen.add(rid)
            key = _root(row.linked_previous_result_id, seen)
            memo[rid] = key
            return key
        key = f"subject:{row.subject_id}"
        memo[rid] = key
        return key

    for r in results:
        _root(r.id, set())
    return memo


def _deduplicate_cross_semester_attempts(
    results: List[SubjectResult],
    policy: str,
) -> Tuple[List[SubjectResult], Decimal]:
    """
    Deduplicates attempts belonging to the same logical subject (via subject_id,
    linked_previous_result_id chain, or explicit canonical_course_key) and returns
    (selected_for_cgpa, earned_credits_deduplicated).
    """
    if not results:
        return [], Decimal("0")

    key_map = _resolve_linked_root_map(results)
    grouped: Dict[str, List[SubjectResult]] = {}
    for r in results:
        grouped.setdefault(key_map.get(r.id, _result_identity_key(r)), []).append(r)

    earned_credits = Decimal("0")
    selected: List[SubjectResult] = []

    for _, attempts in grouped.items():
        ordered = sorted(attempts, key=lambda a: (a.semester_id, a.attempt_number, a.id))
        # Deduplicated earned credits: course credits counted ONCE if ANY attempt passed (and credits > 0)
        passed_attempts = [a for a in ordered if a.is_passed is True and a.credits > 0]
        if passed_attempts:
            earned_credits += to_decimal(passed_attempts[-1].credits)

        if policy == "all_attempts":
            selected.extend(ordered)
        elif policy == "best_attempt":
            def _rank(item: SubjectResult) -> Tuple[int, float, int]:
                p = 1 if item.is_passed else 0
                gp = float(item.grade_point) if item.grade_point is not None else -1.0
                return (p, gp, item.attempt_number)

            selected.append(max(ordered, key=_rank))
        elif policy == "average_attempts":
            valid_gps = [a.grade_point for a in ordered if a.grade_point is not None]
            rep = ordered[-1]
            if valid_gps:
                avg_gp = sum((to_decimal(g) for g in valid_gps), Decimal("0")) / to_decimal(len(valid_gps))
                clone = SubjectResult(
                    id=rep.id,
                    semester_id=rep.semester_id,
                    subject_id=rep.subject_id,
                    attempt_number=rep.attempt_number,
                    attempt_type=rep.attempt_type,
                    credits=rep.credits,
                    grade_letter=rep.grade_letter,
                    grade_point=float(avg_gp),
                    total_percentage=rep.total_percentage,
                    is_passed=any(bool(a.is_passed) for a in ordered) or rep.is_passed,
                    is_absent=rep.is_absent,
                    is_official=rep.is_official,
                    result_status=rep.result_status,
                )
                selected.append(clone)
            else:
                selected.append(rep)
        else:
            # latest_attempt
            selected.append(ordered[-1])

    return selected, earned_credits


def compute_semester_performance(
    target_sem: Semester,
    all_semesters: List[Semester],
) -> SemesterPerformanceSummaryOut:
    """
    Computes semester GPA and cumulative CGPA up through target_sem while strictly
    separating official institutional values from calculated/historical approximations
    and rejecting incompatible grading scales across semesters.
    """
    rules, prof_name, ver_label = resolve_semester_rules(target_sem)
    prec = rules.precision
    notes: List[str] = []

    rec: Optional[SemesterAcademicRecord] = target_sem.academic_record
    official_gpa = rec.official_gpa if rec else None
    official_cgpa = rec.official_cgpa if rec else None
    official_earned = rec.official_earned_credits if rec else None
    is_official_confirmed = bool(rec.is_official_confirmed) if rec else False

    sem_results = list(target_sem.subject_results or [])
    pending_count = sum(1 for r in sem_results if r.result_status in ("pending", "incomplete") and not r.is_absent)

    # 1. Current Semester GPA Calculation (if SubjectResult records exist and rules allow calculation)
    sem_calc_gpa: Optional[float] = None
    sem_attempted = Decimal("0")
    sem_earned = Decimal("0")
    sem_gpa_credits = Decimal("0")
    sem_total_points = Decimal("0")
    blocked_incomplete = False
    blocked_reason: Optional[str] = None

    if sem_results:
        # Build GpaSubjectEntry list per subject (using subject_id to keep distinct attempts under Subject)
        entries: List[GpaSubjectEntry] = []
        for r in sorted(sem_results, key=lambda x: (x.subject_id, x.attempt_number, x.id)):
            subj = r.subject
            entries.append(
                GpaSubjectEntry(
                    code=f"SUBJ_{r.subject_id}",
                    name=subj.name if subj else f"Subject {r.subject_id}",
                    credits=float(r.credits),
                    category=(subj.category if subj and subj.category else "theory"),
                    grade_letter=r.grade_letter,
                    grade_point=r.grade_point,
                    percentage=r.total_percentage,
                    attempt_number=r.attempt_number,
                    is_passed=r.is_passed,
                    is_absent=bool(r.is_absent),
                    is_completed=r.result_status not in ("pending", "incomplete"),
                    rule_override=parse_subject_override(subj.rule_override_json) if subj else None,
                )
            )

        # In Basic mode, allow credit-weighted lookup ONLY if user recorded explicit numeric grade_point values!
        effective_rules = rules
        if rules.mode == "basic" and any(e.grade_point is not None for e in entries):
            effective_rules = rules.model_copy(
                update={"mode": "advanced", "gpa_strategy": "credit_weighted", "cgpa_strategy": "cumulative_credit_weighted"}
            )
            notes.append("Computed semester GPA from manually entered numeric grade points.")

        sem_out = calculate_semester_gpa(effective_rules, GpaPreviewRequest(subjects=entries))
        sem_calc_gpa = sem_out.gpa
        sem_attempted = to_decimal(sem_out.attempted_credits)
        sem_earned = to_decimal(sem_out.earned_credits)
        sem_gpa_credits = to_decimal(sem_out.gpa_credits)
        sem_total_points = to_decimal(sem_out.total_grade_points)
        blocked_incomplete = sem_out.blocked_incomplete
        blocked_reason = sem_out.blocked_reason
        notes.extend(sem_out.notes)

    # 2. Cross-Semester Cumulative CGPA up through target_sem
    ordered_sems = sorted(
        all_semesters,
        key=lambda s: (
            s.semester_number if s.semester_number is not None else 999,
            s.id,
        ),
    )
    target_idx = next((i for i, s in enumerate(ordered_sems) if s.id == target_sem.id), len(ordered_sems) - 1)
    relevant_sems = ordered_sems[: target_idx + 1]

    # Check grading scale compatibility across semesters contributing calculated/regulation results
    scales_seen: set[Tuple[str, float]] = set()
    for s in relevant_sems:
        s_rules, _, _ = resolve_semester_rules(s)
        if s.regulation_version_id is not None or s.subject_results:
            scales_seen.add((s_rules.grading_scale.scale_type, float(s_rules.grading_scale.max_scale)))

    mixed_incompatible = len(scales_seen) > 1
    cum_cgpa: Optional[float] = None
    cum_gpa_credits = Decimal("0")
    cum_earned_credits = Decimal("0")
    cum_source_label = "insufficient_data"
    cum_is_approx = False
    cum_blocked_reason: Optional[str] = None

    if mixed_incompatible:
        cum_source_label = "mixed_incompatible"
        cum_blocked_reason = (
            f"Incompatible grading scales detected across semesters ({sorted(scales_seen)}). "
            "Configure compatible scales or record official CGPA manually."
        )
        notes.append(cum_blocked_reason)
    else:
        all_relevant_results: List[SubjectResult] = []
        hist_points = Decimal("0")
        hist_credits = Decimal("0")
        used_historical_rounded = False

        for s in relevant_sems:
            if s.subject_results:
                all_relevant_results.extend(s.subject_results)
            else:
                s_rec = s.academic_record
                if s_rec and s_rec.official_gpa is not None and s_rec.official_earned_credits is not None and s_rec.official_earned_credits > 0:
                    c_dec = to_decimal(s_rec.official_earned_credits)
                    g_dec = to_decimal(s_rec.official_gpa)
                    hist_credits += c_dec
                    hist_points += c_dec * g_dec
                    cum_earned_credits += c_dec
                    used_historical_rounded = True

        dedup_results, res_earned = _deduplicate_cross_semester_attempts(
            all_relevant_results, rules.repeated_subject_policy
        )
        cum_earned_credits += res_earned

        # Accumulate exact grade points from deduplicated subject results
        res_points = Decimal("0")
        res_gpa_credits = Decimal("0")
        res_simple_sum = Decimal("0")
        res_simple_cnt = 0

        for r in dedup_results:
            if r.semester_id == target_sem.id and blocked_incomplete:
                continue
            s_obj = r.subject
            s_rules, _, _ = resolve_semester_rules(
                next((sm for sm in relevant_sems if sm.id == r.semester_id), target_sem)
            )
            eff = resolve_subject_effective_rules(
                s_rules,
                s_obj.category if s_obj and s_obj.category else "theory",
                parse_subject_override(s_obj.rule_override_json) if s_obj else None,
            )
            cred = to_decimal(r.credits)
            if not eff.is_credit_bearing or cred <= Decimal("0"):
                continue

            mapping = lookup_grade_mapping(s_rules, r.grade_letter, r.total_percentage)
            gp: Optional[Decimal] = None
            is_pass = r.is_passed
            counts_in_gpa = eff.counts_in_gpa
            is_pf = False
            if mapping is not None:
                gp = to_decimal(mapping.grade_point)
                if is_pass is None:
                    is_pass = mapping.is_passing
                is_pf = mapping.is_pass_fail
                if not mapping.counts_in_gpa:
                    counts_in_gpa = False
            elif r.grade_point is not None:
                gp = to_decimal(r.grade_point)

            if is_pf and s_rules.pass_fail_policy == "exclude_from_gpa":
                continue
            if not counts_in_gpa:
                continue
            if r.result_status in ("pending", "incomplete") or r.is_absent or gp is None:
                miss = s_rules.grading_scale.missing_grade_policy
                if miss == "zero":
                    gp = Decimal("0")
                else:
                    continue
            if is_pass is False and s_rules.failed_subject_policy in ("exclude_until_passed", "manual_only"):
                continue

            res_gpa_credits += cred
            res_points += cred * gp
            res_simple_sum += gp
            res_simple_cnt += 1

        total_cum_points = hist_points + res_points
        cum_gpa_credits = hist_credits + res_gpa_credits

        if rules.cgpa_strategy == "semester_gpa_average":
            # Only if strategy explicitly configured; compute weighted from semester GPAs if no manual override
            if cum_gpa_credits > Decimal("0"):
                cum_cgpa = float(round_decimal(total_cum_points / cum_gpa_credits, prec))
        elif cum_gpa_credits > Decimal("0"):
            cum_cgpa = float(round_decimal(total_cum_points / cum_gpa_credits, prec))

        if cum_cgpa is not None:
            if used_historical_rounded:
                cum_source_label = "approximate_historical"
                cum_is_approx = True
                notes.append("Cumulative CGPA combines subject results with historical rounded official semester GPAs.")
            else:
                cum_source_label = "exact_calculated"
        elif is_official_confirmed and (official_cgpa is not None or official_gpa is not None):
            cum_source_label = "official_confirmed"

    # Degree completion % ONLY if graduation_credits_required is configured
    deg_pct: Optional[float] = None
    grad_req = rules.graduation_credits_required
    if grad_req is not None and grad_req > 0:
        best_earned = (
            to_decimal(official_earned)
            if cum_earned_credits == Decimal("0") and official_earned is not None
            else cum_earned_credits
        )
        pct = (best_earned / to_decimal(grad_req)) * Decimal("100")
        deg_pct = float(round_decimal(min(pct, Decimal("100")), prec))

    return SemesterPerformanceSummaryOut(
        semester_id=target_sem.id,
        semester_name=target_sem.name,
        mode=rules.mode,
        regulation_profile_name=prof_name,
        regulation_version_label=ver_label,
        official_gpa=official_gpa,
        official_cgpa=official_cgpa,
        official_earned_credits=official_earned,
        is_official_confirmed=is_official_confirmed,
        calculated_gpa=sem_calc_gpa,
        calculated_cgpa=cum_cgpa,
        attempted_credits=round_credits(sem_attempted),
        earned_credits=round_credits(sem_earned),
        gpa_credits=round_credits(sem_gpa_credits),
        total_grade_points=float(round_decimal(sem_total_points, prec)),
        cumulative_source_label=cum_source_label,
        cumulative_is_approximate=cum_is_approx,
        cumulative_blocked_reason=cum_blocked_reason,
        cumulative_gpa_credits=round_credits(cum_gpa_credits),
        cumulative_earned_credits=round_credits(cum_earned_credits),
        graduation_credits_required=grad_req,
        degree_completion_percentage=deg_pct,
        pending_results_count=pending_count,
        blocked_incomplete=blocked_incomplete,
        blocked_reason=blocked_reason,
        grade_mappings=[gm.model_dump() for gm in rules.grading_scale.grade_mappings],
        notes=notes,
    )


# ===================== INTERNAL & EXTERNAL EXAM PREDICTOR =====================
def predict_internal_external_outcome(
    rules: AcademicRulesConfig,
    subject: Subject,
    assessments: List[InternalAssessment],
    req: InternalExternalPredictorRequest,
    official_result: Optional[SubjectResult] = None,
    scheme: Optional[AssessmentScheme] = None,
    scheme_source: str = "default",
) -> InternalExternalPredictorOut:
    override = parse_subject_override(subject.rule_override_json)
    eff = resolve_subject_effective_rules(rules, subject.category or "theory", override)
    prec = rules.precision
    warnings: List[str] = []

    int_w = to_decimal(eff.internal_weight)
    ext_w = to_decimal(eff.external_weight)
    total_w = int_w + ext_w

    breakdown = compute_subject_internal_breakdown(
        rules,
        subject,
        assessments,
        official_result=official_result,
        scheme=scheme,
        scheme_source=scheme_source,
    )
    cur_int = to_decimal(breakdown.calculated_internal_percentage) if breakdown.calculated_internal_percentage is not None else None
    if cur_int is None and breakdown.official_internal_obtained is not None and breakdown.official_internal_max and breakdown.official_internal_max > 0:
        cur_int = (to_decimal(breakdown.official_internal_obtained) / to_decimal(breakdown.official_internal_max)) * Decimal("100")
        warnings.append(
            f"Using recorded official internal marks ({breakdown.official_internal_obtained}/{breakdown.official_internal_max}) as current internal percentage."
        )

    # Determine graded vs remaining assessment weight ratios
    graded_w = Decimal("0")
    remaining_w = Decimal("0")
    earned_weighted_pct = Decimal("0")
    for ia in assessments:
        st = (ia.status or "upcoming").lower()
        if st in ("excused", "cancelled") or not ia.counts_toward_internal:
            continue
        w = to_decimal(ia.weight if ia.weight is not None else ia.max_marks)
        if st in ("upcoming", "awaiting_results") or ia.obtained_marks is None:
            if st != "absent":
                remaining_w += w
            elif rules.grading_scale.missing_grade_policy == "zero":
                graded_w += w
        else:
            graded_w += w
            pct = (to_decimal(ia.obtained_marks) / to_decimal(ia.max_marks)) * Decimal("100")
            earned_weighted_pct += pct * w

    # Max achievable internal percentage assuming 100% on remaining assessments
    max_int_pct: Optional[Decimal] = None
    if graded_w + remaining_w > Decimal("0"):
        max_int_pct = (earned_weighted_pct + (Decimal("100") * remaining_w)) / (graded_w + remaining_w)
        max_int_pct = min(max_int_pct, Decimal("100"))
    elif cur_int is not None:
        max_int_pct = cur_int

    # Predicted internal percentage
    pred_int_pct: Optional[Decimal] = cur_int
    if req.hypothetical_remaining_internal_percentage is not None and graded_w + remaining_w > Decimal("0"):
        hyp_rem = to_decimal(req.hypothetical_remaining_internal_percentage)
        pred_int_pct = (earned_weighted_pct + (hyp_rem * remaining_w)) / (graded_w + remaining_w)
    elif cur_int is None and req.hypothetical_remaining_internal_percentage is not None:
        pred_int_pct = to_decimal(req.hypothetical_remaining_internal_percentage)

    # Resolve target overall percentage (from explicit target_overall_percentage or absolute grade boundary)
    resolved_target: Optional[Decimal] = (
        to_decimal(req.target_overall_percentage) if req.target_overall_percentage is not None else None
    )
    if resolved_target is None and req.target_grade_letter:
        gm = lookup_grade_mapping(rules, grade_letter=req.target_grade_letter)
        if gm is None or gm.min_percentage is None:
            return InternalExternalPredictorOut(
                subject_id=subject.id,
                subject_code=subject.code,
                subject_name=subject.name,
                mode=rules.mode,
                internal_weight=float(int_w),
                external_weight=float(ext_w),
                current_internal_percentage=float(round_decimal(cur_int, prec)) if cur_int is not None else None,
                predicted_internal_percentage=float(round_decimal(pred_int_pct, prec)) if pred_int_pct is not None else None,
                max_achievable_internal_percentage=float(round_decimal(max_int_pct, prec)) if max_int_pct is not None else None,
                feasibility_status="insufficient_configuration",
                explanation=(
                    f"Cannot predict required marks for grade '{req.target_grade_letter}': "
                    "no absolute minimum percentage boundary is configured (or regulation uses relative grading)."
                ),
                warnings=["Relative or unmapped grades cannot produce exact mark requirements."],
            )
        resolved_target = to_decimal(gm.min_percentage)

    # Check if internal/external weights are valid for overall simulation
    if total_w <= Decimal("0"):
        return InternalExternalPredictorOut(
            subject_id=subject.id,
            subject_code=subject.code,
            subject_name=subject.name,
            mode=rules.mode,
            internal_weight=float(int_w),
            external_weight=float(ext_w),
            current_internal_percentage=float(round_decimal(cur_int, prec)) if cur_int is not None else None,
            feasibility_status="insufficient_configuration",
            explanation="Internal and external weights total 0; configure assessment weightage ratio to predict overall exam marks.",
        )

    # Never silently treat missing/ungraded internal marks as 0%!
    if pred_int_pct is None and cur_int is None:
        return InternalExternalPredictorOut(
            subject_id=subject.id,
            subject_code=subject.code,
            subject_name=subject.name,
            mode=rules.mode,
            internal_weight=float(int_w),
            external_weight=float(ext_w),
            current_internal_percentage=None,
            predicted_internal_percentage=None,
            max_achievable_internal_percentage=float(round_decimal(max_int_pct, prec)) if max_int_pct is not None else None,
            feasibility_status="insufficient_configuration",
            explanation=(
                "Internal marks are missing or ungraded. Record graded assessments, official internal marks, "
                "or enter a hypothetical remaining internal percentage instead of assuming 0%."
            ),
            warnings=["Missing internal marks are never treated as zero."],
        )

    base_int = pred_int_pct if pred_int_pct is not None else cur_int
    if rules.mode == "basic":
        warnings.append(
            f"Using editable {float(int_w):g}:{float(ext_w):g} internal/external weighting (not an institutional official regulation)."
        )

    max_overall: Optional[Decimal] = None
    if max_int_pct is not None:
        max_overall = ((max_int_pct * int_w) + (Decimal("100") * ext_w)) / total_w
    else:
        max_overall = ((Decimal("100") * int_w) + (Decimal("100") * ext_w)) / total_w

    # Projected overall if hypothetical external is supplied
    proj_overall: Optional[Decimal] = None
    proj_grade: Optional[str] = None
    if req.hypothetical_external_percentage is not None:
        hyp_ext = to_decimal(req.hypothetical_external_percentage)
        proj_overall = ((base_int * int_w) + (hyp_ext * ext_w)) / total_w
        gm_proj = lookup_grade_mapping(rules, percentage=float(round_decimal(proj_overall, prec)))
        proj_grade = gm_proj.letter if gm_proj else None

    # Passing threshold checks
    pass_req = eff.passing_requirements
    min_int = to_decimal(pass_req.min_internal_percentage) if pass_req.min_internal_percentage is not None else None
    min_ext = to_decimal(pass_req.min_external_percentage) if pass_req.min_external_percentage is not None else None
    min_ov = to_decimal(pass_req.min_overall_percentage) if pass_req.min_overall_percentage is not None else None

    meets_int = (base_int >= min_int) if min_int is not None else None
    hyp_ext_dec = to_decimal(req.hypothetical_external_percentage) if req.hypothetical_external_percentage is not None else None
    meets_ext = (hyp_ext_dec >= min_ext) if (min_ext is not None and hyp_ext_dec is not None) else None
    meets_ov = (proj_overall >= min_ov) if (min_ov is not None and proj_overall is not None) else None

    # Target requirements calculation
    req_ext_pct: Optional[Decimal] = None
    req_rem_int_pct: Optional[Decimal] = None
    feasible: Optional[bool] = None
    status_str = "no_target_specified"
    explanation = "Adjust internal/external simulation inputs or specify a target to compute requirements."

    effective_target = resolved_target
    if effective_target is not None:
        # Ensure target also respects configured min_overall_percentage if checking passing
        if ext_w > Decimal("0"):
            # Required external = ((target * total_w) - (base_int * int_w)) / ext_w
            needed_ext = ((effective_target * total_w) - (base_int * int_w)) / ext_w
            if min_ext is not None and needed_ext < min_ext:
                needed_ext = min_ext
                warnings.append(f"Minimum separate external pass requires at least {float(min_ext)}%.")
            req_ext_pct = needed_ext

            if min_int is not None and base_int < min_int and max_int_pct is not None and max_int_pct < min_int:
                feasible = False
                status_str = "mathematically_impossible"
                explanation = (
                    f"Mathematically impossible: maximum achievable internal ({float(round_decimal(max_int_pct, prec))}%) "
                    f"is below required internal minimum ({float(min_int)}%)."
                )
            elif needed_ext > Decimal("100"):
                feasible = False
                status_str = "mathematically_impossible"
                explanation = (
                    f"Mathematically impossible with current/predicted internal ({float(round_decimal(base_int, prec))}%): "
                    f"would require {float(round_decimal(needed_ext, prec))}% in external exam (maximum possible is 100%)."
                )
            else:
                feasible = True
                status_str = "feasible"
                clamped_ext = max(Decimal("0"), needed_ext)
                req_ext_pct = clamped_ext
                explanation = (
                    f"Target {float(round_decimal(effective_target, prec))}% requires "
                    f"{float(round_decimal(clamped_ext, prec))}% in external exam."
                )
        elif remaining_w > Decimal("0"):
            # Internal-only course: compute required remaining internal %
            total_possible_w = graded_w + remaining_w
            needed_rem = ((effective_target * total_possible_w) - earned_weighted_pct) / remaining_w
            req_rem_int_pct = needed_rem
            if needed_rem > Decimal("100"):
                feasible = False
                status_str = "mathematically_impossible"
                explanation = (
                    f"Mathematically impossible: would require {float(round_decimal(needed_rem, prec))}% "
                    "across remaining internal assessments."
                )
            else:
                feasible = True
                status_str = "feasible"
                req_rem_int_pct = max(Decimal("0"), needed_rem)
                explanation = (
                    f"Need {float(round_decimal(req_rem_int_pct, prec))}% average on remaining assessments."
                )
        elif cur_int is not None:
            if cur_int >= effective_target:
                feasible = True
                status_str = "feasible"
                explanation = (
                    f"Target {float(round_decimal(effective_target, prec))}% already achieved "
                    f"with {float(round_decimal(cur_int, prec))}% internal score."
                )
            else:
                feasible = False
                status_str = "mathematically_impossible"
                explanation = (
                    f"Mathematically impossible: all assessments are graded at {float(round_decimal(cur_int, prec))}%, "
                    f"below target {float(round_decimal(effective_target, prec))}%."
                )

    return InternalExternalPredictorOut(
        subject_id=subject.id,
        subject_code=subject.code,
        subject_name=subject.name,
        mode=rules.mode,
        internal_weight=float(int_w),
        external_weight=float(ext_w),
        current_internal_percentage=float(round_decimal(cur_int, prec)) if cur_int is not None else None,
        predicted_internal_percentage=float(round_decimal(pred_int_pct, prec)) if pred_int_pct is not None else None,
        max_achievable_internal_percentage=float(round_decimal(max_int_pct, prec)) if max_int_pct is not None else None,
        max_achievable_overall_percentage=float(round_decimal(max_overall, prec)) if max_overall is not None else None,
        resolved_target_percentage=float(round_decimal(effective_target, prec)) if effective_target is not None else None,
        required_remaining_internal_percentage=float(round_decimal(req_rem_int_pct, prec)) if req_rem_int_pct is not None else None,
        required_external_percentage=float(round_decimal(req_ext_pct, prec)) if req_ext_pct is not None else None,
        projected_overall_percentage=float(round_decimal(proj_overall, prec)) if proj_overall is not None else None,
        projected_grade_letter=proj_grade,
        meets_internal_pass=meets_int,
        meets_external_pass=meets_ext,
        meets_overall_pass=meets_ov,
        target_feasible=feasible,
        feasibility_status=status_str,  # type: ignore[arg-type]
        explanation=explanation,
        warnings=warnings,
    )


# ===================== GPA / CGPA TARGET SIMULATOR =====================
def simulate_gpa_target(
    rules: AcademicRulesConfig,
    prior_sem_summary: SemesterPerformanceSummaryOut,
    prior_total_points: Decimal,
    prior_total_credits: Decimal,
    req: GpaTargetSimulatorRequest,
) -> GpaTargetSimulatorOut:
    prec = rules.precision
    warnings: List[str] = []

    if prior_sem_summary.cumulative_source_label == "mixed_incompatible":
        return GpaTargetSimulatorOut(
            semester_id=req.semester_id,
            feasibility_status="insufficient_configuration",
            explanation="Cannot simulate cumulative CGPA across semesters with incompatible grading scales.",
            warnings=[prior_sem_summary.cumulative_blocked_reason or "Incompatible grading scales."],
        )

    entries: List[GpaSubjectEntry] = []
    for c in req.hypothetical_courses:
        gp = c.grade_point
        if gp is None and c.grade_letter:
            gm = lookup_grade_mapping(rules, grade_letter=c.grade_letter)
            if gm is None:
                warnings.append(f"Grade letter '{c.grade_letter}' for {c.code} has no mapped grade point.")
            else:
                gp = gm.grade_point
        entries.append(
            GpaSubjectEntry(
                code=c.code,
                name=c.name,
                credits=c.credits,
                grade_letter=c.grade_letter,
                grade_point=gp,
                is_passed=c.is_passed,
                is_completed=gp is not None,
            )
        )

    # Calculate hypothetical semester GPA (allow numeric grade_points even in basic mode!)
    calc_rules = rules
    if rules.mode == "basic" and any(e.grade_point is not None for e in entries):
        calc_rules = rules.model_copy(
            update={"mode": "advanced", "gpa_strategy": "credit_weighted", "cgpa_strategy": "cumulative_credit_weighted"}
        )

    hyp_out = calculate_semester_gpa(
        calc_rules,
        GpaPreviewRequest(
            subjects=entries,
            prior_total_credits=float(prior_total_credits),
            prior_total_grade_points=float(prior_total_points),
        ),
    )

    hyp_sem_cred = to_decimal(hyp_out.gpa_credits)
    hyp_sem_pts = to_decimal(hyp_out.total_grade_points)

    req_future_gpa: Optional[Decimal] = None
    achievable: Optional[bool] = None
    status_str = "no_target_specified"
    explanation = "Simulated hypothetical GPA without altering any stored academic records."

    if req.target_cgpa is not None:
        target_dec = to_decimal(req.target_cgpa)
        if req.future_credits is None:
            status_str = "insufficient_configuration"
            explanation = "Provide upcoming remaining credits explicitly to calculate required future GPA (never fabricated)."
        else:
            fut_cred = to_decimal(req.future_credits)
            cur_total_cred = prior_total_credits + hyp_sem_cred
            cur_total_pts = prior_total_points + hyp_sem_pts
            needed_future_pts = target_dec * (cur_total_cred + fut_cred) - cur_total_pts
            req_gpa_raw = needed_future_pts / fut_cred
            max_scale = to_decimal(rules.grading_scale.max_scale)

            if req_gpa_raw > max_scale:
                req_future_gpa = req_gpa_raw
                achievable = False
                status_str = "mathematically_impossible"
                explanation = (
                    f"Target CGPA {float(round_decimal(target_dec, prec))} requires future GPA "
                    f"{float(round_decimal(req_gpa_raw, prec))}, which exceeds maximum scale ({float(max_scale)})."
                )
            else:
                req_future_gpa = max(Decimal("0"), req_gpa_raw)
                achievable = True
                status_str = "achievable"
                explanation = (
                    f"Target CGPA {float(round_decimal(target_dec, prec))} is achievable with an average "
                    f"GPA of {float(round_decimal(req_future_gpa, prec))} across the next {float(fut_cred)} credits."
                )

    return GpaTargetSimulatorOut(
        semester_id=req.semester_id,
        hypothetical_semester_gpa=hyp_out.gpa,
        hypothetical_cumulative_cgpa=hyp_out.cgpa,
        hypothetical_semester_credits=hyp_out.gpa_credits,
        required_future_gpa=float(round_decimal(req_future_gpa, prec)) if req_future_gpa is not None else None,
        target_cgpa=req.target_cgpa,
        future_credits=req.future_credits,
        target_achievable=achievable,
        feasibility_status=status_str,  # type: ignore[arg-type]
        explanation=explanation,
        warnings=warnings,
    )
