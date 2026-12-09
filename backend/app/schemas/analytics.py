from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


RiskSeverity = Literal["high", "medium", "info"]
RiskCategory = Literal[
    "attendance",
    "internal_marks",
    "target",
    "arrears",
    "assignment",
    "exam",
]


class AcademicRiskAlert(BaseModel):
    uid: str
    severity: RiskSeverity
    category: RiskCategory
    semester_id: int
    semester_name: str
    subject_id: Optional[int] = None
    subject_code: Optional[str] = None
    subject_name: Optional[str] = None
    title: str
    reason: str
    supporting_metric: Optional[str] = None
    suggested_action: str
    deep_link_tab: str


class AcademicRiskOverviewOut(BaseModel):
    semester_id: Optional[int] = None
    semester_name: Optional[str] = None
    overall_health: Literal["healthy", "attention_needed", "at_risk", "insufficient_data"]
    high_risk_count: int = 0
    medium_risk_count: int = 0
    info_count: int = 0
    alerts: List[AcademicRiskAlert] = Field(default_factory=list)
    insufficient_data_notes: List[str] = Field(default_factory=list)


class SemesterAnalyticsRow(BaseModel):
    semester_id: int
    semester_name: str
    semester_number: Optional[int] = None
    academic_year: Optional[str] = None
    status: str
    is_current: bool
    is_historical_only: bool
    mode: str
    official_gpa: Optional[float] = None
    calculated_gpa: Optional[float] = None
    display_gpa: Optional[float] = None
    gpa_source_label: Literal["official", "calculated", "incomplete"]
    cumulative_cgpa: Optional[float] = None
    cgpa_source_label: str
    cgpa_is_approximate: bool = False
    cgpa_blocked_reason: Optional[str] = None
    earned_credits: float = 0.0
    attempted_credits: float = 0.0
    gpa_credits: float = 0.0
    attendance_percentage: Optional[float] = None
    attendance_threshold: Optional[float] = None
    internal_average_percentage: Optional[float] = None
    subjects_count: int = 0
    internal_subjects_with_marks: int = 0
    graded_subjects_count: int = 0
    total_assignments: int = 0
    completed_assignments: int = 0
    overdue_assignments: int = 0
    assignment_completion_percentage: Optional[float] = None
    failed_attempts_count: int = 0
    repeated_attempts_count: int = 0
    unresolved_arrears_count: int = 0


class SubjectAnalyticsRow(BaseModel):
    semester_id: int
    semester_name: str
    subject_id: int
    subject_code: str
    subject_name: str
    credits: float
    category: str
    attendance_percentage: Optional[float] = None
    attendance_is_warning: bool = False
    attendance_threshold: Optional[float] = None
    internal_percentage: Optional[float] = None
    internal_status_label: str = "empty"
    official_internal_percentage: Optional[float] = None
    grade_letter: Optional[str] = None
    grade_point: Optional[float] = None
    is_passed: Optional[bool] = None
    result_source_label: Literal["official", "calculated", "pending"]
    attempts_count: int = 0
    has_arrear_history: bool = False


class DegreeAnalyticsSummary(BaseModel):
    semesters_count: int = 0
    completed_semesters_count: int = 0
    total_earned_credits: float = 0.0
    total_attempted_credits: float = 0.0
    graduation_credits_required: Optional[float] = None
    degree_completion_percentage: Optional[float] = None
    latest_cgpa: Optional[float] = None
    cgpa_source_label: str = "insufficient_data"
    cgpa_is_approximate: bool = False
    cgpa_blocked_reason: Optional[str] = None
    overall_attendance_percentage: Optional[float] = None
    overall_assignment_completion_percentage: Optional[float] = None
    total_failed_attempts: int = 0
    total_repeated_attempts: int = 0
    unresolved_arrears_count: int = 0


class HistoricalAnalyticsOverviewOut(BaseModel):
    filtered_semester_id: Optional[int] = None
    filtered_subject_id: Optional[int] = None
    degree_summary: DegreeAnalyticsSummary
    semester_trends: List[SemesterAnalyticsRow] = Field(default_factory=list)
    subject_analytics: List[SubjectAnalyticsRow] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)


# ===================== PHASE 5 BACKUP & SEMESTER IMPORT SCHEMAS =====================
class BackupHistoryOut(BaseModel):
    id: int
    backup_type: str
    format_type: str
    file_path: str
    file_size_bytes: int
    checksum: str
    schema_version: int
    is_protected: bool
    status: str
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BackupConfigOut(BaseModel):
    auto_backup_enabled: bool = False
    auto_backup_interval_hours: int = 24
    backup_retention_count: int = 10
    custom_backup_dir: str = ""
    effective_backup_dir: str
    local_drive_notice: str = (
        "Local backups are stored on this device and do not protect against physical drive failure."
    )


class BackupConfigUpdate(BaseModel):
    auto_backup_enabled: Optional[bool] = None
    auto_backup_interval_hours: Optional[int] = Field(None, ge=1, le=720)
    backup_retention_count: Optional[int] = Field(None, ge=1, le=100)
    custom_backup_dir: Optional[str] = Field(None, max_length=400)


class BackupCreateRequest(BaseModel):
    format_type: Literal["sqlite", "json"] = "sqlite"
    notes: Optional[str] = Field(None, max_length=300)


class SemesterImportPreviewRequest(BaseModel):
    payload: str = Field(..., min_length=2)


class SemesterImportPreviewOut(BaseModel):
    valid: bool
    export_kind: Optional[str] = None
    schema_version: Optional[str] = None
    semester_name: Optional[str] = None
    academic_year: Optional[str] = None
    counts: dict = Field(default_factory=dict)
    conflicting_semester_names: List[str] = Field(default_factory=list)
    has_cross_semester_repeat_links: bool = False
    warnings: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class SemesterImportCommitRequest(BaseModel):
    payload: str = Field(..., min_length=2)
    confirm: bool = False
    conflict_mode: Literal["create_new", "rename"] = "create_new"
    custom_semester_name: Optional[str] = Field(None, max_length=120)
