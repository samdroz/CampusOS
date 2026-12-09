# CampusOS v1.1.0 — The Academic Lifecycle Update

## Release Overview
CampusOS **v1.1.0 (The Academic Lifecycle Update)** significantly expands CampusOS from a single-semester academic organiser into a multi-semester academic productivity workspace designed to manage your entire degree—completely offline, on your own device, with zero telemetry, zero external APIs, and zero AI dependencies.

> **Recommendation:** Before upgrading from v1.0.1, please export a JSON backup of your existing academic records (or verify your `%APPDATA%\CampusOS\campusos.db` file). CampusOS v1.1.0 also creates an automatic pre-migration SQLite backup before running schema migrations.

---

## Multi-Semester Academic Management
- Create, activate, browse, and archive semesters across your entire degree.
- Distinguish between your **active semester** and the **semester currently being viewed**—viewing historical records never silently changes your active term.
- Archived semesters are protected in read-only mode on both the frontend and backend until explicitly reopened.
- Optionally copy selected subject definitions, timetable templates, or regulation assignments into a new semester without copying historical attendance or grades.
- Record historical semesters with official GPA and credits without requiring full timetable or attendance history.

## Academic Rules Engine
- Institution-independent **Basic** and **Advanced** configuration modes—no hardcoded university regulations.
- Configure custom letter grades, grade-point mappings, GPA/CGPA strategies, decimal precision, rounding methods, failed/repeated-subject policies, pass/fail and non-credit handling, and optional graduation credit targets.
- Supports fractional subject credits (up to 3 decimal places).
- Versioned regulation profiles prevent edits from silently altering historical semester calculations, and profiles can be shared offline as validated JSON (excluding personal student identifiers).

## GPA and CGPA Management
- Credit-weighted GPA and cumulative CGPA calculations using Decimal arithmetic (never unweighted averaging of semester GPAs).
- Keeps manually entered **official** results separate from **calculated**, **approximate**, **incomplete**, and **simulated** results.
- Full **Subject Result & Attempt History** preserving original, arrear, supplementary, repeated, and improvement attempts.
- Isolated what-if GPA/CGPA simulator with clear simulation scope.

## Internal Marks Centre
- Record internal assessments across 9 supported calculation strategies (`simple_average`, `weighted_average`, `best_n`, `sum_applicable`, `normalized`, `direct`, `threshold`, `completion`, `manual`) with category defaults and subject overrides.
- Missing marks are never silently treated as zero.
- Deterministic examination and internal marks predictor respecting official internal scores and separate internal, external, and overall passing requirements.

## Attendance Predictor
- Configurable default and subject-specific attendance thresholds, plus excused and cancelled class policies.
- Calculates exact attendance percentage, safe consecutive absences, consecutive classes needed to recover, and what-if simulations that automatically invalidate when underlying records change.

## Unified Calendar
- Monthly, time-based Weekly, and Agenda views aggregating semester-bounded timetable sessions, assignments, examinations, internal assessments, holidays, and personal events.
- Continuous horizontal multi-day event bars across calendar weeks, clickable dates for quick event creation, and deep links to originating records.

## Academic Health and Historical Analytics
- Deterministic **Academic Risk Dashboard** explaining attendance deficits, overdue work, upcoming exams, unachievable targets, and unresolved arrears with actionable navigation.
- **Historical Analytics** with locally rendered charts for semester GPA trends, cumulative CGPA progression, credit completion, assignment stats, and subject-wise attendance in both Dark and Light themes.

## Backup and Recovery
- Versioned full JSON and SQLite backups with SHA-256 verification and SQLite integrity checks.
- Pre-migration and pre-restore safety backups, configurable startup auto-backups with retention rules (manual backups are protected from auto-pruning), and single-semester export/import with conflict preview.

## Redesigned Interface and New Branding
- New minimalist CampusOS stacked-layers application icon across the Windows installer, launcher, taskbar, shortcuts, favicon, splash screen, onboarding, and About CampusOS.
- Grouped sidebar navigation (`WORKSPACE`, `ACADEMICS`, `MANAGEMENT`) with simplified branding and a bottom-left profile popover.
- Independent two-pane **Settings** workspace (`Profile`, `Appearance`, `Preferences`, `Backup & Recovery`, `About CampusOS`) with miniature Dark and Light theme previews and unsaved-change guards.
- Balanced 3-column Dashboard layout for Upcoming Deadlines, Exam Countdown, and Today's Sessions with compact empty states and contextual actions.

## Playful Dashboard Messages
- Time-aware, properly capitalised greetings (`Good Morning`, `Good Afternoon`, `Good Evening`) paired with 138 original, emoji-free, context-aware supporting messages selected deterministically offline.
- Configurable via the **Playful Messages** toggle under **Settings → Preferences** (enabled by default).

## Bug Fixes and Reliability Improvements
- Fixed examination predictor handling when official internal marks are present or assessment marks are missing.
- Fixed attendance simulator stale-state invalidation and above-threshold margin messaging.
- Fixed calendar multi-day event date alignment and dark-mode analytics chart axis contrast.
- Fixed one-time v1.1.0 migration banner dismissal persistence across navigation, restarts, and reinstalls.
- Fixed Windows installer stale asset cleanup (`RMDir /r "$INSTDIR\frontend"`) and `Cache-Control: no-store` HTML headers.

## Installation and Upgrade Instructions
1. Close any running CampusOS window.
2. Download `CampusOS_1.1.0_Setup.exe` (and optionally verify its SHA-256 checksum against `CampusOS_1.1.0_Setup.exe.sha256`).
3. Run `CampusOS_1.1.0_Setup.exe` and launch CampusOS from the Start Menu or Desktop shortcut.
4. Existing v1.0.1 users: your database (`%APPDATA%\CampusOS\campusos.db`) is automatically backed up and migrated to Schema v5 on first launch.

## Privacy and Offline Operation
CampusOS runs 100% offline on your Windows 10/11 device. All personal and academic records stay in `%APPDATA%\CampusOS\campusos.db` with loopback-only local API binding (`127.0.0.1`), CSRF protection, no cloud accounts, no AI/LLMs, and no telemetry.

## Known Limitations
- Automatic scheduled backups execute during application startup/operation when due rather than via a background Windows service while CampusOS is closed.
- Windows installer binaries are not commercially EV-code-signed; Windows SmartScreen may prompt for confirmation on first run.
- `frontend/src-tauri/` remains an auxiliary configuration and is not the production Windows release target.
