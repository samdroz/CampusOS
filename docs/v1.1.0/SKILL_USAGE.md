# CampusOS v1.1.0 — Skill Usage Log

This document records all Antigravity skills inspected, activated, and applied during the CampusOS v1.1.0 lifecycle.

---

## Phase 0: Repository Audit & Planning

### Skills Inspected & Activated
1. **`/gravitas`** (`C:\Users\<user>\.gemini\config\skills\gravitas\SKILL.md`)
   - *Adopted:* Ground-before-mutating invariant, read-only Phase 0 reconnaissance, verification hierarchy (pytest, vitest, tsc, vite build, oxlint), factual reporting of observed tool output only.
2. **`/ponytail-audit`** (`C:\Users\<user>\.gemini\config\plugins\ponytail\skills\ponytail-audit\SKILL.md`)
   - *Adopted:* Concrete, evidence-backed audit findings grouped by severity (e.g., global `Subject.code` uniqueness, silent `.catch(() => [])` error swallowing in `App.tsx`, inconsistent CSRF enforcement, missing `icon.ico` build blocker, external Google Fonts `@import` in `index.css`).
3. **`/ponytail-debt`** (`C:\Users\<user>\.gemini\config\plugins\ponytail\skills\ponytail-debt\SKILL.md`)
   - *Adopted:* Scanned repository with `git grep` for `shortcut:` / `ponytail:` markers (`0` found — clean ledger).
4. **`/gravitas-highstakes`** (`C:\Users\<user>\.gemini\config\skills\gravitas-highstakes\SKILL.md`)
   - *Adopted:* Tier-2 checkpoint discipline for database migration planning (`DATABASE_MIGRATION_PLAN.md`), pre-migration `sqlite3.Connection.backup()`, post-migration integrity checks, automatic rollback/restore path, and explicit user approval gate before mutating source code or schemas.
5. **`/gravitas-python`** (`C:\Users\<user>\.gemini\config\skills\gravitas-python\SKILL.md`) & **`/gravitas-typescript`** (`C:\Users\<user>\.gemini\config\skills\gravitas-typescript\SKILL.md`)
   - *Inspected for planning:* Checked environment tooling (`pytest`, `tsc`, `vitest`, `oxlint`). Note: `mypy`, `ruff`, and `eslint` are not installed in this repo (repo uses `oxlint` and `tsc -b`), so verification commands were adapted to the actual project toolchain.

### Conflicts & Resolutions
- **Simplicity vs. Migration Safety:** `/ponytail` favors minimal code, while `/gravitas-highstakes` and user requirements mandate strict transactional backups and verification. **Resolved** in favor of data preservation and safety (Project Priority #2): lightweight built-in SQLite migrator (avoiding Alembic complexity) paired with mandatory `sqlite3.backup()`, row-count assertions, and `PRAGMA foreign_key_check`.
- **Linting Toolchain Mismatch:** `/gravitas-python` and `/gravitas-typescript` reference `mypy`/`ruff`/`eslint`, whereas the repo uses `pytest`, `tsc -b`, `oxlint`, and `vitest`. **Resolved** by using the repository's existing verified toolchain without adding unnecessary dev dependencies.
- **Excluded AI Plugins:** `gemini-api*`, `genie-4-live-world`, `google-antigravity-sdk`, `mcp-app-development`, and `generative_ui` were intentionally excluded per non-negotiable offline/no-AI principles.

### Planned Skill Usage (Phases 2–6)
- **Phase 1 (Completed):** `/gravitas`, `/gravitas-highstakes`, `/gravitas-python`, `/gravitas-typescript`, `/ponytail`, `/ponytail-review`
  - *Adopted in Phase 1:* Recoverable temporary-index Git checkpoint (`refs/checkpoints/pre-phase1`) before source edits; WAL-safe `sqlite3.Connection.backup()` + file lock + fail-closed `/api/health` (`503`) on migration failure; avoiding redundant `semester_id` FKs on child tables (`class_sessions`, `assignments`, `exams`, `attendance_records`); `AbortController` + generation counter in `App.tsx` to reject stale semester responses; replacing silent `.catch(() => [])` fallbacks with explicit `dataError` surfaces; keeping `PageTransition` keyed by `currentPage` to avoid double-rendering cards on fast semester switches; eliminating the new `oxlint` `set-state-in-effect` warning in `SemestersPage.tsx`.
- **Phase 2 (Completed):** `/gravitas`, `/gravitas-highstakes`, `/gravitas-python`, `/gravitas-typescript`, `/ponytail`, `/ponytail-review`, `/apple-design`, `/unslop`
  - *Adopted in Phase 2:* Phase 1 closure hardening (`PRAGMA data_version` pre-backup snapshot check before `BEGIN IMMEDIATE` preventing any recovery overwrite race without deadlocking `sqlite3.backup()`), progressive schema migration `002` preserving integer credit values verbatim while enabling fractional `FLOAT` + `Decimal` engine arithmetic, Apple HIG progressive disclosure in `AcademicRulesPage.tsx` (Basic vs. Advanced mode toggle + collapsible rule sections instead of overwhelming forms), and `/unslop` visual restraint (clean monochrome + single cobalt accent, monospace tabular numerics, zero gradients/glows/emojis).
- **Phase 3 (Completed):** `/gravitas`, `/gravitas-highstakes`, `/gravitas-python`, `/gravitas-typescript`, `/ponytail`, `/ponytail-review`, `/apple-design`, `/unslop`
  - *Adopted in Phase 3:* Physical removal of duplicate `official_gpa`/`official_credits` columns from `semesters` after consolidating into `semester_academic_records` inside Migration `003` (eliminating dual sources of truth cleanly), strict separation of `Official`, `Calculated`, `Approximate`, and `Simulation Only` metrics across backend & UI, Apple HIG clean hierarchy & progressive disclosure on `PerformancePage.tsx` and `InternalMarksPage.tsx` (collapsible what-if predictors tucked cleanly below primary official/calculated summary cards and tables), and `/unslop` monochrome + single cobalt accent styling with `font-mono` tabular metrics.
- **Phase 4 (Completed):** `/gravitas`, `/gravitas-highstakes`, `/gravitas-python`, `/gravitas-typescript`, `/apple-design`, `/unslop`, `/ponytail`, `/ponytail-review`
  - *Adopted in Phase 4:* Progressive schema Migration `004_v1_1_0_calendar_and_attendance` (`CURRENT_SCHEMA_VERSION = 4`) adding `calendar_events` and `subjects.attendance_target_override` with abrupt kill recovery; exact `fractions.Fraction` / `Decimal` rational attendance projections in `attendance_predictor.py` (preventing rounded display threshold bugs); dynamic calendar aggregation without duplicating authoritative timetable/assignment/exam tables and strictly bounded timetable recurrence inside `Semester.start_date..end_date`; Apple HIG clear Month/Week/Agenda switching and detail inspection; `/unslop` restraint keeping UI crisp and uncluttered. Note: `/react-bits` was evaluated and intentionally omitted to keep navigation, calendar cells, and simulators snappy without decorative animation bloat.
- **Phase 5 (Completed):** `/gravitas`, `/gravitas-highstakes`, `/gravitas-python`, `/gravitas-typescript`, `/ponytail`, `/apple-design`, `/unslop`
  - *Adopted in Phase 5:* Sequential Migration `005_v1_1_0_backup_history` (`CURRENT_SCHEMA_VERSION = 5`) with abrupt-kill recovery; deterministic deduplicated risk evaluator (`risk_engine.py`) with `insufficient_data_notes` instead of fabricated failures; reused `performance_predictor.py` & `attendance_service.py` in `analytics_service.py` without duplicating GPA/CGPA/assessment formulas; atomic JSON/SQLite backup snapshots with SHA-256 checksums, pre-restore safety snapshots, and protected manual backup retention; locally bundled CSS-variable SVG charts in `AnalyticsPage.tsx` adapted for both light and dark modes. Note: `/react-bits` was omitted as standard accessible SVG charts and monochrome panels matched the CampusOS visual system cleanly.
- **Phase 6:** `/gravitas`, `/gravitas-highstakes`, `/ponytail-audit`, `/ponytail-review`, `/unslop`, `/apple-design`

### Phase 6: Final Release Preparation & Local Upgrade
- **gravitas / gravitas-highstakes:** Enforced release-gate checks before touching the user's installed CampusOS or `%APPDATA%\CampusOS\campusos.db`; verified SHA-256 checksums, isolated `v1.0.1 -> v1.1.0` migration tests, and backup failure isolation.
- **ponytail-review:** Audited dead frontend state (`setPredHypExt` in `InternalMarksPage.tsx`), Starlette deprecation warnings (`HTTP_422_UNPROCESSABLE_CONTENT` in `profile_sharing_service.py`), and `React.lazy` bundle splitting without speculative abstractions.
