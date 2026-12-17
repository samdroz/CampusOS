from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, field_validator, model_validator, ConfigDict
import math
import re

from backend.app.schemas.regulations import SubjectRuleOverride

# Time and Date validation regex
TIME_REGEX = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
DATE_REGEX = re.compile(r"^\d{4}-\d{2}-\d{2}$")
HEX_COLOR_REGEX = re.compile(r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$")


# ===================== SEMESTER SCHEMAS =====================
class SemesterBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    semester_number: Optional[int] = Field(None, ge=1, le=30)
    academic_year: Optional[str] = Field(None, max_length=30)
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    status: str = Field(default="active", pattern="^(planned|active|archived)$")
    is_historical_only: bool = False
    official_gpa: Optional[float] = Field(None, ge=0.0, le=100.0)
    official_credits: Optional[float] = Field(None, ge=0.0, le=500.0)
    regulation_version_id: Optional[int] = None
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Semester name cannot be empty")
        return clean

    @field_validator("start_date", "end_date")
    @classmethod
    def validate_optional_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.strip():
            clean = v.strip()
            if not DATE_REGEX.match(clean):
                raise ValueError("Date must be in YYYY-MM-DD format")
            return clean
        return None

    @model_validator(mode="after")
    def validate_date_range(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("Semester end_date must be on or after start_date")
        return self


class SemesterCreate(SemesterBase):
    set_as_current: bool = False
    copy_from_semester_id: Optional[int] = None
    copy_subject_ids: Optional[List[int]] = None
    copy_timetable: bool = False
    copy_assessments: bool = True


class SemesterRolloverSubjectPreview(BaseModel):
    id: int
    name: str
    code: str
    credits: float
    category: str
    subject_type: str = "theory"


class SemesterRolloverPreviewOut(BaseModel):
    source_semester_id: int
    source_semester_name: str
    regulation_version_id: Optional[int] = None
    regulation_profile_name: Optional[str] = None
    regulation_version_label: Optional[str] = None
    subjects: List[SemesterRolloverSubjectPreview] = Field(default_factory=list)
    subjects_count: int = 0
    timetable_sessions_count: int = 0
    period_timings_count: int = 0
    assessment_schemes_count: int = 0
    subject_specific_schemes_count: int = 0


class SemesterUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    semester_number: Optional[int] = Field(None, ge=1, le=30)
    academic_year: Optional[str] = Field(None, max_length=30)
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    is_historical_only: Optional[bool] = None
    official_gpa: Optional[float] = Field(None, ge=0.0, le=100.0)
    official_credits: Optional[float] = Field(None, ge=0.0, le=500.0)
    regulation_version_id: Optional[int] = None
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip()
            if not clean:
                raise ValueError("Semester name cannot be empty")
            return clean
        return v

    @field_validator("start_date", "end_date")
    @classmethod
    def validate_optional_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip()
            if not clean:
                return None
            if not DATE_REGEX.match(clean):
                raise ValueError("Date must be in YYYY-MM-DD format")
            return clean
        return v


class SemesterOut(SemesterBase):
    id: int
    is_current: bool
    is_legacy_migrated: bool
    archived_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    regulation_profile_name: Optional[str] = None
    regulation_version_label: Optional[str] = None
    subjects_count: int = 0
    assignments_count: int = 0
    exams_count: int = 0
    attendance_count: int = 0
    notes_count: int = 0
    calendar_events_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class SemesterDeleteRequest(BaseModel):
    confirm: bool = False


# ===================== SUBJECT SCHEMAS =====================
class SubjectBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    code: str = Field(..., min_length=1, max_length=30)
    short_name: Optional[str] = Field(None, max_length=24)
    subject_type: str = Field(default="theory", pattern=r"^(theory|lab)$")
    description: Optional[str] = None
    color: str = Field(default="#6366F1")
    instructor: Optional[str] = None
    credits: float = Field(default=3.0, ge=0.0, le=30.0)
    category: str = Field(default="theory", min_length=1, max_length=60, pattern=r"^[a-z0-9_-]+$")
    rule_override: Optional[SubjectRuleOverride] = None
    attendance_target_override: Optional[float] = Field(None, ge=1.0, le=100.0)

    @field_validator("credits")
    @classmethod
    def validate_credits(cls, v: float) -> float:
        if not math.isfinite(v):
            raise ValueError("Credits must be a finite number")
        return round(float(v), 3)

    @field_validator("attendance_target_override")
    @classmethod
    def validate_att_override(cls, v: Optional[float]) -> Optional[float]:
        if v is None:
            return None
        if not math.isfinite(v):
            raise ValueError("Attendance target override must be a finite number")
        return round(float(v), 2)

    @field_validator("code")
    @classmethod
    def validate_code(cls, v: str) -> str:
        clean = v.strip().upper()
        if not clean:
            raise ValueError("Subject code cannot be empty")
        return clean

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Subject name cannot be empty")
        return clean

    @field_validator("color")
    @classmethod
    def validate_color(cls, v: str) -> str:
        v = v.strip()
        if not HEX_COLOR_REGEX.match(v):
            return "#6366F1"  # Default fallback if invalid hex
        return v


class SubjectCreate(SubjectBase):
    semester_id: Optional[int] = None


class SubjectUpdate(BaseModel):
    semester_id: Optional[int] = None  # Accepted only to reject cross-semester reassignment explicitly
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    code: Optional[str] = Field(None, min_length=1, max_length=30)
    short_name: Optional[str] = Field(None, max_length=24)
    subject_type: Optional[str] = Field(None, pattern=r"^(theory|lab)$")
    description: Optional[str] = None
    color: Optional[str] = None
    instructor: Optional[str] = None
    credits: Optional[float] = Field(None, ge=0.0, le=30.0)
    category: Optional[str] = Field(None, min_length=1, max_length=60, pattern=r"^[a-z0-9_-]+$")
    rule_override: Optional[SubjectRuleOverride] = None
    attendance_target_override: Optional[float] = Field(None, ge=1.0, le=100.0)

    @field_validator("credits")
    @classmethod
    def validate_credits(cls, v: Optional[float]) -> Optional[float]:
        if v is None:
            return None
        if not math.isfinite(v):
            raise ValueError("Credits must be a finite number")
        return round(float(v), 3)

    @field_validator("attendance_target_override")
    @classmethod
    def validate_att_override(cls, v: Optional[float]) -> Optional[float]:
        if v is None:
            return None
        if not math.isfinite(v):
            raise ValueError("Attendance target override must be a finite number")
        return round(float(v), 2)

    @field_validator("code")
    @classmethod
    def validate_code(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip().upper()
            if not clean:
                raise ValueError("Subject code cannot be empty")
            return clean
        return v

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip()
            if not clean:
                raise ValueError("Subject name cannot be empty")
            return clean
        return v


class SubjectOut(BaseModel):
    id: int
    semester_id: int
    name: str
    code: str
    short_name: Optional[str] = None
    subject_type: str = "theory"
    description: Optional[str] = None
    color: str
    instructor: Optional[str] = None
    credits: float
    category: str = "theory"
    rule_override_json: Optional[str] = None
    attendance_target_override: Optional[float] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ===================== CLASS SESSION (TIMETABLE) SCHEMAS =====================
class ClassSessionBase(BaseModel):
    subject_id: int
    day_of_week: int = Field(..., ge=0, le=6, description="0=Monday, 6=Sunday")
    start_time: str = Field(..., description="HH:MM format, e.g. 09:00")
    end_time: str = Field(..., description="HH:MM format, e.g. 10:30")
    room: Optional[str] = None
    instructor: Optional[str] = None
    session_type: str = Field(default="Lecture")

    @field_validator("start_time", "end_time")
    @classmethod
    def validate_time_format(cls, v: str) -> str:
        v = v.strip()
        if not TIME_REGEX.match(v):
            raise ValueError("Time must be in 24-hour HH:MM format (e.g. 09:30 or 14:00)")
        return v


class ClassSessionCreate(ClassSessionBase):
    @field_validator("end_time")
    @classmethod
    def validate_end_after_start(cls, v: str, info) -> str:
        start = info.data.get("start_time")
        if start and v <= start:
            raise ValueError("End time must be strictly after start time")
        return v


class ClassSessionUpdate(BaseModel):
    subject_id: Optional[int] = None
    day_of_week: Optional[int] = Field(None, ge=0, le=6)
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    room: Optional[str] = None
    instructor: Optional[str] = None
    session_type: Optional[str] = None

    @field_validator("start_time", "end_time")
    @classmethod
    def validate_time_format(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not TIME_REGEX.match(v):
                raise ValueError("Time must be in 24-hour HH:MM format")
            return v
        return v


class ClassSessionOut(ClassSessionBase):
    id: int
    semester_id: Optional[int] = None
    subject_name: Optional[str] = None
    subject_code: Optional[str] = None
    subject_color: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ===================== ASSIGNMENT SCHEMAS =====================
class AssignmentBase(BaseModel):
    subject_id: int
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    due_date: str = Field(..., description="ISO Date or DateTime string")
    priority: str = Field(default="medium", pattern="^(low|medium|high|urgent)$")
    status: str = Field(default="todo", pattern="^(todo|in_progress|completed)$")

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Assignment title cannot be empty")
        return clean


class AssignmentCreate(AssignmentBase):
    pass


class AssignmentUpdate(BaseModel):
    subject_id: Optional[int] = None
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    due_date: Optional[str] = None
    priority: Optional[str] = Field(None, pattern="^(low|medium|high|urgent)$")
    status: Optional[str] = Field(None, pattern="^(todo|in_progress|completed)$")


class AssignmentOut(AssignmentBase):
    id: int
    semester_id: Optional[int] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    subject_name: Optional[str] = None
    subject_code: Optional[str] = None
    subject_color: Optional[str] = None
    is_overdue: bool = False

    model_config = ConfigDict(from_attributes=True)


# ===================== EXAM SCHEMAS =====================
class ExamTopicItem(BaseModel):
    text: str = Field(..., min_length=1, max_length=240)
    done: bool = False


class ExamBase(BaseModel):
    subject_id: int
    title: str = Field(..., min_length=1, max_length=200)
    exam_date: str = Field(..., description="YYYY-MM-DD")
    start_time: str = Field(..., description="HH:MM format")
    end_time: Optional[str] = None
    location: Optional[str] = None
    weight: Optional[float] = Field(None, ge=0, le=100)
    notes: Optional[str] = None
    topics: Optional[List[ExamTopicItem]] = None

    @field_validator("exam_date")
    @classmethod
    def validate_date(cls, v: str) -> str:
        v = v.strip()
        if not DATE_REGEX.match(v):
            raise ValueError("Exam date must be in YYYY-MM-DD format")
        return v

    @field_validator("start_time")
    @classmethod
    def validate_start_time(cls, v: str) -> str:
        v = v.strip()
        if not TIME_REGEX.match(v):
            raise ValueError("Start time must be in HH:MM format")
        return v

    @field_validator("end_time")
    @classmethod
    def validate_end_time(cls, v: Optional[str]) -> Optional[str]:
        if v:
            v = v.strip()
            if not TIME_REGEX.match(v):
                raise ValueError("End time must be in HH:MM format")
            return v
        return v


class ExamCreate(ExamBase):
    pass


class ExamUpdate(BaseModel):
    subject_id: Optional[int] = None
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    exam_date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    location: Optional[str] = None
    weight: Optional[float] = Field(None, ge=0, le=100)
    notes: Optional[str] = None
    topics: Optional[List[ExamTopicItem]] = None

    @field_validator("exam_date")
    @classmethod
    def validate_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not DATE_REGEX.match(v):
                raise ValueError("Exam date must be in YYYY-MM-DD format")
            return v
        return v


class ExamOut(ExamBase):
    id: int
    semester_id: Optional[int] = None
    created_at: datetime
    subject_name: Optional[str] = None
    subject_code: Optional[str] = None
    subject_color: Optional[str] = None
    days_remaining: int = 0
    is_imminent: bool = False  # e.g. within 3 days
    is_past: bool = False

    model_config = ConfigDict(from_attributes=True)


# ===================== ATTENDANCE SCHEMAS =====================
class AttendanceRecordBase(BaseModel):
    subject_id: int
    date: str = Field(..., description="YYYY-MM-DD")
    status: str = Field(default="present", pattern="^(present|absent|excused|cancelled)$")
    session_name: str = Field(default="Regular Class", max_length=80)
    notes: Optional[str] = None

    @field_validator("date")
    @classmethod
    def validate_date(cls, v: str) -> str:
        v = v.strip()
        if not DATE_REGEX.match(v):
            raise ValueError("Attendance date must be in YYYY-MM-DD format")
        return v


class AttendanceRecordCreate(AttendanceRecordBase):
    pass


class AttendanceRecordUpdate(BaseModel):
    status: Optional[str] = Field(None, pattern="^(present|absent|excused|cancelled)$")
    session_name: Optional[str] = Field(None, max_length=80)
    notes: Optional[str] = None


class AttendanceRecordOut(AttendanceRecordBase):
    id: int
    semester_id: Optional[int] = None
    created_at: datetime
    subject_name: Optional[str] = None
    subject_code: Optional[str] = None
    subject_color: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class SubjectAttendanceStats(BaseModel):
    subject_id: int
    subject_name: str
    subject_code: str
    subject_color: str
    attended: int
    absent: int
    excused: int
    cancelled: int
    total_eligible: int  # present + absent (+ excused if count_as_attended policy)
    percentage: Optional[float] = None  # None if total_eligible == 0
    is_warning: bool = False  # exact unrounded ratio < effective threshold
    target_threshold: Optional[float] = 75.0
    is_custom_threshold: bool = False
    safe_to_miss: int = 0
    classes_needed_to_recover: Optional[int] = 0
    attendance_deficit: int = 0
    recovery_feasible: bool = True
    remaining_scheduled_classes: Optional[int] = None
    projected_max_percentage: Optional[float] = None
    achievable_in_remaining: Optional[bool] = None
    projection_note: Optional[str] = None
    status_label: str = "no_records"  # on_track | at_risk | no_records | threshold_unconfigured


class OverallAttendanceSummary(BaseModel):
    semester_id: Optional[int] = None
    total_attended: int
    total_absent: int
    total_excused: int
    total_cancelled: int
    total_eligible: int
    overall_percentage: Optional[float] = None
    is_warning: bool = False
    warning_threshold: float = 75.0
    excused_policy: str = "exclude"
    cancelled_policy: str = "exclude"
    safe_to_miss: int = 0
    classes_needed_to_recover: Optional[int] = 0
    attendance_deficit: int = 0
    recovery_feasible: bool = True
    status_label: str = "no_records"
    subjects: List[SubjectAttendanceStats]


class AttendanceSimulationRequest(BaseModel):
    subject_id: Optional[int] = None  # None = simulate overall semester attendance
    semester_id: Optional[int] = None
    additional_present: int = Field(default=0, ge=0, le=500)
    additional_absent: int = Field(default=0, ge=0, le=500)
    additional_excused: int = Field(default=0, ge=0, le=500)
    threshold_override: Optional[float] = Field(None, ge=1.0, le=100.0)
    excused_policy_override: Optional[str] = Field(None, pattern="^(exclude|count_as_attended)$")


class AttendanceSimulationOut(BaseModel):
    is_simulation: bool = True
    scope: str  # subject | overall
    subject_id: Optional[int] = None
    subject_name: Optional[str] = None
    baseline_attended: int
    baseline_eligible: int
    baseline_percentage: Optional[float] = None
    simulated_attended: int
    simulated_eligible: int
    simulated_percentage: Optional[float] = None
    target_threshold: Optional[float] = None
    is_below_threshold: bool = False
    safe_to_miss: int = 0
    classes_needed_to_recover: Optional[int] = 0
    attendance_deficit: int = 0
    recovery_feasible: bool = True
    status_label: str
    projection_note: Optional[str] = None


# ===================== NOTE SCHEMAS =====================
class NoteBase(BaseModel):
    subject_id: Optional[int] = None
    title: str = Field(..., min_length=1, max_length=255)
    content: str = Field(..., min_length=1)
    tags: Optional[str] = None
    color: Optional[str] = Field(None, pattern=r"^(yellow|blue|green)$")
    is_pinned: bool = False

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Note title cannot be empty")
        return clean


class NoteCreate(NoteBase):
    semester_id: Optional[int] = None


class NoteUpdate(BaseModel):
    subject_id: Optional[int] = None
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    content: Optional[str] = None
    tags: Optional[str] = None
    color: Optional[str] = Field(None, pattern=r"^(yellow|blue|green)$")
    is_pinned: Optional[bool] = None


class NoteOut(NoteBase):
    id: int
    semester_id: int
    created_at: datetime
    updated_at: datetime
    subject_name: Optional[str] = None
    subject_code: Optional[str] = None
    subject_color: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ===================== SETTINGS SCHEMAS =====================
class SettingsMap(BaseModel):
    student_name: str = ""
    student_id: Optional[str] = ""
    major: Optional[str] = ""
    attendance_threshold: float = 75.0
    week_start: str = "monday"  # monday | sunday
    theme: str = "dark"
    enable_notifications: bool = True


# ===================== STUDENT PROFILE SCHEMAS =====================
class StudentProfileBase(BaseModel):
    full_name: str = Field(default="", max_length=120)
    preferred_name: Optional[str] = Field(None, max_length=120)
    roll_number: Optional[str] = Field(None, max_length=50)
    register_number: Optional[str] = Field(None, max_length=50)
    email: Optional[str] = Field(None, max_length=120)

    institution: Optional[str] = Field(None, max_length=200)
    degree: Optional[str] = Field(None, max_length=100)
    department: Optional[str] = Field(None, max_length=150)
    admission_year: Optional[str] = Field(None, max_length=20)
    academic_year: Optional[str] = Field(None, max_length=20)
    semester: Optional[str] = Field(None, max_length=20)
    university: Optional[str] = Field(None, max_length=200)
    total_semesters: Optional[int] = Field(None, ge=1, le=20)

    attendance_target: float = Field(default=75.0, ge=1.0, le=100.0)
    onboarding_completed: bool = False

    avatar_mode: str = Field(default="initials", pattern="^(initials|builtin|upload)$")
    avatar_id: Optional[str] = Field(None, max_length=80)
    avatar_initials_color: str = Field(default="#2F3A8F", max_length=20)
    avatar_image_data: Optional[str] = None


class StudentProfileCreate(StudentProfileBase):
    full_name: str = Field(..., min_length=1, max_length=120)

    @field_validator("full_name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Full name cannot be blank")
        return clean


class StudentProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=1, max_length=120)
    preferred_name: Optional[str] = Field(None, max_length=120)
    roll_number: Optional[str] = Field(None, max_length=50)
    register_number: Optional[str] = Field(None, max_length=50)
    email: Optional[str] = Field(None, max_length=120)

    institution: Optional[str] = Field(None, max_length=200)
    degree: Optional[str] = Field(None, max_length=100)
    department: Optional[str] = Field(None, max_length=150)
    admission_year: Optional[str] = Field(None, max_length=20)
    academic_year: Optional[str] = Field(None, max_length=20)
    semester: Optional[str] = Field(None, max_length=20)
    university: Optional[str] = Field(None, max_length=200)
    total_semesters: Optional[int] = Field(None, ge=1, le=20)

    attendance_target: Optional[float] = Field(None, ge=1.0, le=100.0)
    onboarding_completed: Optional[bool] = None

    avatar_mode: Optional[str] = Field(None, pattern="^(initials|builtin|upload)$")
    avatar_id: Optional[str] = Field(None, max_length=80)
    avatar_initials_color: Optional[str] = Field(None, max_length=20)
    avatar_image_data: Optional[str] = None

    @field_validator("full_name")
    @classmethod
    def validate_name(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip()
            if not clean:
                raise ValueError("Full name cannot be blank")
            return clean
        return v


class StudentProfileOut(StudentProfileBase):
    id: int
    active_semester_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class OnboardingSetupItem(BaseModel):
    name: str
    code: str
    credits: float = Field(default=3.0, ge=0.0, le=30.0)
    instructor: Optional[str] = None
    color: str = "#6366F1"


class OnboardingExamItem(BaseModel):
    subject_code: str
    title: str
    exam_date: str
    start_time: str
    end_time: Optional[str] = None
    location: Optional[str] = None


class OnboardingAssignmentItem(BaseModel):
    subject_code: str
    title: str
    due_date: str
    priority: str = "medium"


class OnboardingScheduleItem(BaseModel):
    subject_code: str
    day_of_week: int
    start_time: str
    end_time: str
    room: Optional[str] = None
    session_type: str = "Lecture"


class OnboardingPayload(BaseModel):
    profile: StudentProfileCreate
    subjects: List[OnboardingSetupItem] = []
    exams: List[OnboardingExamItem] = []
    assignments: List[OnboardingAssignmentItem] = []
    sessions: List[OnboardingScheduleItem] = []
    semester_start_date: Optional[str] = None
    semester_end_date: Optional[str] = None
    academic_mode: Optional[str] = Field(None, pattern="^(basic|advanced)$")
    graduation_credits_required: Optional[float] = Field(None, gt=0.0, le=1000.0)

    @field_validator("semester_start_date", "semester_end_date")
    @classmethod
    def check_sem_dates(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        clean = v.strip()
        if not DATE_REGEX.match(clean):
            raise ValueError("Semester dates must be YYYY-MM-DD")
        return clean


# ===================== DASHBOARD & SEARCH SCHEMAS =====================
class NextClassInfo(BaseModel):
    id: int
    subject_id: int
    subject_name: str
    subject_code: str
    subject_color: str
    day_of_week: int
    start_time: str
    end_time: str
    room: Optional[str] = None
    instructor: Optional[str] = None
    session_type: str = "Lecture"
    is_today: bool = False


class DashboardOverview(BaseModel):
    student_name: str
    semester: Optional[SemesterOut] = None
    pending_assignments_count: int
    overdue_assignments_count: int
    completed_assignments_count: int
    upcoming_exams_count: int
    total_subjects_count: int
    overall_attendance_percentage: Optional[float] = None
    attendance_is_warning: bool = False
    warning_threshold: float = 75.0
    next_class: Optional[NextClassInfo] = None
    today_sessions: List[ClassSessionOut] = []
    upcoming_deadlines: List[AssignmentOut] = []
    upcoming_exams: List[ExamOut] = []
    recent_notes: List[NoteOut] = []
    subject_attendance: List[SubjectAttendanceStats] = []


class SearchItem(BaseModel):
    entity_type: str  # subject, assignment, exam, note, semester
    id: int
    title: str
    subtitle: Optional[str] = None
    badge: Optional[str] = None
    color: Optional[str] = None
    url: str
    semester_id: Optional[int] = None
    semester_name: Optional[str] = None


class SearchResult(BaseModel):
    query: str
    semester_id: Optional[int] = None
    all_semesters: bool = False
    results: List[SearchItem]


class PeriodTimingItem(BaseModel):
    id: Optional[int] = None
    semester_id: Optional[int] = None
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)
    label: str = Field(..., min_length=1, max_length=60)
    start_time: str = Field(..., pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    end_time: str = Field(..., pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    kind: str = Field(default="class", pattern=r"^(class|break)$")
    sort_order: int = 0

    model_config = ConfigDict(from_attributes=True)


class PeriodTimingsUpdate(BaseModel):
    semester_id: Optional[int] = None
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)
    timings: List[PeriodTimingItem]


class ScheduleSessionReassignment(BaseModel):
    session_id: int
    action: str = Field(..., pattern=r"^(reassign|delete)$")
    new_start_time: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    new_end_time: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")


class SemesterScheduleOut(BaseModel):
    semester_id: Optional[int] = None
    default_timings: List[PeriodTimingItem]
    day_overrides: dict[int, List[PeriodTimingItem]] = Field(default_factory=dict)
    non_teaching_days: List[int] = Field(default_factory=list)
    effective_by_day: dict[int, List[PeriodTimingItem]] = Field(default_factory=dict)


class SemesterScheduleUpdate(BaseModel):
    semester_id: Optional[int] = None
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)
    timings: Optional[List[PeriodTimingItem]] = None
    clear_override: bool = False
    is_non_teaching: Optional[bool] = None
    reassignments: List[ScheduleSessionReassignment] = Field(default_factory=list)


class ScheduleImpactCheckRequest(BaseModel):
    semester_id: Optional[int] = None
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)
    timings: List[PeriodTimingItem] = Field(default_factory=list)
    clear_override: bool = False
    is_non_teaching: Optional[bool] = None


class ScheduleAffectedSessionOut(BaseModel):
    id: int
    subject_id: int
    subject_name: Optional[str] = None
    subject_code: Optional[str] = None
    day_of_week: int
    start_time: str
    end_time: str
    room: Optional[str] = None
    session_type: str
    reason: str


class ScheduleImpactCheckOut(BaseModel):
    affected_sessions: List[ScheduleAffectedSessionOut]


class ScheduleCopySemesterRequest(BaseModel):
    source_semester_id: int
    target_semester_id: int


class SemesterMilestoneCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    target_date: Optional[str] = None
    is_completed: bool = False
    sort_order: int = 0


class SemesterMilestoneUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=120)
    target_date: Optional[str] = None
    is_completed: Optional[bool] = None
    sort_order: Optional[int] = None


class SemesterMilestoneOut(BaseModel):
    id: int
    semester_id: int
    title: str
    target_date: Optional[str] = None
    is_completed: bool
    sort_order: int

    model_config = ConfigDict(from_attributes=True)
