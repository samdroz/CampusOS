# CampusOS Architecture

CampusOS is a local-first Windows desktop academic management application built with a React + TypeScript frontend, a FastAPI + SQLite backend, and a native C# launcher.

## Production Desktop Runtime

1. **Native C# Launcher (`launcher/Program.cs` → `CampusOS.exe`):**
   - Enforces single-instance execution via a local named mutex.
   - Selects an available loopback port starting at `18420` (range `18420–18999`).
   - Starts `campusos-backend.exe --port <port> --parent-pid <pid>` and polls `GET /api/health` until ready.
   - Opens Microsoft Edge in dedicated application mode (`--app=http://127.0.0.1:<port>/` with `--user-data-dir="%APPDATA%\CampusOS\webview_cache"`), falling back to the system default browser if Edge is unavailable.
2. **Backend Sidecar (`backend/desktop_entry.py` → `campusos-backend.exe`):**
   - Packaged with PyInstaller (`--onefile`), embedding `frontend/dist/`.
   - Binds strictly to `127.0.0.1` and serves both `/api/*` endpoints and static frontend assets with `Cache-Control: no-store, no-cache, must-revalidate, max-age=0` on HTML documents.
3. **Local SQLite Database (`%APPDATA%\CampusOS\campusos.db`):**
   - Managed via SQLAlchemy ORM and sequential versioned migrations (`001`–`005`, `schema_version = 5`) in `backend/app/services/migration_service.py`.
   - Respects `CAMPUSOS_DATA_DIR` and `DATABASE_URL` overrides for testing and custom environments.
4. **Auxiliary Tauri Configuration (`frontend/src-tauri/`):**
   - Preserved as an auxiliary cross-platform experiment and is **not** the production Windows release architecture.

## Security Boundaries

- **Loopback-Only Binding:** The API server binds only to `127.0.0.1`.
- **Origin & CSRF Protection (`backend/app/core/security.py`):** State-changing endpoints validate loopback `Origin`/`Referer` headers and require `X-CampusOS-Request: 1`.
- **Archived Semester Enforcement:** Backend services reject mutations on archived semesters regardless of frontend state.
- **Offline Operation:** Zero remote fonts, zero CDN assets, zero external APIs, zero telemetry, and zero AI/LLM services.
