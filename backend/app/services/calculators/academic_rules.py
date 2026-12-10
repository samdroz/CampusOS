"""
Deterministic Academic Rules Engine.

All calculations use Python's `decimal.Decimal` with explicit precision and rounding
modes so fractional credits (e.g. 0.5, 1.5), weighted GPAs, and CGPA aggregations
produce exact, repeatable, offline results across all platforms.
"""

from decimal import Decimal, ROUND_CEILING, ROUND_DOWN, ROUND_FLOOR, ROUND_HALF_EVEN, ROUND_HALF_UP
from typing import Dict, List, Optional, Tuple
from pydantic import BaseModel

from backend.app.schemas.regulations import (
    AcademicRulesConfig,
    CourseCategoryRule,
    GpaPreviewOut,
    GpaPreviewRequest,
    GpaSubjectEntry,
    GradeMappingRule,
    PassingRequirementsConfig,
    PrecisionConfig,
    RoundingMode,
    SubjectRuleOverride,
)

_ROUNDING_MAP: Dict[RoundingMode, str] = {
    "half_up": ROUND_HALF_UP,
    "half_even": ROUND_HALF_EVEN,
    "truncate": ROUND_DOWN,
    "ceiling": ROUND_CEILING,
    "floor": ROUND_FLOOR,
}


def to_decimal(value: float | int | str | Decimal) -> Decimal:
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def round_decimal(value: Decimal, precision: PrecisionConfig) -> Decimal:
    quant = Decimal("1") if precision.decimal_places == 0 else Decimal(f"1.{'0' * precision.decimal_places}")
    mode = _ROUNDING_MAP.get(precision.rounding_mode, ROUND_HALF_UP)
    return value.quantize(quant, rounding=mode)


def round_credits(value: Decimal) -> float:
    """Preserves fractional credits up to 3 decimal places independently of GPA display precision."""
    return float(value.quantize(Decimal("1.000"), rounding=ROUND_HALF_UP))


class EffectiveSubjectRules(BaseModel):
    counts_in_gpa: bool
    is_credit_bearing: bool
    internal_weight: float
    external_weight: float
    assessment_strategy: str
    best_n_count: Optional[int] = None
    normalize_to: Optional[float] = None
    threshold_min_percentage: Optional[float] = None
    passing_requirements: PassingRequirementsConfig


def resolve_subject_effective_rules(
    rules: AcademicRulesConfig,
    category_key: str = "theory",
    override: Optional[SubjectRuleOverride] = None,
) -> EffectiveSubjectRules:
    cat_map: Dict[str, CourseCategoryRule] = {c.key: c for c in rules.course_categories}
    cat = cat_map.get(category_key)

    eff = EffectiveSubjectRules(
        counts_in_gpa=cat.counts_in_gpa if cat else True,
        is_credit_bearing=cat.is_credit_bearing if cat else True,
        internal_weight=cat.internal_weight if cat else rules.assessment_ratio.internal_weight,
        external_weight=cat.external_weight if cat else rules.assessment_ratio.external_weight,
        assessment_strategy=cat.default_assessment_strategy if cat else "weighted_average",
        best_n_count=cat.best_n_count if cat else None,
        normalize_to=cat.normalize_to if cat else None,
        threshold_min_percentage=cat.threshold_min_percentage if cat else None,
        passing_requirements=cat.passing_requirements if cat else rules.passing_requirements,
    )
    if override:
        if override.is_credit_bearing is not None:
            eff.is_credit_bearing = override.is_credit_bearing
        if override.counts_in_gpa is not None:
            eff.counts_in_gpa = override.counts_in_gpa
        if not eff.is_credit_bearing:
            eff.counts_in_gpa = False
        if override.internal_weight is not None and override.external_weight is not None:
            eff.internal_weight = override.internal_weight
            eff.external_weight = override.external_weight
        if override.assessment_strategy is not None:
            eff.assessment_strategy = override.assessment_strategy
        if override.best_n_count is not None:
            eff.best_n_count = override.best_n_count
        if override.normalize_to is not None:
            eff.normalize_to = override.normalize_to
        if override.threshold_min_percentage is not None:
            eff.threshold_min_percentage = override.threshold_min_percentage
        if override.passing_requirements is not None:
            eff.passing_requirements = override.passing_requirements
    return eff


class AssessmentComponentScore(BaseModel):
    obtained: float
    maximum: float
    weight: float = 1.0
    is_applicable: bool = True
    is_completed: bool = True


def aggregate_assessments(
    components: List[AssessmentComponentScore],
    strategy: str,
    best_n_count: Optional[int] = None,
    normalize_to: Optional[float] = None,
    threshold_min_percentage: Optional[float] = None,
    manual_score: Optional[float] = None,
    precision: Optional[PrecisionConfig] = None,
) -> Optional[float]:
    """
    Deterministically computes aggregate percentage/score using one of the 9 supported
    assessment aggregation strategies:
      simple_average, weighted_average, best_n, sum_applicable,
      normalized, direct, threshold, completion, manual.
    Returns percentage (0..100 or normalized target), or None if no score can be derived.
    """
    prec = precision or PrecisionConfig()
    applicable = [c for c in components if c.is_applicable and c.maximum > 0]

    if strategy == "manual":
        if manual_score is None:
            return None
        return float(round_decimal(to_decimal(manual_score), prec))

    if strategy == "completion":
        if not components:
            return None
        applicable_all = [c for c in components if c.is_applicable]
        if not applicable_all:
            return None
        done = sum(1 for c in applicable_all if c.is_completed)
        pct = (to_decimal(done) / to_decimal(len(applicable_all))) * Decimal("100")
        return float(round_decimal(pct, prec))

    if not applicable:
        return None

    percentages = [(to_decimal(c.obtained) / to_decimal(c.maximum)) * Decimal("100") for c in applicable]

    if strategy == "simple_average":
        avg = sum(percentages, Decimal("0")) / to_decimal(len(percentages))
        return float(round_decimal(avg, prec))

    if strategy == "weighted_average":
        total_w = sum((to_decimal(c.weight) for c in applicable), Decimal("0"))
        if total_w <= Decimal("0"):
            avg = sum(percentages, Decimal("0")) / to_decimal(len(percentages))
            return float(round_decimal(avg, prec))
        weighted_sum = sum((pct * to_decimal(c.weight) for pct, c in zip(percentages, applicable)), Decimal("0"))
        return float(round_decimal(weighted_sum / total_w, prec))

    if strategy == "best_n":
        n = max(1, min(best_n_count or len(percentages), len(percentages)))
        top_n = sorted(percentages, reverse=True)[:n]
        avg = sum(top_n, Decimal("0")) / to_decimal(n)
        return float(round_decimal(avg, prec))

    if strategy == "highest":
        return float(round_decimal(max(percentages), prec))

    if strategy == "sum_applicable":
        tot_obt = sum((to_decimal(c.obtained) for c in applicable), Decimal("0"))
        tot_max = sum((to_decimal(c.maximum) for c in applicable), Decimal("0"))
        if tot_max <= Decimal("0"):
            return None
        pct = (tot_obt / tot_max) * Decimal("100")
        return float(round_decimal(pct, prec))

    if strategy == "normalized":
        tot_obt = sum((to_decimal(c.obtained) for c in applicable), Decimal("0"))
        tot_max = sum((to_decimal(c.maximum) for c in applicable), Decimal("0"))
        target = to_decimal(normalize_to or 100.0)
        if tot_max <= Decimal("0"):
            return None
        scaled = (tot_obt / tot_max) * target
        return float(round_decimal(scaled, prec))

    if strategy == "direct":
        # Direct score from single applicable assessment component (e.g. external exam or project jury)
        pct = percentages[0]
        return float(round_decimal(pct, prec))

    if strategy == "threshold":
        avg = sum(percentages, Decimal("0")) / to_decimal(len(percentages))
        thresh = to_decimal(threshold_min_percentage if threshold_min_percentage is not None else 50.0)
        return 100.0 if avg >= thresh else 0.0

    raise ValueError(f"Unsupported assessment aggregation strategy: {strategy}")


def lookup_grade_mapping(
    rules: AcademicRulesConfig,
    grade_letter: Optional[str] = None,
    percentage: Optional[float] = None,
) -> Optional[GradeMappingRule]:
    if grade_letter:
        target = grade_letter.strip().upper()
        for gm in rules.grading_scale.grade_mappings:
            if gm.letter.upper() == target:
                return gm
    if percentage is not None:
        for gm in rules.grading_scale.grade_mappings:
            if gm.min_percentage is not None and gm.max_percentage is not None:
                if gm.min_percentage <= percentage <= gm.max_percentage:
                    return gm
    return None


def _select_attempts(
    entries: List[GpaSubjectEntry],
    policy: str,
) -> List[GpaSubjectEntry]:
    """Resolves multiple attempts of the same course code according to repeated_subject_policy."""
    if policy == "all_attempts":
        return list(entries)

    grouped: Dict[str, List[GpaSubjectEntry]] = {}
    for e in entries:
        grouped.setdefault(e.code.strip().upper(), []).append(e)

    selected: List[GpaSubjectEntry] = []
    for code, attempts in grouped.items():
        if len(attempts) == 1:
            selected.append(attempts[0])
            continue
        ordered = sorted(attempts, key=lambda x: x.attempt_number)
        if policy == "latest_attempt":
            selected.append(ordered[-1])
        elif policy == "best_attempt":
            def _rank(item: GpaSubjectEntry) -> Tuple[int, float, int]:
                passed_flag = 1 if item.is_passed else 0
                gp = item.grade_point if item.grade_point is not None else -1.0
                return (passed_flag, gp, item.attempt_number)

            selected.append(max(ordered, key=_rank))
        elif policy == "average_attempts":
            valid_gps = [a.grade_point for a in ordered if a.grade_point is not None]
            latest = ordered[-1].model_copy()
            if valid_gps:
                avg_gp = sum(to_decimal(g) for g in valid_gps) / to_decimal(len(valid_gps))
                latest.grade_point = float(avg_gp)
            selected.append(latest)
        else:
            selected.append(ordered[-1])
    return selected


def calculate_semester_gpa(
    rules: AcademicRulesConfig,
    request: GpaPreviewRequest,
) -> GpaPreviewOut:
    """
    Deterministic semester GPA and cumulative CGPA preview using configured AcademicRulesConfig.
    Preserves fractional credits and refuses to fabricate degree completion % when
    graduation_credits_required is unconfigured.
    """
    prec = rules.precision
    notes: List[str] = []

    if rules.mode == "basic" or rules.gpa_strategy == "manual_only":
        attempted = sum((to_decimal(s.credits) for s in request.subjects), Decimal("0"))
        earned = sum(
            (to_decimal(s.credits) for s in request.subjects if s.is_passed is not False and s.credits > 0),
            Decimal("0"),
        )
        manual_gpa = round_decimal(to_decimal(request.manual_official_gpa), prec) if request.manual_official_gpa is not None else None
        total_earned_with_prior = to_decimal(request.prior_total_credits) + earned
        deg_pct: Optional[float] = None
        if rules.graduation_credits_required is not None and rules.graduation_credits_required > 0:
            pct = (total_earned_with_prior / to_decimal(rules.graduation_credits_required)) * Decimal("100")
            deg_pct = float(round_decimal(min(pct, Decimal("100")), prec))
        notes.append("Manual / Basic mode active: GPA uses recorded official values.")
        return GpaPreviewOut(
            gpa=float(manual_gpa) if manual_gpa is not None else None,
            cgpa=float(manual_gpa) if manual_gpa is not None else None,
            attempted_credits=round_credits(attempted),
            earned_credits=round_credits(earned),
            gpa_credits=0.0,
            total_grade_points=0.0,
            graduation_credits_required=rules.graduation_credits_required,
            degree_completion_percentage=deg_pct,
            notes=notes,
        )

    resolved_entries = _select_attempts(request.subjects, rules.repeated_subject_policy)

    attempted_credits = Decimal("0")
    earned_credits = Decimal("0")
    gpa_credits = Decimal("0")
    total_grade_points = Decimal("0")
    simple_gp_sum = Decimal("0")
    simple_gp_count = 0

    for item in resolved_entries:
        eff = resolve_subject_effective_rules(rules, item.category, item.rule_override)
        cred = to_decimal(item.credits)

        if not eff.is_credit_bearing or cred <= Decimal("0"):
            notes.append(f"{item.code}: excluded from GPA (zero/non-credit course).")
            continue

        attempted_credits += cred

        # Resolve grade mapping
        mapping = lookup_grade_mapping(rules, item.grade_letter, item.percentage)
        derived_gp: Optional[Decimal] = None
        is_passing = item.is_passed
        is_pass_fail = False
        counts_in_gpa = eff.counts_in_gpa

        if mapping is not None:
            derived_gp = to_decimal(mapping.grade_point)
            if is_passing is None:
                is_passing = mapping.is_passing
            is_pass_fail = mapping.is_pass_fail
            if not mapping.counts_in_gpa:
                counts_in_gpa = False
        elif item.grade_point is not None:
            derived_gp = to_decimal(item.grade_point)

        if is_passing is True:
            earned_credits += cred
        elif is_passing is False and derived_gp is None and rules.failed_subject_policy == "include_zero":
            derived_gp = Decimal("0")

        # Handle pass/fail course policy
        if is_pass_fail and rules.pass_fail_policy == "exclude_from_gpa":
            notes.append(f"{item.code}: pass/fail grade excluded from GPA per regulation.")
            continue

        if not counts_in_gpa:
            notes.append(f"{item.code}: course category/grade excluded from GPA.")
            continue

        # Handle missing / incomplete / absent grades
        if not item.is_completed or item.is_absent or derived_gp is None:
            policy = rules.grading_scale.missing_grade_policy
            if policy == "incomplete_block":
                return GpaPreviewOut(
                    gpa=None,
                    cgpa=None,
                    attempted_credits=round_credits(attempted_credits),
                    earned_credits=round_credits(earned_credits),
                    gpa_credits=round_credits(gpa_credits),
                    total_grade_points=float(round_decimal(total_grade_points, prec)),
                    graduation_credits_required=rules.graduation_credits_required,
                    degree_completion_percentage=None,
                    blocked_incomplete=True,
                    blocked_reason=f"Missing or incomplete grade for '{item.code}' blocks GPA calculation.",
                    notes=notes,
                )
            elif policy == "zero":
                derived_gp = Decimal("0")
                notes.append(f"{item.code}: missing/absent grade counted as 0.0 per missing_grade_policy.")
            else:
                notes.append(f"{item.code}: missing/absent grade excluded per missing_grade_policy.")
                continue

        # Handle failed subject policy
        if is_passing is False:
            if rules.failed_subject_policy == "exclude_until_passed":
                notes.append(f"{item.code}: failed subject excluded from GPA until passed.")
                continue
            elif rules.failed_subject_policy == "manual_only":
                notes.append(f"{item.code}: failed subject awaits manual resolution.")
                continue

        gpa_credits += cred
        total_grade_points += cred * derived_gp
        simple_gp_sum += derived_gp
        simple_gp_count += 1

    gpa_val: Optional[float] = None
    if rules.gpa_strategy == "simple_average" and simple_gp_count > 0:
        gpa_dec = round_decimal(simple_gp_sum / to_decimal(simple_gp_count), prec)
        gpa_val = float(gpa_dec)
    elif gpa_credits > Decimal("0"):
        gpa_dec = round_decimal(total_grade_points / gpa_credits, prec)
        gpa_val = float(gpa_dec)

    # CGPA computation
    cgpa_val: Optional[float] = None
    prior_cred = to_decimal(request.prior_total_credits)
    prior_pts = to_decimal(request.prior_total_grade_points)
    cum_cred = prior_cred + gpa_credits
    cum_pts = prior_pts + total_grade_points
    if rules.cgpa_strategy == "cumulative_credit_weighted" and cum_cred > Decimal("0"):
        cgpa_val = float(round_decimal(cum_pts / cum_cred, prec))
    elif rules.cgpa_strategy == "semester_gpa_average" and gpa_val is not None:
        cgpa_val = gpa_val
    elif rules.cgpa_strategy == "manual_only" and request.manual_official_gpa is not None:
        cgpa_val = float(round_decimal(to_decimal(request.manual_official_gpa), prec))

    # Optional graduation credit requirement: NEVER fabricate % if unconfigured
    deg_pct: Optional[float] = None
    if rules.graduation_credits_required is not None and rules.graduation_credits_required > 0:
        total_completed = prior_cred + earned_credits
        pct = (total_completed / to_decimal(rules.graduation_credits_required)) * Decimal("100")
        deg_pct = float(round_decimal(min(pct, Decimal("100")), prec))

    return GpaPreviewOut(
        gpa=gpa_val,
        cgpa=cgpa_val,
        attempted_credits=round_credits(attempted_credits),
        earned_credits=round_credits(earned_credits),
        gpa_credits=round_credits(gpa_credits),
        total_grade_points=float(round_decimal(total_grade_points, prec)),
        graduation_credits_required=rules.graduation_credits_required,
        degree_completion_percentage=deg_pct,
        blocked_incomplete=False,
        notes=notes,
    )


def evaluate_passing_status(
    rules: AcademicRulesConfig,
    category_key: str = "theory",
    overall_percentage: Optional[float] = None,
    internal_percentage: Optional[float] = None,
    external_percentage: Optional[float] = None,
    override: Optional[SubjectRuleOverride] = None,
) -> Tuple[Optional[bool], List[str]]:
    """
    Deterministically checks overall, internal, and external passing thresholds
    configured by the active regulation or course override.
    """
    eff = resolve_subject_effective_rules(rules, category_key, override)
    req = eff.passing_requirements
    reasons: List[str] = []

    if req.min_overall_percentage is not None:
        if overall_percentage is None:
            return None, ["Overall percentage missing for passing check"]
        if to_decimal(overall_percentage) < to_decimal(req.min_overall_percentage):
            reasons.append(
                f"Overall {overall_percentage}% is below minimum {req.min_overall_percentage}%"
            )

    if req.require_separate_pass or req.min_internal_percentage is not None:
        if req.min_internal_percentage is not None:
            if internal_percentage is None:
                return None, ["Internal percentage missing for separate pass check"]
            if to_decimal(internal_percentage) < to_decimal(req.min_internal_percentage):
                reasons.append(
                    f"Internal {internal_percentage}% is below minimum {req.min_internal_percentage}%"
                )

    if req.require_separate_pass or req.min_external_percentage is not None:
        if req.min_external_percentage is not None:
            if external_percentage is None:
                return None, ["External percentage missing for separate pass check"]
            if to_decimal(external_percentage) < to_decimal(req.min_external_percentage):
                reasons.append(
                    f"External {external_percentage}% is below minimum {req.min_external_percentage}%"
                )

    return (len(reasons) == 0), reasons
