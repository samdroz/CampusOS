from fastapi import FastAPI, Depends
from contextlib import asynccontextmanager
from pydantic import BaseModel
from typing import Dict, Any, Optional
from datetime import datetime
import json
import os
import sys
from pathlib import Path

from backend.app.core.config import settings, get_app_data_dir
from backend.app.core.database import engine, SessionLocal
from backend.app.models.models import Subject
from backend.app.services.backup_service import seed_demo_data
from backend.app.services.migration_service import ensure_database_migrated

from backend.app.api.health import router as health_router
from backend.app.api.semesters import router as semesters_router
from backend.app.api.regulations import router as regulations_router
from backend.app.api.performance import router as performance_router
from backend.app.api.calendar import router as calendar_router
from backend.app.api.analytics import router as analytics_router
from backend.app.api.subjects import router as subjects_router
from backend.app.api.sessions import router as sessions_router
from backend.app.api.assignments import router as assignments_router
from backend.app.api.exams import router as exams_router
from backend.app.api.attendance import router as attendance_router
from backend.app.api.notes import router as notes_router
from backend.app.api.settings import router as settings_router
from backend.app.api.dashboard import router as dashboard_router
from backend.app.api.search import router as search_router
from backend.app.api.backup import router as backup_router
from backend.app.api.profile import router as profile_router

BUILD_ID = "v1.1.0"


def write_onboarding_debug_log(stage: str, message: str = "", details: Any = None):
    """Appends structured diagnostic logs to %APPDATA%\\CampusOS\\logs\\onboarding-debug.log."""
    try:
        app_data = get_app_data_dir()
        log_dir = app_data / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        log_file = log_dir / "onboarding-debug.log"

        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
        details_str = f" | {json.dumps(details, default=str)}" if details is not None else ""
        msg_str = f" - {message}" if message else ""
        entry = f"[{timestamp}] [{BUILD_ID}] [{stage}]{msg_str}{details_str}\n"

        with open(log_file, "a", encoding="utf-8") as f:
            f.write(entry)
            f.flush()
    except Exception as e:
        print(f"[CampusOS Diagnostic Log Error] {e}", file=sys.stderr)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize and migrate SQLite database safely before serving requests
    migration_result = ensure_database_migrated(engine)

    is_frozen = getattr(sys, "frozen", False)
    is_desktop = is_frozen or os.environ.get("CAMPUSOS_DESKTOP") == "1"

    # Stage 1: Diagnostic backend startup log
    frontend_dir = resolve_frontend_dist()
    write_onboarding_debug_log(
        "BACKEND_LIFESPAN_STARTUP",
        "FastAPI lifespan initialization complete",
        {
            "build_id": BUILD_ID,
            "pid": os.getpid(),
            "sys_executable": sys.executable,
            "cwd": str(Path.cwd()),
            "is_frozen": is_frozen,
            "is_desktop": is_desktop,
            "sys_meipass": getattr(sys, "_MEIPASS", None),
            "database_url": settings.DATABASE_URL,
            "migration": migration_result,
            "frontend_dist": str(frontend_dir) if frontend_dir else None,
            "db_exists": (get_app_data_dir() / "campusos.db").exists() if is_desktop else None,
        }
    )

    # Auto-seed only in explicit dev mode when requested, never on production desktop launch
    if not is_desktop and os.environ.get("CAMPUSOS_AUTO_SEED", "0") == "1":
        db = SessionLocal()
        try:
            subject_count = db.query(Subject).count()
            if subject_count == 0:
                print("[CampusOS] Clean database detected. Seeding realistic starter data...")
                seed_demo_data(db)
                print("[CampusOS] Starter data seeded successfully.")
        except Exception as e:
            print(f"[CampusOS] Warning during startup initialization: {e}")
        finally:
            db.close()

    # Phase 5: Run scheduled local auto-backup if enabled and interval elapsed
    auto_db = SessionLocal()
    try:
        from backend.app.services.backup_service import run_due_auto_backup
        run_due_auto_backup(auto_db)
    except Exception as auto_exc:
        print(f"[CampusOS] Warning during auto-backup check: {auto_exc}")
    finally:
        auto_db.close()

    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="CampusOS — Local-First Academic Lifecycle Platform",
    version=settings.APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs" if settings.DOCS_ENABLED else None,
    redoc_url="/redoc" if settings.DOCS_ENABLED else None,
    openapi_url="/openapi.json" if settings.DOCS_ENABLED else None,
)

from backend.app.core.security import CampusOSCORSMiddleware, verify_csrf_protection

# CORS configuration - dynamically enforced via CampusOS origin policy
app.add_middleware(
    CampusOSCORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def prevent_stale_html_cache(request, call_next):
    response = await call_next(request)
    path = request.url.path or "/"
    if path == "/" or path.endswith(".html"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


# Diagnostic Logging Endpoint
class DebugLogPayload(BaseModel):
    stage: str
    message: str = ""
    details: Optional[Dict[str, Any]] = None


@app.post("/api/debug/log", dependencies=[Depends(verify_csrf_protection)])
def log_debug_event(payload: DebugLogPayload):
    write_onboarding_debug_log(payload.stage, payload.message, payload.details)
    return {"status": "logged", "build_id": BUILD_ID}


# Include API Routers under /api (must precede StaticFiles mount)
api_prefix = settings.API_V1_STR
app.include_router(health_router, prefix=api_prefix)
app.include_router(semesters_router, prefix=api_prefix)
app.include_router(regulations_router, prefix=api_prefix)
app.include_router(performance_router, prefix=api_prefix)
app.include_router(calendar_router, prefix=api_prefix)
app.include_router(analytics_router, prefix=api_prefix)
app.include_router(subjects_router, prefix=api_prefix)
app.include_router(sessions_router, prefix=api_prefix)
app.include_router(assignments_router, prefix=api_prefix)
app.include_router(exams_router, prefix=api_prefix)
app.include_router(attendance_router, prefix=api_prefix)
app.include_router(notes_router, prefix=api_prefix)
app.include_router(settings_router, prefix=api_prefix)
app.include_router(dashboard_router, prefix=api_prefix)
app.include_router(search_router, prefix=api_prefix)
app.include_router(backup_router, prefix=api_prefix)
app.include_router(profile_router, prefix=api_prefix)

# Mount static frontend production build if available
from fastapi.staticfiles import StaticFiles


def resolve_frontend_dist() -> Path | None:
    cwd_dist = Path.cwd() / "frontend" / "dist"
    if cwd_dist.exists() and (cwd_dist / "index.html").exists():
        return cwd_dist

    source_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    if source_dist.exists() and (source_dist / "index.html").exists():
        return source_dist

    exe_dist = Path(sys.executable).parent / "frontend" / "dist"
    if exe_dist.exists() and (exe_dist / "index.html").exists():
        return exe_dist

    if hasattr(sys, "_MEIPASS"):
        mei_dist = Path(sys._MEIPASS) / "frontend" / "dist"
        if mei_dist.exists() and (mei_dist / "index.html").exists():
            return mei_dist

    return None


frontend_dist = resolve_frontend_dist()
if frontend_dist:
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="static_frontend")
else:
    @app.get("/")
    def root():
        return {
            "app": "CampusOS API",
            "status": "online",
            "health": "/api/health",
            "build_id": BUILD_ID,
        }
