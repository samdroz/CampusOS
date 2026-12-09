import math
from datetime import datetime
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


ACADEMIC_PROFILE_SCHEMA_VERSION = "campusos.academic_profile.v1"

RegulationMode = Literal["basic", "advanced"]
ScaleType = Literal["points", "percentage", "letter_only"]
GpaStrategy = Literal["credit_weighted", "simple_average", "manual_only"]
CgpaStrategy = Literal["cumulative_credit_weighted", "semester_gpa_average", "manual_only"]
RoundingMode = Literal["half_up", "half_even", "truncate", "ceiling", "floor"]
MissingGradePolicy = Literal["exclude", "zero", "incomplete_block"]
FailedSubjectPolicy = Literal["include_zero", "exclude_until_passed", "manual_only"]
RepeatedSubjectPolicy = Literal["latest_attempt", "best_attempt", "all_attempts", "average_attempts"]
PassFailPolicy = Literal["exclude_from_gpa", "use_grade_point"]
NonCreditPolicy = Literal["exclude_from_gpa"]
AssessmentAggregationStrategy = Literal[
    "simple_average",
    "weighted_average",
    "best_n",
    "sum_applicable",
    "normalized",
    "direct",
    "threshold",
    "completion",
    "manual",
]


def _validate_finite_round(value: Optional[float], places: int = 2) -> Optional[float]:
    if value is None:
        return None
    if not math.isfinite(value):
        raise ValueError("Numeric value must be finite")
    return round(float(value), places)


class GradeMappingRule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    letter: str = Field(..., min_length=1, max_length=16)
    grade_point: float = Field(..., ge=0.0, le=1000.0)
    min_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    max_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    counts_in_gpa: bool = True
    is_passing: bool = True
    is_pass_fail: bool = False

    @field_validator("letter")
    @classmethod
    def clean_letter(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Grade letter cannot be empty")
        return clean

    @field_validator("grade_point", "min_percentage", "max_percentage")
    @classmethod
    def check_finite(cls, v: Optional[float]) -> Optional[float]:
        return _validate_finite_round(v, 4)

    @model_validator(mode="after")
    def validate_percentage_bounds(self):
        if (
            self.min_percentage is not None
            and self.max_percentage is not None
            and self.min_percentage > self.max_percentage
        ):
            raise ValueError(
                f"Grade '{self.letter}' min_percentage ({self.min_percentage}) cannot exceed max_percentage ({self.max_percentage})"
            )
        return self


class GradingScaleConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scale_type: ScaleType = "points"
    max_scale: float = Field(default=10.0, gt=0.0, le=1000.0)
    grade_mappings: List[GradeMappingRule] = Field(default_factory=list)
    missing_grade_policy: MissingGradePolicy = "exclude"

    @field_validator("max_scale")
    @classmethod
    def check_max_scale(cls, v: float) -> float:
        out = _validate_finite_round(v, 4)
        assert out is not None
        return out

    @model_validator(mode="after")
    def validate_mappings(self):
        seen_letters: set[str] = set()
        pct_bands: list[tuple[float, float, str]] = []
        for g in self.grade_mappings:
            key = g.letter.upper()
            if key in seen_letters:
                raise ValueError(f"Duplicate grade letter '{g.letter}' in grade_mappings")
            seen_letters.add(key)
            if g.grade_point > self.max_scale:
                raise ValueError(
                    f"Grade '{g.letter}' grade_point ({g.grade_point}) exceeds max_scale ({self.max_scale})"
                )
            if g.min_percentage is not None and g.max_percentage is not None:
                pct_bands.append((g.min_percentage, g.max_percentage, g.letter))

        # Check overlapping percentage ranges (allow exact boundary touch only if strictly non-overlapping interiors,
        # reject true overlap such as [50, 65] and [60, 75])
        pct_bands.sort(key=lambda item: (item[0], item[1]))
        for i in range(len(pct_bands) - 1):
            cur_min, cur_max, cur_letter = pct_bands[i]
            nxt_min, _, nxt_letter = pct_bands[i + 1]
            if cur_max >= nxt_min:
                raise ValueError(
                    f"Overlapping percentage band between grades '{cur_letter}' ([{cur_min}, {cur_max}]) and '{nxt_letter}' (starts at {nxt_min})"
                )
        return self


class PrecisionConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decimal_places: int = Field(default=2, ge=0, le=4)
    rounding_mode: RoundingMode = "half_up"


class PassingRequirementsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    min_overall_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    min_internal_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    min_external_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    require_separate_pass: bool = False

    @field_validator("min_overall_percentage", "min_internal_percentage", "min_external_percentage")
    @classmethod
    def check_pct(cls, v: Optional[float]) -> Optional[float]:
        return _validate_finite_round(v, 2)


class AssessmentRatioConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    internal_weight: float = Field(default=40.0, ge=0.0, le=100.0)
    external_weight: float = Field(default=60.0, ge=0.0, le=100.0)

    @model_validator(mode="after")
    def validate_sum(self):
        total = round(self.internal_weight + self.external_weight, 4)
        if total not in (0.0, 100.0):
            raise ValueError(
                f"Assessment ratio internal_weight + external_weight must total 100 or 0 (got {total})"
            )
        return self


class CourseCategoryRule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(..., min_length=1, max_length=60, pattern=r"^[a-z0-9_-]+$")
    label: str = Field(..., min_length=1, max_length=100)
    counts_in_gpa: bool = True
    is_credit_bearing: bool = True
    internal_weight: float = Field(default=40.0, ge=0.0, le=100.0)
    external_weight: float = Field(default=60.0, ge=0.0, le=100.0)
    default_assessment_strategy: AssessmentAggregationStrategy = "weighted_average"
    best_n_count: Optional[int] = Field(None, ge=1, le=50)
    normalize_to: Optional[float] = Field(None, gt=0.0, le=1000.0)
    threshold_min_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    passing_requirements: PassingRequirementsConfig = Field(default_factory=PassingRequirementsConfig)

    @field_validator("label")
    @classmethod
    def clean_label(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Category label cannot be empty")
        return clean

    @model_validator(mode="after")
    def validate_category_rule(self):
        total = round(self.internal_weight + self.external_weight, 4)
        if total not in (0.0, 100.0):
            raise ValueError(
                f"Category '{self.key}' internal_weight + external_weight must total 100 or 0 (got {total})"
            )
        if not self.is_credit_bearing and self.counts_in_gpa:
            raise ValueError(
                f"Non-credit category '{self.key}' cannot have counts_in_gpa=True"
            )
        if self.default_assessment_strategy == "best_n" and self.best_n_count is None:
            raise ValueError(f"Category '{self.key}' uses best_n strategy and requires best_n_count")
        if self.default_assessment_strategy == "normalized" and self.normalize_to is None:
            raise ValueError(f"Category '{self.key}' uses normalized strategy and requires normalize_to")
        if self.default_assessment_strategy == "threshold" and self.threshold_min_percentage is None:
            raise ValueError(
                f"Category '{self.key}' uses threshold strategy and requires threshold_min_percentage"
            )
        return self


class SubjectRuleOverride(BaseModel):
    """Per-subject rule override validated against supported strategies."""

    model_config = ConfigDict(extra="forbid")

    counts_in_gpa: Optional[bool] = None
    is_credit_bearing: Optional[bool] = None
    internal_weight: Optional[float] = Field(None, ge=0.0, le=100.0)
    external_weight: Optional[float] = Field(None, ge=0.0, le=100.0)
    assessment_strategy: Optional[AssessmentAggregationStrategy] = None
    best_n_count: Optional[int] = Field(None, ge=1, le=50)
    normalize_to: Optional[float] = Field(None, gt=0.0, le=1000.0)
    threshold_min_percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    passing_requirements: Optional[PassingRequirementsConfig] = None

    @model_validator(mode="after")
    def validate_weights(self):
        if (self.internal_weight is None) != (self.external_weight is None):
            raise ValueError("Provide both internal_weight and external_weight when overriding weights")
        if self.internal_weight is not None and self.external_weight is not None:
            total = round(self.internal_weight + self.external_weight, 4)
            if total not in (0.0, 100.0):
                raise ValueError("Override internal_weight + external_weight must equal 100 or 0")
        return self


class AcademicRulesConfig(BaseModel):
    """Declarative, institution-independent academic regulation configuration."""

    model_config = ConfigDict(extra="forbid")

    mode: RegulationMode = "basic"
    grading_scale: GradingScaleConfig = Field(default_factory=GradingScaleConfig)
    gpa_strategy: GpaStrategy = "credit_weighted"
    cgpa_strategy: CgpaStrategy = "cumulative_credit_weighted"
    precision: PrecisionConfig = Field(default_factory=PrecisionConfig)
    failed_subject_policy: FailedSubjectPolicy = "include_zero"
    repeated_subject_policy: RepeatedSubjectPolicy = "latest_attempt"
    pass_fail_policy: PassFailPolicy = "exclude_from_gpa"
    non_credit_policy: NonCreditPolicy = "exclude_from_gpa"
    graduation_credits_required: Optional[float] = Field(None, gt=0.0, le=1000.0)
    passing_requirements: PassingRequirementsConfig = Field(default_factory=PassingRequirementsConfig)
    assessment_ratio: AssessmentRatioConfig = Field(default_factory=AssessmentRatioConfig)
    course_categories: List[CourseCategoryRule] = Field(default_factory=list)

    @field_validator("graduation_credits_required")
    @classmethod
    def check_grad_credits(cls, v: Optional[float]) -> Optional[float]:
        return _validate_finite_round(v, 3)

    @model_validator(mode="after")
    def validate_mode_and_categories(self):
        seen_keys: set[str] = set()
        for cat in self.course_categories:
            if cat.key in seen_keys:
                raise ValueError(f"Duplicate course category key '{cat.key}'")
            seen_keys.add(cat.key)
        return self


# ===================== REGULATION CRUD & VERSIONING SCHEMAS =====================
class AcademicRegulationProfileCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    institution: Optional[str] = Field(None, max_length=200)
    university: Optional[str] = Field(None, max_length=200)
    degree: Optional[str] = Field(None, max_length=100)
    programme: Optional[str] = Field(None, max_length=150)
    department: Optional[str] = Field(None, max_length=150)
    regulation_year: Optional[str] = Field(None, max_length=20)
    mode: RegulationMode = "basic"
    description: Optional[str] = None
    version_label: Optional[str] = Field(default="v1.0", max_length=60)
    notes: Optional[str] = None
    rules: AcademicRulesConfig = Field(default_factory=AcademicRulesConfig)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Regulation profile name cannot be empty")
        return clean

    @model_validator(mode="after")
    def sync_mode(self):
        self.rules.mode = self.mode
        return self


class AcademicRegulationProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    institution: Optional[str] = Field(None, max_length=200)
    university: Optional[str] = Field(None, max_length=200)
    degree: Optional[str] = Field(None, max_length=100)
    programme: Optional[str] = Field(None, max_length=150)
    department: Optional[str] = Field(None, max_length=150)
    regulation_year: Optional[str] = Field(None, max_length=20)
    mode: Optional[RegulationMode] = None
    description: Optional[str] = None
    is_archived: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip()
            if not clean:
                raise ValueError("Regulation profile name cannot be empty")
            return clean
        return v


class AcademicRegulationVersionCreate(BaseModel):
    version_label: Optional[str] = Field(None, max_length=60)
    notes: Optional[str] = None
    rules: AcademicRulesConfig


class AcademicRegulationVersionOut(BaseModel):
    id: int
    profile_id: int
    version_number: int
    version_label: Optional[str] = None
    is_locked: bool
    rules: AcademicRulesConfig
    notes: Optional[str] = None
    created_at: datetime
    assigned_semester_ids: List[int] = Field(default_factory=list)


class AcademicRegulationProfileOut(BaseModel):
    id: int
    name: str
    code: Optional[str] = None
    institution: Optional[str] = None
    university: Optional[str] = None
    degree: Optional[str] = None
    programme: Optional[str] = None
    department: Optional[str] = None
    regulation_year: Optional[str] = None
    mode: RegulationMode
    description: Optional[str] = None
    is_archived: bool
    created_at: datetime
    updated_at: datetime
    versions: List[AcademicRegulationVersionOut] = Field(default_factory=list)


class AssignSemesterRegulationRequest(BaseModel):
    regulation_version_id: Optional[int] = None


# ===================== OFFLINE PROFILE SHARING SCHEMAS =====================
class SharedSubjectTemplate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=1, max_length=30)
    name: str = Field(..., min_length=1, max_length=120)
    credits: float = Field(default=3.0, ge=0.0, le=30.0)
    category: str = Field(default="theory", max_length=60, pattern=r"^[a-z0-9_-]+$")

    @field_validator("credits")
    @classmethod
    def check_credits(cls, v: float) -> float:
        out = _validate_finite_round(v, 3)
        assert out is not None
        return out


class SharedSemesterTemplate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    semester_number: Optional[int] = Field(None, ge=1, le=30)
    label: str = Field(..., min_length=1, max_length=120)
    subjects: List[SharedSubjectTemplate] = Field(default_factory=list)


class SharedProfileMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    institution: Optional[str] = Field(None, max_length=200)
    university: Optional[str] = Field(None, max_length=200)
    degree: Optional[str] = Field(None, max_length=100)
    programme: Optional[str] = Field(None, max_length=150)
    department: Optional[str] = Field(None, max_length=150)
    regulation_year: Optional[str] = Field(None, max_length=20)
    mode: RegulationMode = "advanced"
    description: Optional[str] = None


class SharedAcademicProfilePackage(BaseModel):
    """Strict allowlist format for offline portable academic regulation JSON sharing."""

    model_config = ConfigDict(extra="forbid")

    schema_version: str = Field(default=ACADEMIC_PROFILE_SCHEMA_VERSION)
    exported_at: Optional[str] = None
    version_label: Optional[str] = Field(default="v1.0", max_length=60)
    notes: Optional[str] = None
    profile: SharedProfileMetadata
    rules: AcademicRulesConfig
    semester_templates: List[SharedSemesterTemplate] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_schema_version_and_mode(self):
        if self.schema_version != ACADEMIC_PROFILE_SCHEMA_VERSION:
            raise ValueError(
                f"Unsupported academic profile schema_version '{self.schema_version}'. Expected '{ACADEMIC_PROFILE_SCHEMA_VERSION}'."
            )
        self.rules.mode = self.profile.mode
        return self


ImportConflictStrategy = Literal["create_new", "new_version", "reject"]


class AcademicProfileRawImportRequest(BaseModel):
    payload: str = Field(..., min_length=2, max_length=1_048_576)
    conflict_strategy: ImportConflictStrategy = "create_new"


class AcademicProfileImportPreviewOut(BaseModel):
    valid: bool
    schema_version: str
    profile: SharedProfileMetadata
    version_label: Optional[str] = None
    rules: AcademicRulesConfig
    semester_templates: List[SharedSemesterTemplate] = Field(default_factory=list)
    existing_profile_id: Optional[int] = None
    existing_profile_name: Optional[str] = None
    warnings: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class GpaSubjectEntry(BaseModel):
    code: str
    name: str
    credits: float = Field(..., ge=0.0, le=30.0)
    category: str = "theory"
    grade_letter: Optional[str] = None
    grade_point: Optional[float] = Field(None, ge=0.0, le=1000.0)
    percentage: Optional[float] = Field(None, ge=0.0, le=100.0)
    attempt_number: int = Field(default=1, ge=1, le=50)
    is_passed: Optional[bool] = None
    is_absent: bool = False
    is_completed: bool = True
    rule_override: Optional[SubjectRuleOverride] = None


class GpaPreviewRequest(BaseModel):
    subjects: List[GpaSubjectEntry] = Field(default_factory=list)
    prior_total_credits: float = Field(default=0.0, ge=0.0)
    prior_total_grade_points: float = Field(default=0.0, ge=0.0)
    manual_official_gpa: Optional[float] = Field(None, ge=0.0, le=1000.0)


class GpaPreviewOut(BaseModel):
    gpa: Optional[float]
    cgpa: Optional[float]
    attempted_credits: float
    earned_credits: float
    gpa_credits: float
    total_grade_points: float
    graduation_credits_required: Optional[float] = None
    degree_completion_percentage: Optional[float] = None
    blocked_incomplete: bool = False
    blocked_reason: Optional[str] = None
    notes: List[str] = Field(default_factory=list)
