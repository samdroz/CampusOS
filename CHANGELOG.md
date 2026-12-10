# Changelog

All notable changes to **CampusOS** are documented in this file.

## [1.2.0] — Design & Experience Update (2026-12-10)

### Added
- **5-Category Navigation Architecture:** Consolidated 15 sidebar items into 5 clear sections (`Today`, `Classes`, `Work`, `Progress`, `Setup`), with responsive desktop sidebar (`232px`), tablet icon rail (`72px`), mobile bottom tab bar (`<900px`), and bottom-left user profile menu.
- **Warm Paper & Deep Slate Design System:** Full light (`#F6F1E7`, `#FFFFFF`, `#2F3A8F`, `#E8A33D`) and dark (`#14151C`, `#1D1F2A`, `#8E9BFF`, `#F2B552`) CSS token system with Light as the fresh-install default and Light / Dark / System theme support.
- **Locally Bundled Typography:** Bundled `@fontsource/space-grotesk` (headings & numerals) and `@fontsource/inter` (body & UI) locally for 100% offline rendering.
- **Today Workspace:** Conditional academic risk banner, `Next up` hero card with live day-strip period slots and inline Present/Absent attendance marking, Attendance Buffer meter, Due Soon checklist, Semester Journey milestones (`SemesterMilestone`), and Notice Board.
- **Workspaces & Drawers:** Unified `Classes` (`Timetable` with configurable `PeriodTiming`, `Calendar`, `Subjects` + `SubjectDetail`), `Work` (`Assignments` grouped by urgency, `Exams` + `ExamDetail` topic checklist, `Notes` masonry notice board with autosave), `Progress` (`Attendance` + what-if, `Marks` inline table, `Trends` GPA/CGPA + Insights), `Setup` (`Semesters`, `Rules`, `Appearance`), and global `+ Add` `QuickAddDrawer`.
- **Schema Migration 006:** Added `Subject.short_name`, `Subject.subject_type`, `Exam.topics_json`, `Note.color`, `PeriodTiming`, and `SemesterMilestone` (`schema_version = 6`).

### Changed
- Replaced overlapping page cross-fade transitions with clean single-page enter transitions (`PageTransition`) to eliminate ghosting.
- Updated `Toast` notifications to bottom-center positioning with Undo action support and mobile bottom-bar clearance.
- Updated `CommandPalette` (`Ctrl+K`) and `SettingsPage` (`v1.2.0`, `Schema v6`, `ThemeMiniPreview`) to match the v1.2.0 design system.

## [1.1.0] — The Academic Lifecycle Update (2026-12-09)

### Added
- **Multi-Semester Lifecycle Management:** Create, activate, browse, archive, and reopen semesters; copy subject definitions, timetables, and regulation assignments between terms; read-only archived semester protection enforced across backend and UI.
- **Configurable Academic Rules Engine:** Institution-independent Basic and Advanced modes supporting custom letter grades, grade-point mappings, fractional credits (up to 3 decimal places), failed/repeated/pass-fail/non-credit policies, course category defaults, subject-specific overrides, regulation versioning, and offline JSON profile sharing.
- **GPA, CGPA & Attempt History (`PerformancePage`):** Credit-weighted GPA and cumulative CGPA calculations, explicit separation between official confirmed results and calculated/approximate results, and full attempt history (arrear, supplementary, improvement) without overwriting past attempts.
- **Internal Marks Centre & Predictor (`InternalMarksPage`):** 9 deterministic assessment calculation strategies (`simple_average`, `weighted_average`, `best_n`, `sum_applicable`, `normalized`, `direct`, `threshold`, `completion`, `manual`), linked exam/assignment references, and what-if outcome predictor.
- **Attendance Predictor & What-If Simulator:** Configurable default and subject-specific attendance thresholds, excused/cancelled policies, safe-absence budgets, and consecutive recovery class calculations.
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
