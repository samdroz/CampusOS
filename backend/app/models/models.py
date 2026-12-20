from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Text, Boolean, Float, DateTime, ForeignKey, UniqueConstraint, Index, text
)
from sqlalchemy.orm import relationship
from backend.app.core.database import Base


class SchemaMigration(Base):
    __tablename__ = "schema_migrations"

    version = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False)
    checksum = Column(String(64), nullable=False)
    applied_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class AcademicRegulationProfile(Base):
    __tablename__ = "academic_regulation_profiles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    code = Column(String(40), nullable=True)
    institution = Column(String(200), nullable=True)
    university = Column(String(200), nullable=True)
    degree = Column(String(100), nullable=True)
    programme = Column(String(150), nullable=True)
    department = Column(String(150), nullable=True)
    regulation_year = Column(String(20), nullable=True)
    mode = Column(String(20), default="basic", nullable=False)  # basic | advanced
    description = Column(Text, nullable=True)
    is_archived = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    versions = relationship(
        "AcademicRegulationVersion",
        back_populates="profile",
        order_by="AcademicRegulationVersion.version_number.desc()",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class AcademicRegulationVersion(Base):
    __tablename__ = "academic_regulation_versions"

    id = Column(Integer, primary_key=True, index=True)
    profile_id = Column(
        Integer,
        ForeignKey("academic_regulation_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    version_number = Column(Integer, nullable=False)
    version_label = Column(String(60), nullable=True)
    is_locked = Column(Boolean, default=False, nullable=False)
    rules_json = Column(Text, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("profile_id", "version_number", name="uq_reg_profile_version"),
    )

    profile = relationship("AcademicRegulationProfile", back_populates="versions")
    semesters = relationship("Semester", back_populates="regulation_version")


class Semester(Base):
    __tablename__ = "semesters"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    semester_number = Column(Integer, nullable=True)
    academic_year = Column(String(30), nullable=True)
    start_date = Column(String(20), nullable=True)
    end_date = Column(String(20), nullable=True)
    status = Column(String(20), default="active", nullable=False, index=True)  # planned, active, archived
    is_current = Column(Boolean, default=False, nullable=False, index=True)
    is_legacy_migrated = Column(Boolean, default=False, nullable=False)
    is_historical_only = Column(Boolean, default=False, nullable=False)
    regulation_version_id = Column(
        Integer,
        ForeignKey("academic_regulation_versions.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    notes = Column(Text, nullable=True)
    archived_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    __table_args__ = (
        Index(
            "uq_semesters_single_current",
            "is_current",
            unique=True,
            sqlite_where=text("is_current = 1"),
        ),
    )

    regulation_version = relationship("AcademicRegulationVersion", back_populates="semesters")
    academic_record = relationship(
        "SemesterAcademicRecord",
        back_populates="semester",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    subject_results = relationship(
        "SubjectResult",
        back_populates="semester",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    internal_assessments = relationship(
        "InternalAssessment",
        back_populates="semester",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    subjects = relationship(
        "Subject",
        back_populates="semester",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    notes_items = relationship(
        "Note",
        back_populates="semester",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    calendar_events = relationship(
        "CalendarEvent",
        back_populates="semester",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    milestones = relationship(
        "SemesterMilestone",
        back_populates="semester",
        order_by="SemesterMilestone.sort_order.asc()",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @property
    def official_gpa(self):
        return self.academic_record.official_gpa if self.academic_record else None

    @property
    def official_credits(self):
        return (
            self.academic_record.official_earned_credits
            if self.academic_record
            else None
        )


class Subject(Base):
    __tablename__ = "subjects"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(Integer, ForeignKey("semesters.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    code = Column(String(30), nullable=False, index=True)
    short_name = Column(String(24), nullable=True)
    subject_type = Column(String(20), default="theory", nullable=False)
    description = Column(Text, nullable=True)
    color = Column(String(20), default="#6366F1", nullable=False)
    instructor = Column(String(120), nullable=True)
    credits = Column(Float, default=3.0, nullable=False)
    category = Column(String(60), default="theory", nullable=False)
    rule_override_json = Column(Text, nullable=True)
    attendance_target_override = Column(Float, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("semester_id", "code", "subject_type", name="uq_subject_semester_code_type"),
    )

    semester = relationship("Semester", back_populates="subjects")
    # Relationships with cascade delete
    sessions = relationship("ClassSession", back_populates="subject", cascade="all, delete-orphan", passive_deletes=True)
    assignments = relationship("Assignment", back_populates="subject", cascade="all, delete-orphan", passive_deletes=True)
    exams = relationship("Exam", back_populates="subject", cascade="all, delete-orphan", passive_deletes=True)
    attendance_records = relationship("AttendanceRecord", back_populates="subject", cascade="all, delete-orphan", passive_deletes=True)
    notes = relationship("Note", back_populates="subject", cascade="all, delete-orphan", passive_deletes=True)
    results = relationship("SubjectResult", back_populates="subject", cascade="all, delete-orphan", passive_deletes=True)
    internal_assessments = relationship("InternalAssessment", back_populates="subject", cascade="all, delete-orphan", passive_deletes=True)


class SemesterAcademicRecord(Base):
    __tablename__ = "semester_academic_records"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(
        Integer,
        ForeignKey("semesters.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    official_gpa = Column(Float, nullable=True)
    official_cgpa = Column(Float, nullable=True)
    official_earned_credits = Column(Float, nullable=True)
    official_attempted_credits = Column(Float, nullable=True)
    official_internal_marks_note = Column(Text, nullable=True)
    is_official_confirmed = Column(Boolean, default=False, nullable=False)
    is_historical_rounded = Column(Boolean, default=False, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    semester = relationship("Semester", back_populates="academic_record")


class SubjectResult(Base):
    __tablename__ = "subject_results"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(
        Integer,
        ForeignKey("semesters.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    subject_id = Column(
        Integer,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    canonical_course_key = Column(String(60), nullable=True, index=True)
    linked_previous_result_id = Column(
        Integer,
        ForeignKey("subject_results.id", ondelete="SET NULL"),
        nullable=True,
    )
    attempt_number = Column(Integer, default=1, nullable=False)
    attempt_type = Column(String(30), default="regular", nullable=False)  # regular, supplementary, arrear, repeat, improvement
    exam_date = Column(String(20), nullable=True)
    credits = Column(Float, nullable=False)
    internal_marks_obtained = Column(Float, nullable=True)
    internal_marks_max = Column(Float, nullable=True)
    external_marks_obtained = Column(Float, nullable=True)
    external_marks_max = Column(Float, nullable=True)
    total_marks_obtained = Column(Float, nullable=True)
    total_marks_max = Column(Float, nullable=True)
    total_percentage = Column(Float, nullable=True)
    grade_letter = Column(String(16), nullable=True)
    grade_point = Column(Float, nullable=True)
    is_passed = Column(Boolean, nullable=True)
    is_absent = Column(Boolean, default=False, nullable=False)
    is_official = Column(Boolean, default=False, nullable=False)
    result_status = Column(String(30), default="pending", nullable=False)  # pending, graded, passed, failed, absent, withheld, incomplete, exempt
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    semester = relationship("Semester", back_populates="subject_results")
    subject = relationship("Subject", back_populates="results")


class InternalAssessment(Base):
    __tablename__ = "internal_assessments"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(
        Integer,
        ForeignKey("semesters.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    subject_id = Column(
        Integer,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    exam_id = Column(Integer, ForeignKey("exams.id", ondelete="SET NULL"), nullable=True, index=True)
    assignment_id = Column(Integer, ForeignKey("assignments.id", ondelete="SET NULL"), nullable=True, index=True)
    component_id = Column(Integer, ForeignKey("assessment_components.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(200), nullable=False)
    category = Column(String(60), default="continuous_assessment", nullable=False)
    assessment_date = Column(String(20), nullable=True)
    max_marks = Column(Float, nullable=False)
    obtained_marks = Column(Float, nullable=True)
    weight = Column(Float, nullable=True)
    status = Column(String(20), default="upcoming", nullable=False)  # upcoming, awaiting_results, graded, absent, excused, cancelled
    counts_toward_internal = Column(Boolean, default=True, nullable=False)
    is_official = Column(Boolean, default=False, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    semester = relationship("Semester", back_populates="internal_assessments")
    subject = relationship("Subject", back_populates="internal_assessments")


class ClassSession(Base):
    __tablename__ = "class_sessions"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    day_of_week = Column(Integer, nullable=False)  # 0=Monday, ..., 6=Sunday
    start_time = Column(String(10), nullable=False)  # "09:00"
    end_time = Column(String(10), nullable=False)    # "10:30"
    room = Column(String(50), nullable=True)
    instructor = Column(String(120), nullable=True)
    session_type = Column(String(50), default="Lecture", nullable=False)

    subject = relationship("Subject", back_populates="sessions")


class Assignment(Base):
    __tablename__ = "assignments"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    due_date = Column(String(30), nullable=False, index=True)  # YYYY-MM-DD or YYYY-MM-DDTHH:MM
    priority = Column(String(20), default="medium", nullable=False)  # urgent, high, medium, low
    status = Column(String(20), default="todo", nullable=False, index=True)  # todo, in_progress, completed
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    subject = relationship("Subject", back_populates="assignments")


class Exam(Base):
    __tablename__ = "exams"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    exam_date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    start_time = Column(String(10), nullable=False)            # "14:00"
    end_time = Column(String(10), nullable=True)               # "16:00"
    location = Column(String(100), nullable=True)
    weight = Column(Float, nullable=True)                      # e.g. 30.0 for 30%
    notes = Column(Text, nullable=True)
    topics_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    subject = relationship("Subject", back_populates="exams")


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    status = Column(String(20), default="present", nullable=False)  # present, absent, excused, cancelled
    session_name = Column(String(80), default="Regular Class", nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("subject_id", "date", "session_name", name="uq_subject_date_session"),
    )

    subject = relationship("Subject", back_populates="attendance_records")


class Note(Base):
    __tablename__ = "notes"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(Integer, ForeignKey("semesters.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=True, index=True)
    title = Column(String(255), nullable=False)
    content = Column(Text, nullable=False)
    tags = Column(String(255), nullable=True)  # Comma separated
    color = Column(String(20), nullable=True)  # yellow | blue | green | null
    is_pinned = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    semester = relationship("Semester", back_populates="notes_items")
    subject = relationship("Subject", back_populates="notes")


class Setting(Base):
    __tablename__ = "settings"

    key = Column(String(50), primary_key=True)
    value = Column(Text, nullable=False)


class StudentProfile(Base):
    __tablename__ = "student_profile"

    id = Column(Integer, primary_key=True, default=1)
    # Personal profile
    full_name = Column(String(120), nullable=False)
    preferred_name = Column(String(120), nullable=True)
    roll_number = Column(String(50), nullable=True)
    register_number = Column(String(50), nullable=True)
    email = Column(String(120), nullable=True)

    # Academic profile
    institution = Column(String(200), nullable=True)
    degree = Column(String(100), nullable=True)
    department = Column(String(150), nullable=True)
    admission_year = Column(String(20), nullable=True)
    academic_year = Column(String(20), nullable=True)
    semester = Column(String(20), nullable=True)  # Legacy compatibility field synced from active Semester
    university = Column(String(200), nullable=True)
    total_semesters = Column(Integer, nullable=True)

    # Academic Setup / Preferences
    attendance_target = Column(Float, default=75.0, nullable=False)
    onboarding_completed = Column(Boolean, default=False, nullable=False)

    # Profile picture customisation (v1.2.0)
    avatar_mode = Column(String(20), default="initials", nullable=False)  # initials | builtin | upload
    avatar_id = Column(String(80), nullable=True)
    avatar_initials_color = Column(String(20), default="#2F3A8F", nullable=False)
    avatar_image_data = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class CalendarEvent(Base):
    """
    Phase 4 user-created academic calendar entries (holidays, single-date cancelled classes,
    academic milestones, and personal events). Derived timetable/assignment/exam/assessment events
    are computed dynamically from their authoritative tables rather than duplicated here.
    """

    __tablename__ = "calendar_events"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(Integer, ForeignKey("semesters.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(200), nullable=False)
    event_type = Column(String(30), default="personal", nullable=False)  # holiday | personal | exam | milestone | cancelled_session
    event_date = Column(String(20), nullable=False, index=True)  # Local YYYY-MM-DD
    end_date = Column(String(20), nullable=True)  # Local YYYY-MM-DD (inclusive multi-day)
    start_time = Column(String(10), nullable=True)  # 24h HH:MM
    end_time = Column(String(10), nullable=True)  # 24h HH:MM
    is_all_day = Column(Boolean, default=True, nullable=False)
    location = Column(String(120), nullable=True)
    description = Column(Text, nullable=True)
    color = Column(String(20), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    semester = relationship("Semester", back_populates="calendar_events")
    subject = relationship("Subject")


class BackupHistory(Base):
    """
    Phase 5 local backup audit & retention ledger.
    Tracks verified manual, automatic, pre-migration, pre-restore, and semester-export snapshots.
    """

    __tablename__ = "backup_history"

    id = Column(Integer, primary_key=True, index=True)
    backup_type = Column(String(30), nullable=False, index=True)  # manual | auto | pre_migration | pre_restore | semester_export
    format_type = Column(String(20), nullable=False, default="sqlite")  # sqlite | json
    file_path = Column(String(500), nullable=False)
    file_size_bytes = Column(Integer, nullable=False, default=0)
    checksum = Column(String(64), nullable=False)
    schema_version = Column(Integer, nullable=False, default=5)
    is_protected = Column(Boolean, nullable=False, default=True)  # Protected backups (e.g. manual) are never auto-pruned
    status = Column(String(20), nullable=False, default="verified")  # verified | failed | restored
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)


class PeriodTiming(Base):
    """Configurable daily bell schedule / period timings for Timetable & Today strip."""

    __tablename__ = "period_timings"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(Integer, ForeignKey("semesters.id", ondelete="CASCADE"), nullable=True, index=True)
    day_of_week = Column(Integer, nullable=True, index=True)  # NULL = weekly default; 0..6 = day override
    label = Column(String(60), nullable=False)
    start_time = Column(String(10), nullable=False)  # HH:MM
    end_time = Column(String(10), nullable=False)    # HH:MM
    kind = Column(String(20), default="class", nullable=False)  # class | break
    sort_order = Column(Integer, default=0, nullable=False)


class SemesterScheduleDay(Base):
    """Per-semester weekday configuration (e.g. non-teaching days)."""

    __tablename__ = "semester_schedule_days"
    __table_args__ = (
        UniqueConstraint("semester_id", "day_of_week", name="uq_semester_schedule_day"),
    )

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(Integer, ForeignKey("semesters.id", ondelete="CASCADE"), nullable=False, index=True)
    day_of_week = Column(Integer, nullable=False)  # 0..6
    is_non_teaching = Column(Boolean, default=False, nullable=False)


class SemesterMilestone(Base):
    """Manually configurable semester journey milestones (Internal 1, Model exam, etc.)."""

    __tablename__ = "semester_milestones"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(Integer, ForeignKey("semesters.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(120), nullable=False)
    target_date = Column(String(20), nullable=True)  # YYYY-MM-DD
    is_completed = Column(Boolean, default=False, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    semester = relationship("Semester", back_populates="milestones")


class AssessmentScheme(Base):
    """Configurable assessment structure at semester, category, subject, or reusable template scope."""

    __tablename__ = "assessment_schemes"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(Integer, ForeignKey("semesters.id", ondelete="CASCADE"), nullable=True, index=True)
    subject_category = Column(String(40), nullable=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=True, index=True)
    template_name = Column(String(120), nullable=True)
    calculation_method = Column(String(40), default="sum_applicable", nullable=False)
    best_n_count = Column(Integer, nullable=True)
    final_max_marks = Column(Float, default=100.0, nullable=False)
    rounding_mode = Column(String(20), default="half_up", nullable=False)
    min_passing_marks = Column(Float, nullable=True)
    manual_final_only = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    components = relationship(
        "AssessmentComponent",
        back_populates="scheme",
        cascade="all, delete-orphan",
        order_by="AssessmentComponent.sort_order.asc()",
    )


class AssessmentComponent(Base):
    """Individual configurable assessment column inside an AssessmentScheme."""

    __tablename__ = "assessment_components"

    id = Column(Integer, primary_key=True, index=True)
    scheme_id = Column(Integer, ForeignKey("assessment_schemes.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    component_type = Column(String(40), default="exam", nullable=False)
    max_marks = Column(Float, default=100.0, nullable=False)
    weight = Column(Float, nullable=True)
    is_required = Column(Boolean, default=True, nullable=False)
    is_included = Column(Boolean, default=True, nullable=False)
    is_enabled = Column(Boolean, default=True, nullable=False)
    is_archived = Column(Boolean, default=False, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)

    scheme = relationship("AssessmentScheme", back_populates="components")
