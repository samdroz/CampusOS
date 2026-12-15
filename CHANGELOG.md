# Changelog

All notable changes to **CampusOS** are documented in this file.

## [1.2.1] — Attendance & Security Patch (2026-12-15)

### Fixed
- **Attendance Today & Register:** Derived Today classes from the local calendar weekday, flagged overlapping legacy attendance entries, added session name input with save lock and inline error feedback, matched Today sessions by `session_name` using local calendar dates, and added delete confirmation, pagination, and session names to the attendance register (manually verified on Windows).
- **Backup & Import Validation:** Added a 50 MiB payload size limit (`413`) to `POST /api/import`, enforced an explicit `StudentProfile` field allowlist on full-backup restore, validated imported `avatar_image_data` via magic-byte PNG/JPEG/WebP checks, and fixed `HTTP_413_CONTENT_TOO_LARGE` status handling in academic profile import preview.
- **Origin/CSRF Consistency:** Enforced `verify_csrf_protection` on `/api/performance/assessment-schemes/impact-check` and `/api/sessions/schedule/impact-check`.

## [1.2.0] — A More Personal Academic Workspace (2026-12-10)

### Added
- **5-Category Navigation & Warm Paper / Deep Slate Design System:** Consolidated sidebar navigation into `Today`, `Classes`, `Work`, `Progress`, and `Setup`, with responsive desktop/tablet/mobile layouts, Light (`#F6F1E7`, `#2F3A8F`), Dark (`#14151C`, `#8E9BFF`), and System themes, plus locally bundled `@fontsource/space-grotesk` and `@fontsource/inter`.
- **Profile Customisation (`AvatarPickerModal`, `ProfileAvatar`):** Built-in 20-avatar pack, custom photo upload (cropped/resized locally), and customisable initials colors.
- **Fully Customisable Period Schedules (`PeriodScheduleEditor`):** Dynamic add/remove/rename/reorder/duplicate/insert periods & breaks, Quick Schedule Builder with duration presets (`30m`–`90m`), Auto-align timings, semester-specific schedules, day-specific overrides, non-teaching days, copy-from-semester, and protected `ClassSession` impact checking/reassignment.
- **Fully Customisable Internal Assessment System (`AssessmentConfigEditor`):** Dynamic assessment components with stable DB IDs, configurable at Semester Default, Subject Category, and Individual Subject scopes; 8 editable starter templates; reusable custom templates; `sum_applicable`, `simple_average`, `weighted_average`, `best_n`, `highest`, and `manual` (Manual Final Marks) calculation modes; grouped dynamic Marks table; and historical mark archive/delete protection.
- **Application-Wide Motion System:** Shared CSS motion tokens (`--dur-instant` through `--dur-progress`, `--ease-out`), GPU-friendly drawer/modal/list/button transitions, smooth targeted theme transitions, and **Motion & transitions** (`System default`, `Full motion`, `Reduced motion`) under `Settings > Appearance`.
- **Desktop Date/Time Pickers & Context Menus:** Clickable calendar `DatePicker` with `DD/MM/YYYY` manual input and `TimePicker` with non-stealing numeric focus, plus custom right-click context menus on calendar items.
- **Database Schema Migrations 006–009 (`schema_version = 9`):** Added `Subject.short_name`, `Subject.subject_type`, `Exam.topics_json`, `Note.color`, `PeriodTiming` (with `semester_id` and `day_of_week`), `SemesterScheduleDay`, `SemesterMilestone`, profile avatar fields, `AssessmentScheme`, `AssessmentComponent`, and `InternalAssessment.component_id`.

### Improved
- **Desktop Space Utilisation & Settings Separation:** Removed rigid `1208px` content cap, separated academic `Setup` from personal `Settings`, and fixed sidebar active-state highlighting when viewing standalone `Settings`.
- **Record Editing Workflows:** Complete editing for calendar events (preserving original DB IDs), examinations (`ExamDetail`, `Work > Exams`, and `Classes > Calendar` linked records without resetting syllabus topics), assignments, and timetable slots.
- **Backup & Restore:** JSON backup export/import now preserves `assessment_schemes`, `assessment_components`, and `component_id` links alongside full SQLite snapshots.

### Fixed
- **DatePicker Popup Overflow:** Rendered `DatePicker` calendar popups via a viewport-aware React portal (`document.body`) with `12px` edge clearance, automatic horizontal alignment, vertical flipping, and resize/scroll recalculation.
- **Drawer Focus Stability:** Prevented `Drawer` initial focus timer from stealing focus if the user already focused an input inside the drawer, and fixed `TimePicker` digit entry focus loss.
- **Calendar Agenda Title Visibility:** Fixed `ListRow` `subjectLabel` chip from squeezing event titles to zero width in narrow agenda columns.
- **Timetable Override Visibility:** Ensured Saturday/Sunday appear in the timetable grid whenever they have a teaching schedule override.

### Accessibility
- Added `System default`, `Full motion`, and `Reduced motion` preferences respecting OS `prefers-reduced-motion` without requiring a restart.
- Added keyboard-accessible Move Up / Move Down reordering controls in both `PeriodScheduleEditor` and `AssessmentConfigEditor`.

### Data Compatibility
- Backward-compatible sequential SQLite migrations (`001`–`009`) preserve all v1.0.1 and v1.1.0 academic records, automatically create pre-migration SQLite backups, and lazily map legacy `InternalAssessment` categories into configurable `AssessmentComponent`s.

## [1.1.0] — The Academic Lifecycle Update (2026-12-09)

### Added
- **Multi-Semester Lifecycle Management:** Create, activate, browse, archive, and reopen semesters; copy subject definitions, timetables, and regulation assignments between terms; read-only archived semester protection enforced across backend and UI.
- **Configurable Academic Rules Engine:** Institution-independent Basic and Advanced modes supporting custom letter grades, grade-point mappings, fractional credits (up to 3 decimal places), failed/repeated/pass-fail/non-credit policies, course category defaults, subject-specific overrides, regulation versioning, and offline JSON profile sharing.
- **GPA, CGPA & Attempt History (`PerformancePage`):** Credit-weighted GPA and cumulative CGPA calculations, explicit separation between official confirmed results and calculated/approximate results, and full attempt history (arrear, supplementary, improvement) without overwriting past attempts.
- **Internal Marks Centre & Predictor (`InternalMarksPage`):** 9 deterministic assessment calculation strategies (`simple_average`, `weighted_average`, `best_n`, `sum_applicable`, `normalized`, `direct`, `threshold`, `completion`, `manual`), linked exam/assignment references, and what-if outcome predictor.
- **Attendance Predictor & What-If Simulator:** Configurable default and subject-specific attendance thresholds, excused/cancelled class policies, safe-absence budgets, and consecutive recovery class calculations.
- **Unified Academic Calendar (`CalendarPage`):** Monthly, weekly, and agenda views combining bounded recurring timetable sessions, assignments, exams, internal assessments, holidays, and personal events.
- **Academic Risk Dashboard:** Deterministic, explainable risk alerts integrated into `DashboardPage` with severity levels, rationale, corrective actions, and missing-data disclaimers.
- **Historical Academic Analytics (`AnalyticsPage`):** Locally rendered CSS-variable SVG charts for semester GPA trends, cumulative CGPA progression, credit completion, and subject-wise attendance.
- **Backup Reliability & Semester Portability:** Verified atomic SQLite/JSON snapshots with SHA-256 verification (`BackupHistory`), pre-migration & pre-restore safety backups, configurable startup auto-backups with retention rules, and single-semester export/import with conflict preview.

- **UI/UX Redesign & New Branding:** New minimalist CampusOS stacked-layers icon (`assets/branding/icon.ico`, `campusos-logo.png`), grouped sidebar (`WORKSPACE`, `ACADEMICS`, `MANAGEMENT`) with simplified branding, bottom-left profile popover, independent two-pane Settings workspace (`Profile`, `Appearance` miniature theme previews, `Preferences`, `Backup & Recovery`, `About CampusOS`), balanced 3-column Dashboard layout, compact empty states, time-aware greetings (`Good Morning`/`Good Afternoon`/`Good Evening`), and 138 deterministic playful Dashboard messages.

### Changed
- Sequential versioned SQLite migration system (`001`–`005`, `schema_version = 5`) replacing `Base.metadata.create_all()`.
- Persistent versioned migration welcome banner dismissal (`campusos_dismissed_migrations`) and `Cache-Control: no-store` HTML headers.
- Route-level code splitting (`React.lazy` + `Suspense`) with zero Vite chunk warnings.
- Canonical production Windows icon moved to `assets/branding/icon.ico`.
- Replaced external Google Fonts references with local/system font stacks for 100% offline execution.

## [1.0.1]
- Verified Windows desktop startup handshake and dynamic loopback port selection.
- Local-first single-semester dashboard, subjects, timetable, assignments, exams, attendance, notes, command palette, and JSON export/import.
