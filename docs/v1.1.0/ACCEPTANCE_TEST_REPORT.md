# CampusOS v1.1.0 — Automated Acceptance Testing & Bug Resolution Report

**Branch:** `feature/v1.1.0`  
**Target Version:** `1.1.0`  
**Schema Version:** `5` (`001`–`005`)

---

## 1. Test Suites Executed & Observed Results
All automated tests ran against isolated temporary SQLite databases (`%APPDATA%\CampusOS\campusos.db` was never modified or accessed during testing):

| Suite | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Backend `pytest`** | `.\.venv\Scripts\python.exe -m pytest backend/tests/ -v` | **91 passed, 0 failed** | Includes 3 new regression tests in `backend/tests/test_acceptance_regressions.py`; 1 upstream `StarletteDeprecationWarning` in `fastapi/testclient.py`. |
| **Frontend `vitest`** | `npm --prefix frontend test -- --run` | **50 passed, 0 failed** | `src/tests/frontend.test.tsx`. |
| **Playwright E2E** | `cd frontend && .\node_modules\.bin\playwright test --config=playwright.config.ts` | **6 passed, 0 failed** | Executed in Microsoft Edge (`channel: 'msedge'`) against live FastAPI + bundled `frontend/dist` with isolated temp SQLite DB (`frontend/e2e/acceptance.spec.ts`). |
| **TypeScript (`tsc`)** | `cd frontend && .\node_modules\.bin\tsc -b --noEmit` | **0 errors** | Strict mode clean. |
| **Frontend Lint (`oxlint`)** | `npm --prefix frontend run lint` | **0 errors, 21 warnings** | Benign React Compiler / `new Date()` purity / `useToast` `only-export-components` warnings. |
| **Frontend Build (`vite`)** | `npm --prefix frontend run build` | **Succeeded** | Zero chunk-size warnings (`index` ~337 kB). |

---

## 2. Confirmed Defects & Fixes

### 2.1 Internal Marks Predictor: Missing Marks Treated as Zero & Official Marks Ignored
- **Root Cause:** `predict_internal_external_outcome` (`backend/app/services/calculators/performance_predictor.py`) did not receive `SubjectResult` from `run_internal_external_predictor` (`backend/app/services/performance_service.py`), so official internal scores (e.g., `40/40 = 100%`) recorded on `SubjectResult` were ignored. Additionally, when no graded `InternalAssessment` records existed, `base_int` silently fell back to `Decimal("0")`, producing impossible external requirements (`125%` for a `75%` target under `40:60`).
- **Fix:** Passed latest `SubjectResult` into `predict_internal_external_outcome`, incorporated `official_internal_obtained / official_internal_max` when `cur_int` is absent, returned `feasibility_status="insufficient_configuration"` with `required_external_percentage=None` when internal marks are missing/ungraded, and explicitly disclosed when the `40:60` weighting is an editable Basic-mode default rather than an institutional regulation.
- **Regression Verification:** `test_acceptance_internal_predictor_official_marks_and_missing_not_zero` (`pytest`) and Test 3 (`playwright`).

### 2.2 Analytics: Nearly Invisible Dark-Mode Chart Axis Labels & Missing Coverage Disclosure
- **Root Cause:** `frontend/src/pages/AnalyticsPage.tsx` referenced non-existent CSS variables `var(--txt-muted)` and `var(--txt-secondary)` on SVG `<text>` `fill` attributes, causing axis labels to render black on dark `#19191b` surfaces. `SemesterAnalyticsRow` also lacked subject-count disclosure for internal marks averages.
- **Fix:** Updated SVG axis fills to `var(--text-muted)` and `var(--text-secondary)`, added `subjects_count`, `internal_subjects_with_marks`, and `graded_subjects_count` to `SemesterAnalyticsRow` (`backend/app/schemas/analytics.py`, `analytics_service.py`), and displayed `(X/Y subj)` coverage in the Analytics comparison table.
- **Regression Verification:** `test_acceptance_calendar_multiday_start_date_and_analytics_coverage` (`pytest`) and Test 6 (`playwright`).

### 2.3 Calendar: Multi-Day Start Date Overwritten, Repeated Agenda Entries & Non-Bar Rendering
- **Root Cause:** `calendar_service.py` emitted per-day occurrences for multi-day `CalendarEvent` rows with `date=d_iso` (`2026-12-09`) and `end_date=ev.end_date` (`2026-12-11`), discarding `ev.event_date` (`2026-12-05`). Agenda view also listed every day separately, and Month/Week views rendered separate per-day chips using an undefined `var(--color-txt-primary)`.
- **Fix:** Added `start_date: Optional[str]` to `UnifiedCalendarItemOut` (`start_date=ev.event_date`), rendered multi-day events as continuous horizontal week bars in Month/Week views, deduplicated multi-day events in Agenda view with human-readable date ranges (`Dec 5, 2026 – Dec 11, 2026`), enabled clicking empty dates to prefill `event_date`, and fixed `var(--text-primary)`.
- **Regression Verification:** `test_acceptance_calendar_multiday_start_date_and_analytics_coverage` (`pytest`) and Test 5 (`playwright`).

### 2.4 Attendance: Stale Simulation Results & Incorrect "At exact threshold" Wording at 76.5%
- **Root Cause:** `calculate_attendance_projection` (`backend/app/services/calculators/attendance_predictor.py`) set `state = "at_threshold"` whenever `raw_ratio == target_ratio or safe_misses == 0`, mislabeling `13/17 = 76.5%` (above `75%`, with `0` safe misses) as `"At exact 75.0% threshold"`. In `AttendancePage.tsx`, `simResult` was not cleared when records, semester, policies, or inputs changed.
- **Fix:** Separated `raw_ratio == target_ratio` (`at_threshold`) from `raw_ratio > target_ratio and safe_misses == 0` (`above_threshold` with explicit no-margin explanation), added `useEffect` invalidation of `simResult` in `AttendancePage.tsx`, and synced `Target %` placeholder to the configured threshold.
- **Regression Verification:** `test_acceptance_attendance_above_threshold_no_margin_vs_exact` (`pytest`) and Test 4 (`playwright`).

### 2.5 Academic Performance & General UI Labels / Modal Surface
- **Fixes:**
  - Clarified GPA Simulator scope in `PerformancePage.tsx` (explicitly stating it simulates using the hypothetical courses entered below, replacing current semester's recorded courses in the simulation, combined with prior cumulative credits/points).
  - Mapped `currentPage` in `App.tsx` so `Header` displays `Internal Marks` and `Academic Rules` instead of `Internal-Marks`.
  - Replaced raw `b.strategy_used` identifiers (`weighted_average`, etc.) in `InternalMarksPage.tsx` with human-readable labels (`Weighted Average`, etc.).
  - Fixed `bg-surface-card` -> `bg-surface` on the Export Preview modal in `AcademicRulesPage.tsx`.

---

## 3. Unreproduced Observations & Remaining Limitations
- **Migration Welcome Banner Dismissal:** `App.tsx` checks `settMap.v110_migration_notice_pending === 'true'` and persists `'false'` via `POST /api/settings` on dismiss. Could not reproduce re-appearance after dismissal in Playwright or API tests (only appears if a migration sets `v110_migration_notice_pending = 'true'` and `POST /api/settings` fails).
- **Playwright Trace / Artifact Locations:** Configured at `frontend/e2e-results/` (`trace: 'retain-on-failure'`, `screenshot: 'only-on-failure'`). No failures remain on the final pass.
- **Manual Windows Desktop Acceptance Tests Still Required (Before Public Release):**
  1. Re-run `.\build_desktop.ps1 -AppVersion "1.1.0"` and install `CampusOS_1.1.0_Setup.exe` to propagate these acceptance-test bug fixes to the local Windows desktop package.
  2. Manually verify clean install + `v1.0.1 -> v1.1.0` upgrade on a Windows desktop session with Edge application mode (`CampusOS.exe`).

---

## 4. Release Readiness Assessment
**Status:** **ACCEPTANCE TESTS PASSING — READY FOR REBUILD & LOCAL RE-VERIFICATION**  
All 91 backend `pytest` tests, 50 frontend `vitest` tests, and 6 Playwright E2E acceptance tests pass with zero failures against isolated databases. Awaiting user approval before rebuilding `CampusOS_1.1.0_Setup.exe` or proceeding with release steps.
