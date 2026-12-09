from datetime import date, datetime
import re
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DATE_REGEX = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_REGEX = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
HEX_COLOR_REGEX = re.compile(r"^#[0-9A-Fa-f]{6}$")

CalendarEventType = Literal["holiday", "personal", "exam", "milestone", "cancelled_session"]
CalendarItemSource = Literal[
    "custom_event",
    "timetable",
    "assignment",
    "exam",
    "internal_assessment",
    "semester_boundary",
]


def _parse_iso_date(v: str) -> str:
    clean = v.strip()
    if not DATE_REGEX.match(clean):
        raise ValueError("Date must be in YYYY-MM-DD format")
    try:
        date.fromisoformat(clean)
    except ValueError as exc:
        raise ValueError("Invalid calendar date") from exc
    return clean


class CalendarEventCreate(BaseModel):
    semester_id: Optional[int] = None
    subject_id: Optional[int] = None
    title: str = Field(..., min_length=1, max_length=200)
    event_type: CalendarEventType = "personal"
    event_date: str
    end_date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    is_all_day: bool = True
    location: Optional[str] = Field(None, max_length=120)
    description: Optional[str] = None
    color: Optional[str] = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Event title cannot be empty")
        return clean

    @field_validator("event_date")
    @classmethod
    def check_event_date(cls, v: str) -> str:
        return _parse_iso_date(v)

    @field_validator("end_date")
    @classmethod
    def check_end_date(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return _parse_iso_date(v)

    @field_validator("start_time", "end_time")
    @classmethod
    def check_time(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        clean = v.strip()
        if not TIME_REGEX.match(clean):
            raise ValueError("Time must be in 24-hour HH:MM format")
        return clean

    @field_validator("color")
    @classmethod
    def check_color(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        clean = v.strip()
        if not HEX_COLOR_REGEX.match(clean):
            raise ValueError("Color must be a #RRGGBB hex value")
        return clean

    @model_validator(mode="after")
    def validate_ranges(self):
        if self.end_date and self.end_date < self.event_date:
            raise ValueError("end_date must be on or after event_date")
        if not self.is_all_day and self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValueError("end_time must be strictly after start_time")
        return self


class CalendarEventUpdate(BaseModel):
    subject_id: Optional[int] = None
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    event_type: Optional[CalendarEventType] = None
    event_date: Optional[str] = None
    end_date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    is_all_day: Optional[bool] = None
    location: Optional[str] = Field(None, max_length=120)
    description: Optional[str] = None
    color: Optional[str] = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip()
        if not clean:
            raise ValueError("Event title cannot be empty")
        return clean

    @field_validator("event_date", "end_date")
    @classmethod
    def check_dates(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return _parse_iso_date(v)

    @field_validator("start_time", "end_time")
    @classmethod
    def check_time(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        clean = v.strip()
        if not TIME_REGEX.match(clean):
            raise ValueError("Time must be in 24-hour HH:MM format")
        return clean

    @field_validator("color")
    @classmethod
    def check_color(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        clean = v.strip()
        if not HEX_COLOR_REGEX.match(clean):
            raise ValueError("Color must be a #RRGGBB hex value")
        return clean


class CalendarEventOut(BaseModel):
    id: int
    semester_id: int
    subject_id: Optional[int] = None
    subject_code: Optional[str] = None
    subject_name: Optional[str] = None
    title: str
    event_type: str
    event_date: str
    end_date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    is_all_day: bool
    location: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UnifiedCalendarItemOut(BaseModel):
    uid: str
    source: CalendarItemSource
    source_id: Optional[int] = None
    semester_id: int
    semester_name: Optional[str] = None
    subject_id: Optional[int] = None
    subject_code: Optional[str] = None
    subject_name: Optional[str] = None
    title: str
    category: str  # timetable | assignment | exam | assessment | holiday | personal | milestone | cancelled_session | semester
    date: str  # Local YYYY-MM-DD occurrence date
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    is_all_day: bool = True
    is_editable: bool = False
    status: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    color: str = "#6366F1"
    deep_link_tab: str  # calendar | timetable | assignments | exams | internal-marks | semesters


class UnifiedCalendarFeedOut(BaseModel):
    date_from: str
    date_to: str
    semester_id: Optional[int] = None
    all_semesters: bool = False
    timetable_recurrence_status: Literal["active", "dates_required", "no_sessions"] = "no_sessions"
    timetable_notice: Optional[str] = None
    items: List[UnifiedCalendarItemOut] = Field(default_factory=list)
