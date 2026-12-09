# CampusOS v1.1.0 — Implementation Plan ("The Academic Lifecycle Update")

**Product Tagline:** *Your entire academic life. On your device. Under your control.*  
**Architecture:** Local-first Windows desktop (`CampusOS.exe` C# launcher -> `campusos-backend.exe` PyInstaller FastAPI -> bundled React 19 + TypeScript + Tailwind frontend -> `%APPDATA%\CampusOS\campusos.db` SQLite).  
**Constraints:** 100% offline, deterministic calculations only, zero AI/LLMs/cloud/telemetry, preserve existing v1.0.1 data and uncommitted UI token updates.

---

## 1. Proposed Architecture Extensions

### 1.1 Backend Layered Layout (`backend/app/`)
- **Progressive Schema Evolution (`models/models.py` + sequential migrations):**
  - **Phase 1:** `SchemaMigration` (`schema_migrations`) and `Semester` (`semesters`) only. Update `Subject` (`semester_id`, `UniqueConstraint("semester_id", "code")`), `Note` (`semester_id`), and `StudentProfile.total_semesters`.
  - **Phase 2:** `AcademicRegulationProfile`, `AcademicRegulationVersion`, plus fractional credit support on `Subject.credits` (preserving all existing integer credit values).
  - **Phase 3:** `InternalAssessment`, `SubjectResult` (preserving multiple academic attempt records for arrear, supplementary, and repeated assessments), and `SemesterAcademicRecord`.
  - **Phase 4:** `CalendarEvent`.
  - **Phase 5:** `BackupHistory` (if justified by implementation).
- **Pure Calculation Modules (`services/calculators/`):** HTTP-independent, deterministic, unit-testable modules:
  - `academic_rules.py`: Declarative config validation + grade-point lookup + GPA/CGPA strategies (credit-weighted, failed/repeat/pass-fail/zero-credit handling, rounding).
  - `assessment_calculator.py`: Internal marks strategies (`simple_average`, `weighted_average`, `best_n`, `sum_applicable`, `normalized`, `direct`, `threshold`, `completion`, `manual`) + what-if predictor (remaining internals, required external marks, feasibility & separate passing checks).
  - `attendance_calculator.py`: Threshold projections (safe-to-miss count, consecutive classes needed, what-if simulator, excused/cancelled inclusion rules).
- **Domain Services (`services/`):**
  - `migration_service.py`: Versioned SQLite migrator & pre-migration `sqlite3.backup()`.
  - `semester_service.py`: CRUD, active/view semantics, archive/reopen enforcement, selective template cloning (subjects/timetable/rules only—never historical marks/attendance/completion).
  - `profile_sharing_service.py`: Offline academic regulation profile JSON export/import with strict PII stripping and Pydantic preview validation.
  - `calendar_service.py`: Aggregates timetable sessions (recurring across semester `start_date`..`end_date`), assignments, exams, assessment dates, holidays, and personal academic events.
  - `analytics_service.py`: Risk dashboard rules (with explicit insufficient-data / config-required states) and multi-semester historical trends.
  - `backup_service.py`: Version `2.0` full backups, `1.0` legacy import compatibility, semester-scoped export/import, automatic local backups with retention, pre-restore backups.
- **API Routers (`api/`):**
  - Extend existing: `subjects.py`, `sessions.py`, `assignments.py`, `exams.py`, `attendance.py`, `notes.py`, `dashboard.py`, `search.py`, `profile.py`, `backup.py`.
  - Add new: `semesters.py` (Phase 1), `regulations.py` (Phase 2), `academics.py` & `assessments.py` (Phase 3), `calendar.py` (Phase 4), `analytics.py` (Phase 5).
  - Enforce `verify_csrf_protection` consistently across **all** state-changing API endpoints (existing and new), plus backend semester isolation and archived-semester write locks (`403`/`409` when archived).

### 1.2 Frontend Architecture (`frontend/src/`)
- **Semester State & Stale-Request Protection (`App.tsx`):**
  - Distinguish `activeSemesterId` (student's current term) from `viewedSemesterId` (currently browsed term).
  - Maintain `requestSeqRef` + `AbortController` so switching semesters cancels/ignores stale responses.
  - Replace silent `.catch(() => [])` fallbacks with explicit error state so backend errors never masquerade as empty semesters.
  - Propagate `isViewedSemesterArchived` to pages to disable/lock mutations with clear "Reopen Semester to Edit" UX.
- **Header & Navigation (`Header.tsx`, `Sidebar.tsx`, `CommandPalette.tsx`):**
  - Global **Semester Selector** dropdown in `Header.tsx` showing active badge, archived lock icon, and quick "Manage Semesters" link.
  - Clean Sidebar grouping:
    - **Workspace:** Dashboard, Calendar, Subjects, Timetable, Assignments, Examinations, Attendance, Notes
    - **Academic:** Performance (GPA/CGPA), Internal Marks, Analytics, Semesters & Rules
    - **System:** Settings
  - Extend `Ctrl+K` Command Palette with quick actions (create/switch semester, add assessment, open GPA/predictor/calendar/analytics, export profile, create backup) and optional cross-semester search toggle.
- **UI/UX & Styling:** Preserve the user's uncommitted CSS-variable theme system (`#141415`/`#19191b` dark, `#fafafa`/`#ffffff` light), remove external Google Fonts `@import` in `index.css` for strict offline hygiene, and bundle lightweight SVG/HTML charts locally (no external CDN dependencies).

---

## 2. Implementation Phases & Affected Files

### Phase 1: Semester Infrastructure & Database Migration
- **Backend:** `models/models.py`, `services/migration_service.py`, `migrations/v1_1_0.py`, `services/semester_service.py`, `api/semesters.py`, semester scoping in `subjects.py`, `sessions.py`, `assignments.py`, `exams.py`, `attendance.py`, `notes.py`, `dashboard.py`, `search.py`, `profile.py`, `backup_service.py`, `main.py`, `schemas/schemas.py`.
- **Frontend:** `types/index.ts`, `api/client.ts`, `App.tsx`, `components/Header.tsx` (Semester Selector), `components/Sidebar.tsx`, `pages/SemestersPage.tsx`, archived read-only banners/guards across existing pages.
- **Tests:** v1.0.1 DB fixture migration tests (success, legacy fallback, empty, partial, idempotent, WAL backup, failure rollback), semester CRUD, isolation, archive write-lock, code reuse across semesters, frontend selector & stale-request tests.

### Phase 2: Configurable Academic Rules Engine & Offline Profile Sharing
- **Backend:** Migration `002` (`AcademicRegulationProfile`, `AcademicRegulationVersion`, fractional `Subject.credits` preserving existing integer values), `services/calculators/academic_rules.py`, `services/profile_sharing_service.py`, `api/regulations.py`, `schemas/regulations.py`, `docs/v1.1.0/ACADEMIC_RULES.md`, `docs/v1.1.0/ACADEMIC_PROFILE_FORMAT.md`.
- **Frontend:** `pages/AcademicRulesPage.tsx` (Basic vs. Advanced mode toggle, custom grade scales, category profiles, regulation versioning, offline JSON profile export + validated import preview).
- **Tests:** Declarative rule validation, fractional credits & rounding precision, versioning isolation (changing current rules never mutates historical semesters), PII exclusion from profile exports, malformed JSON rejection, frontend mode switch & import preview tests.

### Phase 3: GPA/CGPA Management, Internal Marks Centre & Predictor
- **Backend:** Migration `003` (`InternalAssessment`, multi-attempt `SubjectResult` preserving arrear/supplementary/repeat attempts without overwriting failed records, `SemesterAcademicRecord`), `services/calculators/assessment_calculator.py`, `api/academics.py`, `api/assessments.py`, `schemas/academics.py`.
- **Frontend:** `pages/PerformancePage.tsx` (GPA/CGPA actual vs. official vs. target simulator, credit tracker, failed/repeated attempt history) and `pages/InternalMarksPage.tsx` (assessment table, categories/statuses, strategy calculation breakdown, what-if internal/external marks predictor).
- **Tests:** Credit-weighted GPA/CGPA, zero-credit, failed & multi-attempt repeat rules, missing grades, official vs. calculated vs. simulated separation, Best-N, weighted/normalized averages, absent/missing handling, impossible target detection.

### Phase 4: Productivity Improvements (Attendance, Calendar, Command Palette, Onboarding)
- **Backend:** Migration `004` (`CalendarEvent`), `services/calculators/attendance_calculator.py` (extend `attendance_service.py`), `services/calendar_service.py`, `api/calendar.py`, `api/search.py`, `api/profile.py`.
- **Frontend:** Extend `AttendancePage.tsx` (bunk allowance, consecutive recovery count, what-if simulator, subject threshold overrides), add `pages/CalendarPage.tsx` (Monthly/Weekly/Agenda views, holidays & personal events, deep links), extend `CommandPalette.tsx`, extend `OnboardingModal.tsx` (skippable academic setup + migration notice banner for upgraded users).
- **Tests:** Attendance zero/100%/boundary cases, calendar aggregation & missing-date guard for recurring timetable, command palette actions & cross-semester search, onboarding skip/migration behavior.

### Phase 5: Academic Risk Dashboard, Historical Analytics & Backup Reliability
- **Backend:** Optional Migration `005` (`BackupHistory` if justified), `services/analytics_service.py`, `api/analytics.py`, extend `dashboard_service.py` (deterministic risk insights with insufficient-data states), extend `backup_service.py` & `api/backup.py` (semester-specific export/import, auto-backups & retention). Degree completion analytics must use an explicitly configured graduation credit requirement and never fabricate a completion percentage when total required credits are unknown.
- **Frontend:** Extend `DashboardPage.tsx` (Academic Risk panel), add `pages/AnalyticsPage.tsx` (lightweight local SVG charts for GPA/CGPA trend, attendance comparison, internal performance, assignment completion, degree credits, honest empty states), extend `SettingsPage.tsx` (backup history, retention settings, auto-backup controls, local-drive disclaimer).
- **Tests:** Risk rule transparency & insufficient-data handling, analytics calculations without fabricated zeros, v1.0 & v2.0 backup restore, semester import conflict handling, retention pruning without touching manual backups.

### Phase 6: Final QA, Security Review & Windows Release Preparation
- **Checks:** Full backend + frontend regression, `tsc -b`, `oxlint`, offline smoke test, Vite bundle code-splitting optimization (chunk warning > 500 kB observed in Phase 3), security audit (CSRF, loopback, origin, PII logging), `icon.ico` restoration/verification, version bump to `1.1.0` (`tauri.conf.json`, `version.py`, `config.py`, `CampusOS.nsi`, `build_desktop.ps1`), PyInstaller build, NSIS `CampusOS_1.1.0_Setup.exe` build, clean & v1.0.1->v1.1.0 upgrade verification, final docs (`README.md`, `CHANGELOG.md`, `TEST_REPORT.md`, `RELEASE_NOTES.md`).
- *Reminder:* Never push commits, create tags, or publish releases without explicit user approval.
