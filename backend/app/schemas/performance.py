import math
import re
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DATE_REGEX = re.compile(r"^\d{4}-\d{2}-\d{2}$")

AttemptType = Literal["regular", "supplementary", "arrear", "repeat", "improvement"]
ResultStatus = Literal[
    "pending", "graded", "passed", "failed", "absent", "withheld", "incomplete", "exempt"
]
AssessmentStatus = Literal[
    "upcoming", "awaiting_results", "graded", "absent", "excused", "cancelled", "exempted", "not_applicable"
]
AssessmentCategory = str  # Supports standard categories + custom lowercase keys


def _finite_round(v: Optional[float], places: int = 3) -> Optional[float]:
    if v is None:
        return None
    if not math.isfinite(v):
        raise ValueError("Numeric value must be finite")
    return round(float(v), places)


# ===================== SEMESTER ACADEMIC RECORD =====================
class SemesterAcademicRecordUpsert(BaseModel):
    official_gpa: Optional[float] = Field(None, ge=0.0, le=1000.0)
    official_cgpa: Optional[float] = Field(None, ge=0.0, le=1000.0)
    official_earned_credits: Optional[float] = Field(None, ge=0.0, le=1000.0)
    official_attempted_credits: Optional[float] = Field(None, ge=0.0, le=1000.0)
    official_internal_marks_note: Optional[str] = None
    is_official_confirmed: bool = False
    is_historical_rounded: bool = False
    notes: Optional[str] = None

    @field_validator(
        "official_gpa",
        "official_cgpa",
        "official_earned_credits",
        "official_attempted_credits",
    )
    @classmethod
    def check_num(cls, v: Optional[float]) -> Optional[float]:
        return _finite_round(v, 3)


class SemesterAcademicRecordOut(SemesterAcademicRecordUpsert):
    id: Optional[int] = None
    semester_id: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ===================== SUBJECT RESULTS & ATTEMPT HISTORY =====================
class SubjectResultBase(BaseModel):
    attempt_number: Optional[int] = Field(None, ge=1, le=50)
    attempt_type: AttemptType = "regular"
    canonical_course_key: Optional[str] = Field(None, min_length=1, max_length=60)
    linked_previous_result_id: Optional[int] = None
    exam_date: Optional[str] = None
    credits: Optional[float] = Field(None, ge=0.0, le=30.0)
    internal_marks_obtained: Optional[float] = Field(None, ge=0.0, le=10000.0)
    internal_marks_max: Optional[float] = Field(None, gt=0.0, le=10000.0)
    external_marks_obtained: Optional[float] = Field(None, ge=0.0, le=10000.0)
    external_marks_max: Optional[float] = Field(None, gt=0.0, le=10000.0)
    total_marks_obtained: Optional[float] = Field(None, ge=0.0, le=20000.0)
    total_marks_max: Optional[float] = Field(None, gt=0.0, le=20000.0)
    total_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    grade_letter: Optional[str] = Field(None, max_length=16)
    grade_point: Optional[float] = Field(None, ge=0.0, le=1000.0)
    is_passed: Optional[bool] = None
    is_absent: bool = False
    is_official: bool = False
    result_status: ResultStatus = "pending"
    notes: Optional[str] = None

    @field_validator("exam_date")
    @classmethod
    def check_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.strip():
            clean = v.strip()
            if not DATE_REGEX.match(clean):
                raise ValueError("exam_date must be YYYY-MM-DD")
            return clean
        return None

    @field_validator("canonical_course_key")
    @classmethod
    def clean_key(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.strip():
            return v.strip().upper()
        return None

    @field_validator(
        "credits",
        "internal_marks_obtained",
        "internal_marks_max",
        "external_marks_obtained",
        "external_marks_max",
        "total_marks_obtained",
        "total_marks_max",
        "total_percentage",
        "grade_point",
    )
    @classmethod
    def check_finite(cls, v: Optional[float]) -> Optional[float]:
        return _finite_round(v, 3)

    @model_validator(mode="after")
    def validate_marks_bounds(self):
        if (
            self.internal_marks_obtained is not None
            and self.internal_marks_max is not None
            and self.internal_marks_obtained > self.internal_marks_max
        ):
            raise ValueError("internal_marks_obtained cannot exceed internal_marks_max")
        if (
            self.external_marks_obtained is not None
            and self.external_marks_max is not None
            and self.external_marks_obtained > self.external_marks_max
        ):
            raise ValueError("external_marks_obtained cannot exceed external_marks_max")
        if (
            self.total_marks_obtained is not None
            and self.total_marks_max is not None
            and self.total_marks_obtained > self.total_marks_max
        ):
            raise ValueError("total_marks_obtained cannot exceed total_marks_max")
        return self


class SubjectResultCreate(SubjectResultBase):
    semester_id: Optional[int] = None
    subject_id: int


class SubjectResultUpdate(BaseModel):
    attempt_type: Optional[AttemptType] = None
    canonical_course_key: Optional[str] = Field(None, min_length=1, max_length=60)
    linked_previous_result_id: Optional[int] = None
    exam_date: Optional[str] = None
    credits: Optional[float] = Field(None, ge=0.0, le=30.0)
    internal_marks_obtained: Optional[float] = Field(None, ge=0.0, le=10000.0)
    internal_marks_max: Optional[float] = Field(None, gt=0.0, le=10000.0)
    external_marks_obtained: Optional[float] = Field(None, ge=0.0, le=10000.0)
    external_marks_max: Optional[float] = Field(None, gt=0.0, le=10000.0)
    total_marks_obtained: Optional[float] = Field(None, ge=0.0, le=20000.0)
    total_marks_max: Optional[float] = Field(None, gt=0.0, le=20000.0)
    total_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    grade_letter: Optional[str] = Field(None, max_length=16)
    grade_point: Optional[float] = Field(None, ge=0.0, le=1000.0)
    is_passed: Optional[bool] = None
    is_absent: Optional[bool] = None
    is_official: Optional[bool] = None
    result_status: Optional[ResultStatus] = None
    notes: Optional[str] = None

    @field_validator("exam_date")
    @classmethod
    def check_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip()
            if not clean:
                return None
            if not DATE_REGEX.match(clean):
                raise ValueError("exam_date must be YYYY-MM-DD")
            return clean
        return None

    @field_validator(
        "credits",
        "internal_marks_obtained",
        "internal_marks_max",
        "external_marks_obtained",
        "external_marks_max",
        "total_marks_obtained",
        "total_marks_max",
        "total_percentage",
        "grade_point",
    )
    @classmethod
    def check_finite(cls, v: Optional[float]) -> Optional[float]:
        return _finite_round(v, 3)


class BulkSubjectResultItem(BaseModel):
    subject_id: int
    action: Literal["upsert", "clear"] = "upsert"
    result_id: Optional[int] = None
    grade_letter: Optional[str] = Field(None, max_length=16)
    grade_point: Optional[float] = None
    outcome: Optional[Literal["passed", "failed", "unconfirmed"]] = None


class BulkSubjectResultRequest(BaseModel):
    items: List[BulkSubjectResultItem] = Field(..., min_length=1)


class SubjectResultOut(BaseModel):
    id: int
    semester_id: int
    subject_id: int
    subject_code: Optional[str] = None
    subject_name: Optional[str] = None
    subject_category: Optional[str] = None
    canonical_course_key: Optional[str] = None
    linked_previous_result_id: Optional[int] = None
    attempt_number: int
    attempt_type: str
    exam_date: Optional[str] = None
    credits: float
    internal_marks_obtained: Optional[float] = None
    internal_marks_max: Optional[float] = None
    external_marks_obtained: Optional[float] = None
    external_marks_max: Optional[float] = None
    total_marks_obtained: Optional[float] = None
    total_marks_max: Optional[float] = None
    total_percentage: Optional[float] = None
    grade_letter: Optional[str] = None
    grade_point: Optional[float] = None
    is_passed: Optional[bool] = None
    is_absent: bool
    is_official: bool
    result_status: str
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ===================== INTERNAL MARKS CENTRE =====================
class InternalAssessmentBase(BaseModel):
    subject_id: int
    exam_id: Optional[int] = None
    assignment_id: Optional[int] = None
    component_id: Optional[int] = None
    title: str = Field(..., min_length=1, max_length=200)
    category: str = Field(default="continuous_assessment", min_length=1, max_length=60, pattern=r"^[a-z0-9_-]+$")
    assessment_date: Optional[str] = None
    max_marks: float = Field(..., gt=0.0, le=10000.0)
    obtained_marks: Optional[float] = Field(None, ge=0.0, le=10000.0)
    weight: Optional[float] = Field(None, ge=0.0, le=100.0)
    status: AssessmentStatus = "upcoming"
    counts_toward_internal: bool = True
    is_official: bool = False
    notes: Optional[str] = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Assessment title cannot be empty")
        return clean

    @field_validator("assessment_date")
    @classmethod
    def check_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.strip():
            clean = v.strip()
            if not DATE_REGEX.match(clean):
                raise ValueError("assessment_date must be YYYY-MM-DD")
            return clean
        return None

    @field_validator("max_marks", "obtained_marks", "weight")
    @classmethod
    def check_finite(cls, v: Optional[float]) -> Optional[float]:
        return _finite_round(v, 3)

    @model_validator(mode="after")
    def check_obtained_bounds(self):
        if self.obtained_marks is not None and self.obtained_marks > self.max_marks:
            raise ValueError("obtained_marks cannot exceed max_marks")
        return self


class InternalAssessmentCreate(InternalAssessmentBase):
    semester_id: Optional[int] = None


class InternalAssessmentUpdate(BaseModel):
    exam_id: Optional[int] = None
    assignment_id: Optional[int] = None
    component_id: Optional[int] = None
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    category: Optional[str] = Field(None, min_length=1, max_length=60, pattern=r"^[a-z0-9_-]+$")
    assessment_date: Optional[str] = None
    max_marks: Optional[float] = Field(None, gt=0.0, le=10000.0)
    obtained_marks: Optional[float] = Field(None, ge=0.0, le=10000.0)
    weight: Optional[float] = Field(None, ge=0.0, le=100.0)
    status: Optional[AssessmentStatus] = None
    counts_toward_internal: Optional[bool] = None
    is_official: Optional[bool] = None
    notes: Optional[str] = None

    @field_validator("assessment_date")
    @classmethod
    def check_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip()
            if not clean:
                return None
            if not DATE_REGEX.match(clean):
                raise ValueError("assessment_date must be YYYY-MM-DD")
            return clean
        return None

    @field_validator("max_marks", "obtained_marks", "weight")
    @classmethod
    def check_finite(cls, v: Optional[float]) -> Optional[float]:
        return _finite_round(v, 3)


class InternalAssessmentOut(BaseModel):
    id: int
    semester_id: int
    subject_id: int
    subject_code: Optional[str] = None
    subject_name: Optional[str] = None
    exam_id: Optional[int] = None
    assignment_id: Optional[int] = None
    component_id: Optional[int] = None
    title: str
    category: str
    assessment_date: Optional[str] = None
    max_marks: float
    obtained_marks: Optional[float] = None
    weight: Optional[float] = None
    status: str
    counts_toward_internal: bool
    is_official: bool
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SubjectInternalBreakdownOut(BaseModel):
    subject_id: int
    subject_code: str
    subject_name: str
    subject_category: str
    credits: float
    strategy_used: str
    internal_weight: float
    external_weight: float
    total_assessments: int
    applicable_assessments: int
    graded_count: int
    missing_count: int
    absent_count: int
    excused_cancelled_count: int
    raw_obtained_sum: Optional[float] = None
    raw_max_sum: Optional[float] = None
    calculated_internal_percentage: Optional[float] = None
    official_internal_obtained: Optional[float] = None
    official_internal_max: Optional[float] = None
    scheme_id: Optional[int] = None
    scheme_source: str = "default"
    final_max_marks: float = 100.0
    calculated_internal_score: Optional[float] = None
    is_manual_final: bool = False
    is_provisional: bool = False
    status_label: str  # complete | partial | empty | blocked
    breakdown_notes: List[str] = Field(default_factory=list)


# ===================== CONFIGURABLE ASSESSMENT SCHEMES =====================
class AssessmentComponentItem(BaseModel):
    id: Optional[int] = None
    name: str = Field(..., min_length=1, max_length=100)
    component_type: str = Field(default="exam", max_length=40)
    max_marks: float = Field(default=100.0, gt=0.0, le=10000.0)
    weight: Optional[float] = Field(default=None, ge=0.0, le=1000.0)
    is_required: bool = True
    is_included: bool = True
    is_enabled: bool = True
    is_archived: bool = False
    sort_order: int = 0

    model_config = ConfigDict(from_attributes=True)


class AssessmentSchemeOut(BaseModel):
    id: Optional[int] = None
    semester_id: Optional[int] = None
    subject_category: Optional[str] = None
    subject_id: Optional[int] = None
    template_name: Optional[str] = None
    calculation_method: str = "sum_applicable"
    best_n_count: Optional[int] = None
    final_max_marks: float = 100.0
    rounding_mode: str = "half_up"
    min_passing_marks: Optional[float] = None
    manual_final_only: bool = False
    components: List[AssessmentComponentItem] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class ResolvedSubjectSchemeOut(BaseModel):
    source: str  # subject | category | semester | default
    scheme: AssessmentSchemeOut


class AssessmentSchemeBundleOut(BaseModel):
    semester_id: Optional[int] = None
    schemes: List[AssessmentSchemeOut] = Field(default_factory=list)
    templates: List[AssessmentSchemeOut] = Field(default_factory=list)
    resolved_by_subject: Dict[int, ResolvedSubjectSchemeOut] = Field(default_factory=dict)


class AssessmentSchemeUpsert(BaseModel):
    semester_id: Optional[int] = None
    subject_category: Optional[str] = None
    subject_id: Optional[int] = None
    calculation_method: str = Field(default="sum_applicable", max_length=40)
    best_n_count: Optional[int] = Field(default=None, ge=1, le=50)
    final_max_marks: float = Field(default=100.0, gt=0.0, le=10000.0)
    rounding_mode: str = Field(default="half_up", max_length=20)
    min_passing_marks: Optional[float] = Field(default=None, ge=0.0, le=10000.0)
    manual_final_only: bool = False
    components: List[AssessmentComponentItem] = Field(default_factory=list)
    archive_removed_with_marks: bool = False
    delete_removed_marks: bool = False


class AssessmentImpactItem(BaseModel):
    component_id: int
    component_name: str
    reason: str
    affected_records_count: int
    affected_subject_names: List[str] = Field(default_factory=list)


class AssessmentImpactCheckOut(BaseModel):
    impacts: List[AssessmentImpactItem] = Field(default_factory=list)


class AssessmentTemplateSaveRequest(BaseModel):
    template_name: str = Field(..., min_length=1, max_length=120)
    calculation_method: str = "sum_applicable"
    best_n_count: Optional[int] = None
    final_max_marks: float = 100.0
    rounding_mode: str = "half_up"
    min_passing_marks: Optional[float] = None
    manual_final_only: bool = False
    components: List[AssessmentComponentItem] = Field(default_factory=list)


class AssessmentCopySemesterRequest(BaseModel):
    source_semester_id: int
    target_semester_id: int


# ===================== SEMESTER & CUMULATIVE PERFORMANCE SUMMARY =====================
class SemesterPerformanceSummaryOut(BaseModel):
    semester_id: int
    semester_name: str
    mode: str  # basic | advanced
    regulation_profile_name: Optional[str] = None
    regulation_version_label: Optional[str] = None
    # Official recorded metrics (never overwritten by calculated results)
    official_gpa: Optional[float] = None
    official_cgpa: Optional[float] = None
    official_earned_credits: Optional[float] = None
    is_official_confirmed: bool = False
    # Calculated metrics from SubjectResult
    calculated_gpa: Optional[float] = None
    calculated_cgpa: Optional[float] = None
    attempted_credits: float = 0.0
    earned_credits: float = 0.0
    gpa_credits: float = 0.0
    total_grade_points: float = 0.0
    # Cumulative cross-semester breakdown
    cumulative_source_label: str  # official_confirmed | exact_calculated | approximate_historical | mixed_incompatible | insufficient_data
    cumulative_is_approximate: bool = False
    cumulative_blocked_reason: Optional[str] = None
    cumulative_gpa_credits: float = 0.0
    cumulative_earned_credits: float = 0.0
    graduation_credits_required: Optional[float] = None
    degree_completion_percentage: Optional[float] = None
    pending_results_count: int = 0
    blocked_incomplete: bool = False
    blocked_reason: Optional[str] = None
    grade_mappings: List[Dict[str, Any]] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)


# ===================== PREDICTOR & TARGET SIMULATOR =====================
class InternalExternalPredictorRequest(BaseModel):
    subject_id: int
    target_overall_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    target_grade_letter: Optional[str] = Field(None, max_length=16)
    hypothetical_remaining_internal_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    hypothetical_external_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)


class InternalExternalPredictorOut(BaseModel):
    subject_id: int
    subject_code: str
    subject_name: str
    mode: str
    is_simulation: bool = True
    internal_weight: float
    external_weight: float
    current_internal_percentage: Optional[float] = None
    predicted_internal_percentage: Optional[float] = None
    max_achievable_internal_percentage: Optional[float] = None
    max_achievable_overall_percentage: Optional[float] = None
    resolved_target_percentage: Optional[float] = None
    required_remaining_internal_percentage: Optional[float] = None
    required_external_percentage: Optional[float] = None
    projected_overall_percentage: Optional[float] = None
    projected_grade_letter: Optional[str] = None
    meets_internal_pass: Optional[bool] = None
    meets_external_pass: Optional[bool] = None
    meets_overall_pass: Optional[bool] = None
    target_feasible: Optional[bool] = None
    feasibility_status: Literal[
        "feasible", "mathematically_impossible", "insufficient_configuration", "no_target_specified"
    ] = "no_target_specified"
    explanation: str = ""
    warnings: List[str] = Field(default_factory=list)


class HypotheticalCourseGrade(BaseModel):
    code: str = Field(..., min_length=1, max_length=30)
    name: str = Field(..., min_length=1, max_length=120)
    credits: float = Field(..., ge=0.0, le=30.0)
    grade_letter: Optional[str] = None
    grade_point: Optional[float] = Field(None, ge=0.0, le=1000.0)
    is_passed: bool = True


class GpaTargetSimulatorRequest(BaseModel):
    semester_id: int
    hypothetical_courses: List[HypotheticalCourseGrade] = Field(default_factory=list)
    target_cgpa: Optional[float] = Field(None, ge=0.0, le=1000.0)
    future_credits: Optional[float] = Field(None, gt=0.0, le=1000.0)


class GpaTargetSimulatorOut(BaseModel):
    semester_id: int
    is_simulation: bool = True
    hypothetical_semester_gpa: Optional[float] = None
    hypothetical_cumulative_cgpa: Optional[float] = None
    hypothetical_semester_credits: float = 0.0
    required_future_gpa: Optional[float] = None
    target_cgpa: Optional[float] = None
    future_credits: Optional[float] = None
    target_achievable: Optional[bool] = None
    feasibility_status: Literal[
        "achievable", "mathematically_impossible", "insufficient_configuration", "no_target_specified"
    ] = "no_target_specified"
    explanation: str = ""
    warnings: List[str] = Field(default_factory=list)
