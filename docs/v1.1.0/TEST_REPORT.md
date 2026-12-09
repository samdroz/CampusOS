# CampusOS v1.1.0 — Final Release Test Report

- **Release:** `v1.1.0` — The Academic Lifecycle Update
- **Date:** 2026-12-09
- **Platform:** Windows 10/11 (x64)

## Automated Regression Suites (156 / 156 Passed)
| Suite | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Backend Pytest | `.venv\Scripts\python.exe -m pytest backend\tests -q` | **91 passed, 0 failed** | 1 upstream `StarletteDeprecationWarning` in `fastapi/testclient.py` |
| Frontend Vitest | `npx vitest run` | **59 passed, 0 failed** | 50 core/phase tests + 9 UI refinement tests |
| Playwright E2E | `npx playwright test` | **6 passed, 0 failed** | Isolated temp DB, synthetic records, Light & Dark themes |
| TypeScript | `npx tsc -b --noEmit` | **0 errors** | Strict mode clean |
| Oxlint | `npx oxlint src` | **0 errors, 21 warnings** | Pre-existing React Compiler hints (`purity`, `set-state-in-effect`, `only-export-components`) |
| Production Vite Build | `npm run build` | **Passed (1.41s)** | Main bundle `366.80 kB` (`104.55 kB` gzipped), route-split lazy chunks |

## Packaged Windows & Migration Validation
- **Isolated Clean Startup (`campusos-backend.exe`):** Verified `/api/health` (`1.1.0`, `healthy`) and `onboarding_completed=False` against an empty `CAMPUSOS_DATA_DIR`.
- **Isolated Legacy v1.0.1 Database Migration:** Seeded a synthetic v1.0.1 SQLite schema (`subjects` id `42`, `assignments` id `101`, `settings` `theme=light`), launched `campusos-backend.exe`, and verified automatic pre-migration backup creation (`backups/`), schema migration to v5, record ID preservation, and theme preservation.
- **Local Acceptance Installation:** User personally verified `CampusOS_1.1.0_Setup.exe` over existing installation with all live data preserved (`subjects=6`, `exams=6`, `attendance=15`, `semesters=1`).
- **Offline Runtime:** Zero external runtime requests, zero remote fonts, zero CDN assets, zero telemetry, loopback-only `127.0.0.1` binding.

## Known Limitations
- Full NSIS uninstaller registry test was not executed on the active user profile to avoid disturbing the user's approved live installation shortcuts/registry entry.
- Automatic scheduled backups execute during application startup/operation rather than via a background Windows service.
- Installer is not commercially EV-code-signed (Windows SmartScreen prompt expected on first run).
