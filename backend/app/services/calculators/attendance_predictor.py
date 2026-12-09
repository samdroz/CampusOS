"""
Deterministic Attendance Prediction & Projection Calculator.

All threshold comparisons, safe-to-miss margins, and recovery counts use exact
rational arithmetic (`fractions.Fraction` / `decimal.Decimal`) so floating-point
rounding quirks never misclassify exact boundary values (e.g. 74.96% vs 75.00%).
"""

from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction
import math
from typing import Dict, Iterable, Literal, Optional, Set
from pydantic import BaseModel

ExcusedPolicy = Literal["exclude", "count_as_attended"]
CancelledPolicy = Literal["exclude"]


class AttendanceProjectionResult(BaseModel):
    attended: int
    absent: int
    excused: int
    cancelled: int
    effective_attended: int
    total_eligible: int
    percentage: Optional[float] = None
    effective_threshold: Optional[float] = None
    threshold_source: str = "global_setting"  # subject_override | global_setting | unconfigured
    is_threshold_override: bool = False
    is_warning: bool = False
    safe_to_miss: int = 0
    classes_needed_to_recover: Optional[int] = None
    recovery_feasible: bool = True
    attendance_deficit: int = 0
    status_state: str = "no_records"  # no_records | above_threshold | at_threshold | below_threshold | impossible | unconfigured
    remaining_scheduled_classes: Optional[int] = None
    max_achievable_percentage: Optional[float] = None
    schedule_projection_note: Optional[str] = None
    explanation: str = ""


def _fraction_from_percent(threshold_pct: float) -> Fraction:
    return Fraction(Decimal(str(threshold_pct))) / 100


def _round_pct_one_decimal(ratio: Fraction) -> float:
    pct_dec = (Decimal(ratio.numerator) * Decimal("100")) / Decimal(ratio.denominator)
    return float(pct_dec.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def count_remaining_scheduled_sessions(
    session_weekdays: Iterable[int],
    semester_start_date: Optional[str],
    semester_end_date: Optional[str],
    excluded_dates: Optional[Set[str]] = None,
    reference_date: Optional[date] = None,
) -> Optional[int]:
    """
    Counts upcoming scheduled weekly sessions between max(reference_date + 1 day, start_date)
    and end_date inclusive, skipping holiday/cancelled_session dates.
    Returns None when semester boundaries or weekly sessions are unconfigured (never guesses).
    """
    if not semester_start_date or not semester_end_date:
        return None
    weekdays_list = list(session_weekdays)
    if not weekdays_list:
        return None

    try:
        sem_start = date.fromisoformat(semester_start_date)
        sem_end = date.fromisoformat(semester_end_date)
    except ValueError:
        return None

    if sem_end < sem_start:
        return None

    # Guard against corrupt extreme spans (> 2 years)
    if (sem_end - sem_start).days > 735:
        return None

    today = reference_date or date.today()
    scan_start = max(sem_start, today + timedelta(days=1))
    if scan_start > sem_end:
        return 0

    weekday_counts: Dict[int, int] = {}
    for wd in weekdays_list:
        weekday_counts[int(wd)] = weekday_counts.get(int(wd), 0) + 1

    blocked = excluded_dates or set()
    total = 0
    cur = scan_start
    while cur <= sem_end:
        if cur.isoformat() not in blocked:
            total += weekday_counts.get(cur.weekday(), 0)
        cur += timedelta(days=1)
    return total


def calculate_attendance_projection(
    attended: int,
    absent: int,
    excused: int,
    cancelled: int,
    threshold_pct: Optional[float],
    threshold_source: str = "global_setting",
    is_threshold_override: bool = False,
    excused_policy: ExcusedPolicy = "exclude",
    cancelled_policy: CancelledPolicy = "exclude",
    remaining_scheduled_classes: Optional[int] = None,
    schedule_projection_note: Optional[str] = None,
) -> AttendanceProjectionResult:
    """
    Deterministically computes exact attendance standing, consecutive safe misses,
    consecutive classes needed to recover, deficit, and remaining-term feasibility.
    """
    _ = cancelled_policy  # Explicitly reserved for cancelled class exclusion invariant
    eff_attended = max(0, int(attended))
    eff_absent = max(0, int(absent))
    eff_excused = max(0, int(excused))
    eff_cancelled = max(0, int(cancelled))

    if excused_policy == "count_as_attended":
        eff_attended_calc = eff_attended + eff_excused
    else:
        eff_attended_calc = eff_attended

    total_eligible = eff_attended_calc + eff_absent

    percentage: Optional[float] = None
    raw_ratio: Optional[Fraction] = None
    if total_eligible > 0:
        raw_ratio = Fraction(eff_attended_calc, total_eligible)
        percentage = _round_pct_one_decimal(raw_ratio)

    max_achievable: Optional[float] = None
    if remaining_scheduled_classes is not None and (total_eligible + remaining_scheduled_classes) > 0:
        max_ratio = Fraction(eff_attended_calc + remaining_scheduled_classes, total_eligible + remaining_scheduled_classes)
        max_achievable = _round_pct_one_decimal(max_ratio)

    if threshold_pct is None or not math.isfinite(threshold_pct) or threshold_pct <= 0 or threshold_pct > 100:
        return AttendanceProjectionResult(
            attended=eff_attended,
            absent=eff_absent,
            excused=eff_excused,
            cancelled=eff_cancelled,
            effective_attended=eff_attended_calc,
            total_eligible=total_eligible,
            percentage=percentage,
            effective_threshold=None,
            threshold_source="unconfigured",
            is_threshold_override=is_threshold_override,
            is_warning=False,
            safe_to_miss=0,
            classes_needed_to_recover=None,
            recovery_feasible=False,
            attendance_deficit=0,
            status_state="unconfigured",
            remaining_scheduled_classes=remaining_scheduled_classes,
            max_achievable_percentage=max_achievable,
            schedule_projection_note=schedule_projection_note,
            explanation="Attendance warning threshold is not configured.",
        )

    target_ratio = _fraction_from_percent(threshold_pct)

    if total_eligible == 0 or raw_ratio is None:
        return AttendanceProjectionResult(
            attended=eff_attended,
            absent=eff_absent,
            excused=eff_excused,
            cancelled=eff_cancelled,
            effective_attended=eff_attended_calc,
            total_eligible=0,
            percentage=None,
            effective_threshold=float(threshold_pct),
            threshold_source=threshold_source,
            is_threshold_override=is_threshold_override,
            is_warning=False,
            safe_to_miss=0,
            classes_needed_to_recover=None,
            recovery_feasible=True,
            attendance_deficit=0,
            status_state="no_records",
            remaining_scheduled_classes=remaining_scheduled_classes,
            max_achievable_percentage=max_achievable,
            schedule_projection_note=schedule_projection_note,
            explanation="No conducted sessions logged yet. Record present or absent sessions to activate predictions.",
        )

    required_so_far = math.ceil(target_ratio * total_eligible)
    deficit = max(0, required_so_far - eff_attended_calc)
    is_below = raw_ratio < target_ratio

    if not is_below:
        # floor(a / T - n) consecutive absences allowed without dropping strictly below T
        max_misses = math.floor(Fraction(eff_attended_calc, 1) / target_ratio - total_eligible)
        safe_misses = max(0, int(max_misses))
        is_exact = raw_ratio == target_ratio
        state = "at_threshold" if is_exact else "above_threshold"
        if is_exact:
            note = f"At exact {threshold_pct}% threshold; missing the next class drops you below target."
        elif safe_misses == 0:
            note = (
                f"Above {threshold_pct}% target, with no margin for another absence "
                f"(missing the next class drops you below {threshold_pct}%)."
            )
        else:
            note = f"You can safely miss up to {safe_misses} consecutive upcoming class{'es' if safe_misses != 1 else ''} while staying at or above {threshold_pct}%."
        return AttendanceProjectionResult(
            attended=eff_attended,
            absent=eff_absent,
            excused=eff_excused,
            cancelled=eff_cancelled,
            effective_attended=eff_attended_calc,
            total_eligible=total_eligible,
            percentage=percentage,
            effective_threshold=float(threshold_pct),
            threshold_source=threshold_source,
            is_threshold_override=is_threshold_override,
            is_warning=False,
            safe_to_miss=safe_misses,
            classes_needed_to_recover=0,
            recovery_feasible=True,
            attendance_deficit=0,
            status_state=state,
            remaining_scheduled_classes=remaining_scheduled_classes,
            max_achievable_percentage=max_achievable,
            schedule_projection_note=schedule_projection_note,
            explanation=note,
        )

    # Strictly below target_ratio: compute consecutive classes y needed: (a + y) / (n + y) >= T
    if target_ratio >= Fraction(1, 1):
        # Threshold is 100% and at least 1 absence was already recorded -> impossible
        return AttendanceProjectionResult(
            attended=eff_attended,
            absent=eff_absent,
            excused=eff_excused,
            cancelled=eff_cancelled,
            effective_attended=eff_attended_calc,
            total_eligible=total_eligible,
            percentage=percentage,
            effective_threshold=float(threshold_pct),
            threshold_source=threshold_source,
            is_threshold_override=is_threshold_override,
            is_warning=True,
            safe_to_miss=0,
            classes_needed_to_recover=None,
            recovery_feasible=False,
            attendance_deficit=deficit,
            status_state="impossible",
            remaining_scheduled_classes=remaining_scheduled_classes,
            max_achievable_percentage=max_achievable,
            schedule_projection_note=schedule_projection_note,
            explanation=f"100% attendance target cannot be mathematically recovered after recording {eff_absent} unexcused absence{'s' if eff_absent != 1 else ''}.",
        )

    numerator = target_ratio * total_eligible - eff_attended_calc
    denominator = Fraction(1, 1) - target_ratio
    needed = max(1, int(math.ceil(numerator / denominator)))

    feasible = True
    state = "below_threshold"
    note = (
        f"Attend the next {needed} consecutive class{'es' if needed != 1 else ''} without missing any "
        f"to reach {threshold_pct}% (current deficit: {deficit})."
    )
    if remaining_scheduled_classes is not None and needed > remaining_scheduled_classes:
        feasible = False
        state = "impossible"
        note = (
            f"Needs {needed} consecutive classes to reach {threshold_pct}%, "
            f"but only {remaining_scheduled_classes} scheduled class{'es' if remaining_scheduled_classes != 1 else ''} remain in semester."
        )

    return AttendanceProjectionResult(
        attended=eff_attended,
        absent=eff_absent,
        excused=eff_excused,
        cancelled=eff_cancelled,
        effective_attended=eff_attended_calc,
        total_eligible=total_eligible,
        percentage=percentage,
        effective_threshold=float(threshold_pct),
        threshold_source=threshold_source,
        is_threshold_override=is_threshold_override,
        is_warning=True,
        safe_to_miss=0,
        classes_needed_to_recover=needed,
        recovery_feasible=feasible,
        attendance_deficit=deficit,
        status_state=state,
        remaining_scheduled_classes=remaining_scheduled_classes,
        max_achievable_percentage=max_achievable,
        schedule_projection_note=schedule_projection_note,
        explanation=note,
    )
