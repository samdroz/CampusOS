# CampusOS v1.1.0 — Phase 0 Repository Audit

**Date:** 2026-12-07  
**Branch:** `feature/v1.1.0` (based on commit `8f3b0aa`)  
**Baseline Release:** `v1.0.1` (`backend/app/version.py` & `backend/app/core/config.py` fallback currently read `1.0.2`)

---

## 1. Git Branch, Working Tree & Uncommitted Changes

- **Active branch:** `feature/v1.1.0` (tracking `main` at `8f3b0aa docs: align test counts, API client documentation, and metadata`).
- **Uncommitted working tree (44 files — MUST BE PRESERVED):**
  - **UI/Design-token polish (22 modified files):** `frontend/tailwind.config.js`, `frontend/src/index.css`, `frontend/src/App.css`, `frontend/src/App.tsx`, `frontend/src/components/{AcademicLoader,CommandPalette,ConfirmModal,EmptyState,Header,OnboardingModal,PageTransition,Sidebar,StartupSplash,Toast}.tsx`, and `frontend/src/pages/{Assignments,Attendance,Dashboard,Exams,Notes,Settings,Subjects,Timetable}Page.tsx`. These changes introduce clean CSS-variable semantic tokens (`--bg-app: #141415`, `--bg-surface: #19191b`, `--accent-primary: #3b82f6` in dark mode; `#fafafa`/`#ffffff`/`#2563eb` in light mode) and simplify `AcademicLoader` and `StartupSplash`.
  - **Deleted assets (22 deleted files):** `docs/screenshots/*.png` (6), `frontend/src/assets/hero.png` (1), `frontend/src-tauri/icons/*.png` (14), and `frontend/src-tauri/icons/icon.ico` (1).
- **CRITICAL BUILD HAZARD:** `build_desktop.ps1` (L120, L159), `installer/CampusOS.nsi` (L21–22, L54), and `.github/workflows/release.yml` (L151) all require `frontend\src-tauri\icons\icon.ico`, which is currently deleted in the uncommitted working tree. Before Phase 6 packaging, `icon.ico` must be restored or relocated to a canonical non-Tauri asset path (e.g., `launcher/icon.ico` or restored at `frontend/src-tauri/icons/icon.ico`) with user confirmation.

---

## 2. Baseline Verification Results

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| Backend Tests | `.\.venv\Scripts\python.exe -m pytest backend/tests/ -v` | **PASS (41/41)** | 41 passed, 1 Starlette `httpx` deprecation warning in 7.05s |
| Frontend Tests | `npm --prefix frontend test -- --run` | **PASS (35/35)** | 35 passed across 1 file (`src/tests/frontend.test.tsx`) in 5.22s |
| TypeScript Check | `npx tsc -b --noEmit` (in `frontend/`) | **PASS (0 errors)** | Exit code 0 |
| Frontend Build | `npm --prefix frontend run build` | **PASS** | `tsc -b && vite build` built 1,943 modules in 2.04s |
| Frontend Lint | `npm --prefix frontend run lint` | **PASS (0 errors, 18 warnings)** | `oxlint`: 18 warnings (`react/purity`, `set-state-in-effect`, `exhaustive-deps`, 1 unused `setExamTime`) |
| Shortcut Debt Scan | `git grep -nE '(#\|//\|/[*]) ?(shortcut\|ponytail):'` | **0 markers** | Clean ledger (`No shortcut debt`) |

**Environment Inventory:** Python `3.11.9`, SQLAlchemy `2.1.5`, FastAPI `0.146.0`, Pydantic `2.14.1`, PyInstaller `6.22.3`, Node.js / Vite `8.3.0`, React `19.2.8`, TypeScript `~6.0.2`, `.NET csc.exe` present (`v4.0.30319`), NSIS `makensis.exe` present at `%LOCALAPPDATA%\NSIS\nsis-3.10\Bin\makensis.exe`. `alembic`, `mypy`, and `ruff` are not installed in `.venv`.

---

## 3. Existing Architecture & Reusable Assets

### 3.1 Database Models (`backend/app/models/models.py`)
- `Subject`: `id`, `name`, `code` (**globally `unique=True`**), `description`, `color`, `instructor`, `credits` (`Integer`, default `3`), `created_at`, `updated_at`. Cascade-deletes children (`ClassSession`, `Assignment`, `Exam`, `AttendanceRecord`, `Note`).
- `ClassSession`: `subject_id` (NOT NULL FK -> `subjects.id`), `day_of_week` (`0..6`), `start_time`, `end_time`, `room`, `instructor`, `session_type`.
- `Assignment`: `subject_id` (NOT NULL FK -> `subjects.id`), `title`, `description`, `due_date`, `priority`, `status` (`todo|in_progress|completed`), `completed_at`, timestamps.
- `Exam`: `subject_id` (NOT NULL FK -> `subjects.id`), `title`, `exam_date`, `start_time`, `end_time`, `location`, `weight` (`Float`, 0–100%), `notes`, `created_at`.
- `AttendanceRecord`: `subject_id` (NOT NULL FK -> `subjects.id`), `date`, `status` (`present|absent|excused|cancelled`), `session_name`, `notes`, `created_at`. `UniqueConstraint("subject_id", "date", "session_name")`.
- `Note`: `subject_id` (**nullable** FK -> `subjects.id` for general notes), `title`, `content`, `tags`, `is_pinned`, timestamps.
- `Setting`: key-value store (`key` PK, `value` Text).
- `StudentProfile`: singleton (`id=1`), personal fields (`full_name`, `preferred_name`, `roll_number`, `register_number`, `email`), academic fields (`institution`, `degree`, `department`, `admission_year`, `academic_year`, `semester`, `university`), `attendance_target`, `onboarding_completed`.
- **Initialization:** `backend/app/main.py:54` calls `Base.metadata.create_all(bind=engine)` directly in `lifespan()`. SQLite foreign keys are enabled via `@event.listens_for(engine, "connect")` (`PRAGMA foreign_keys=ON`).

### 3.2 Reusable Backend Services & APIs
- `attendance_service.py`: Computes `attended`, `absent`, `excused`, `cancelled`, `total_eligible = attended + absent`, `percentage` (`None` when `total_eligible == 0`), and `is_warning`. **Extend** for semester filtering, configurable excused/cancelled rules, bunk-allowance, consecutive-classes-needed, and simulation. *(Note: `README.md` already mentions "attendance projection metrics", but no projection math exists in code yet.)*
- `timetable_service.py`: `check_session_overlap()` and `get_next_upcoming_class()`. **Extend** to scope overlap checks and next-class lookups to a single `semester_id`.
- `dashboard_service.py`: Aggregates counts, deadlines, exams, today's sessions, recent notes, and attendance summary. **Extend** with semester scoping and deterministic Academic Risk insights.
- `backup_service.py`: Transactional `export_all_data()`, `import_all_data(wipe_existing=True)`, and `seed_demo_data()` keyed by `subject_code`. **Extend** to v2.0 schema (multi-semester, rules, assessments, GPA/CGPA, calendar events), backward-compatible v1.0 restore, automatic backups with retention, and semester-scoped seeding.
- `api/search.py`: Searches `Subject`, `Assignment`, `Exam`, `Note`. **Extend** with `semester_id` filter + `all_semesters=true` flag, returning semester metadata and supporting new entities (`internal_assessment`, `calendar_event`, `semester`).
- `api/profile.py`: `get_or_create_profile()`, `sync_settings_from_profile()`, `/onboarding`, `/skip-onboarding`, `/reset`. **Extend** onboarding to optionally create/bind the initial `Semester` and optional regulation preset without wiping existing semesters on reset/upgrade.

### 3.3 Security & Desktop Startup Architecture
- **Security (`backend/app/core/security.py`):** `CampusOSCORSMiddleware` restricts desktop origins to exact `127.0.0.1:<assigned_port>` / `localhost:<assigned_port>` / Tauri origins. `verify_csrf_protection()` enforces fail-closed `Origin`/`Referer` + `X-CampusOS-Request: 1` header.
- **Desktop Startup (`launcher/Program.cs` & `backend/desktop_entry.py`):** C# launcher picks an available loopback port (`18420..18999` or ephemeral `0`), starts `campusos-backend.exe --port <p> --parent-pid <pid>`, polls `/api/health` (40 × 300ms + 1000ms request timeout ≈ 12s+ budget), and opens Edge `--app=` mode (fallback: default browser). Frontend `App.tsx` polls `/api/health` with a 10s deadline (`defaultTotalDeadlineMs = 10000`).

---

## 4. Quality & Architectural Findings (`ponytail-audit`)

### Must Fix in v1.1.0
1. **Global `Subject.code` uniqueness (`models.py:13`):** Blocks reusing course codes (e.g., `CS301` or repeat attempts) across semesters. Must become `UniqueConstraint("semester_id", "code")`.
2. **Silent data-loss masking in `App.tsx:226-232`:** `Promise.all` uses `.catch(() => [])` on `subjects`, `sessions`, `assignments`, `exams`, `attendance`, and `notes`. A backend failure silently renders valid-looking empty academic pages. Must surface fetch errors explicitly and guard against stale out-of-order responses when switching semesters.
3. **Inconsistent CSRF enforcement (`api/*.py`):** `verify_csrf_protection` is currently only invoked on `/import`, `/seed`, and `/profile/reset`, not on standard `POST`/`PUT`/`DELETE` routes or `/api/debug/log`. All new v1.1.0 mutating routes (and existing mutating routes where compatible with tests) should enforce `verify_csrf_protection`.
4. **Destructive global wipes (`backup_service.py:119-125`, `profile.py:283-288`):** `import_all_data` and `seed_demo_data` delete all rows across all tables. In multi-semester v1.1.0, seeding demo data or importing a single semester must never wipe unrelated semesters.
5. **Offline font import (`frontend/src/index.css:1`):** `@import url('https://fonts.googleapis.com/css2?...')` triggers an external network request on launch. Must be removed or replaced with local font fallbacks so offline startup makes zero external requests.
6. **Missing `icon.ico` in working tree:** Blocks `build_desktop.ps1`, `CampusOS.nsi`, and `.github/workflows/release.yml`. Must be resolved prior to Phase 6.

### Should Fix / Improve in v1.1.0
7. **Unbounded `/api/debug/log` (`main.py:121`):** Accepts unauthenticated `POST` without CSRF check or file rotation. Add CSRF check or size cap.
8. **Exam weightage & attendance projection gaps:** `Exam.weight` exists (`Float`, 0–100) and `Subject.credits` exists (`Integer`, 0–30), so v1.1.0 Internal Marks Centre and GPA engine should reuse these exact fields rather than duplicating them.
9. **Frontend `oxlint` warnings (18):** New/modified components should avoid `new Date()` directly in render bodies, synchronous `setState` inside `useEffect`, and unused variables.

### Unrelated Debt Noted (Do Not Refactor Unless Needed)
- `frontend/src-tauri/` remains an auxiliary configuration per instructions; do not migrate to or remove it without explicit request.
- `Setting` table duplicates a subset of `StudentProfile` fields (`student_name`, `student_id`, `major`, `attendance_threshold`) via `sync_settings_from_profile()`. Keep backward compatibility for existing settings consumers.
