from datetime import date, datetime, timedelta
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.models import BackupHistory
from backend.app.services.backup_service import (
    MAX_SEMESTER_IMPORT_BYTES,
    create_verified_backup,
    prune_backup_history,
    run_due_auto_backup,
)
from backend.app.services.migration_service import (
    CURRENT_SCHEMA_VERSION,
    MIGRATION_CHECKSUM_001,
    MIGRATION_CHECKSUM_002,
    MIGRATION_CHECKSUM_003,
    MIGRATION_CHECKSUM_004,
    ensure_database_migrated,
)


def _make_engine(db_path: Path):
    eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})

    @event.listens_for(eng, "connect")
    def _fk(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    return eng


def _create_phase4_v4_db(db_path: Path) -> None:
    """Creates a genuine schema_version=4 database before Phase 5 migration."""
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys=ON")
    ts = "2026-05-01 09:00:00"
    conn.executescript(
        f"""
        CREATE TABLE schema_migrations (
            version INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL, checksum VARCHAR(64) NOT NULL, applied_at DATETIME NOT NULL
        );
        INSERT INTO schema_migrations VALUES (1, '001_v1_1_0_academic_lifecycle', '{MIGRATION_CHECKSUM_001}', '{ts}');
        INSERT INTO schema_migrations VALUES (2, '002_v1_1_0_academic_rules', '{MIGRATION_CHECKSUM_002}', '{ts}');
        INSERT INTO schema_migrations VALUES (3, '003_v1_1_0_academic_performance', '{MIGRATION_CHECKSUM_003}', '{ts}');
        INSERT INTO schema_migrations VALUES (4, '004_v1_1_0_calendar_and_attendance', '{MIGRATION_CHECKSUM_004}', '{ts}');

        CREATE TABLE academic_regulation_profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(120) NOT NULL, code VARCHAR(40),
            institution VARCHAR(200), university VARCHAR(200), degree VARCHAR(100),
            programme VARCHAR(150), department VARCHAR(150), regulation_year VARCHAR(20),
            mode VARCHAR(20) NOT NULL DEFAULT 'basic', description TEXT, is_archived BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE TABLE academic_regulation_versions (
            id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER NOT NULL REFERENCES academic_regulation_profiles(id) ON DELETE CASCADE,
            version_number INTEGER NOT NULL, version_label VARCHAR(60), is_locked BOOLEAN NOT NULL DEFAULT 0,
            rules_json TEXT NOT NULL, notes TEXT, created_at DATETIME NOT NULL,
            CONSTRAINT uq_reg_profile_version UNIQUE (profile_id, version_number)
        );
        CREATE TABLE semesters (
            id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(120) NOT NULL, semester_number INTEGER,
            academic_year VARCHAR(30), start_date VARCHAR(20), end_date VARCHAR(20),
            status VARCHAR(20) NOT NULL DEFAULT 'active', is_current BOOLEAN NOT NULL DEFAULT 0,
            is_legacy_migrated BOOLEAN NOT NULL DEFAULT 0, is_historical_only BOOLEAN NOT NULL DEFAULT 0,
            regulation_version_id INTEGER REFERENCES academic_regulation_versions(id) ON DELETE RESTRICT,
            notes TEXT, archived_at DATETIME, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE UNIQUE INDEX uq_semesters_single_current ON semesters(is_current) WHERE is_current = 1;
        INSERT INTO semesters (id, name, semester_number, status, is_current, created_at, updated_at)
        VALUES (1, 'Semester 1', 1, 'active', 1, '{ts}', '{ts}');

        CREATE TABLE semester_academic_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL UNIQUE REFERENCES semesters(id) ON DELETE CASCADE,
            official_gpa FLOAT, official_cgpa FLOAT, official_earned_credits FLOAT, official_attempted_credits FLOAT,
            official_internal_marks_note TEXT, is_official_confirmed BOOLEAN NOT NULL DEFAULT 0,
            is_historical_rounded BOOLEAN NOT NULL DEFAULT 0, notes TEXT, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE TABLE subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
            name VARCHAR(120) NOT NULL, code VARCHAR(30) NOT NULL, description TEXT,
            color VARCHAR(20) NOT NULL DEFAULT '#6366F1', instructor VARCHAR(120),
            credits FLOAT NOT NULL DEFAULT 3.0, category VARCHAR(60) NOT NULL DEFAULT 'theory',
            rule_override_json TEXT, attendance_target_override FLOAT,
            created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
            CONSTRAINT uq_subject_semester_code UNIQUE (semester_id, code)
        );
        INSERT INTO subjects (id, semester_id, name, code, credits, created_at, updated_at)
        VALUES (1, 1, 'Databases', 'CS405', 4.0, '{ts}', '{ts}');

        CREATE TABLE subject_results (id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, canonical_course_key VARCHAR(60), linked_previous_result_id INTEGER REFERENCES subject_results(id) ON DELETE SET NULL, attempt_number INTEGER NOT NULL DEFAULT 1, attempt_type VARCHAR(30) NOT NULL DEFAULT 'regular', exam_date VARCHAR(20), credits FLOAT NOT NULL, internal_marks_obtained FLOAT, internal_marks_max FLOAT, external_marks_obtained FLOAT, external_marks_max FLOAT, total_marks_obtained FLOAT, total_marks_max FLOAT, total_percentage FLOAT, grade_letter VARCHAR(16), grade_point FLOAT, is_passed BOOLEAN, is_absent BOOLEAN NOT NULL DEFAULT 0, is_official BOOLEAN NOT NULL DEFAULT 1, result_status VARCHAR(30) NOT NULL DEFAULT 'pending', notes TEXT, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE class_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, day_of_week INTEGER NOT NULL, start_time VARCHAR(10) NOT NULL, end_time VARCHAR(10) NOT NULL, room VARCHAR(50), instructor VARCHAR(120), session_type VARCHAR(50) NOT NULL DEFAULT 'Lecture');
        CREATE TABLE assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, description TEXT, due_date VARCHAR(30) NOT NULL, priority VARCHAR(20) NOT NULL DEFAULT 'medium', status VARCHAR(20) NOT NULL DEFAULT 'todo', completed_at DATETIME, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, exam_date VARCHAR(20) NOT NULL, start_time VARCHAR(10) NOT NULL, end_time VARCHAR(10), location VARCHAR(100), weight FLOAT, notes TEXT, created_at DATETIME NOT NULL);
        CREATE TABLE internal_assessments (id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, exam_id INTEGER REFERENCES exams(id) ON DELETE SET NULL, assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL, category VARCHAR(50) NOT NULL DEFAULT 'continuous_assessment', assessment_date VARCHAR(20), max_marks FLOAT NOT NULL, obtained_marks FLOAT, weight FLOAT, status VARCHAR(30) NOT NULL DEFAULT 'upcoming', counts_toward_internal BOOLEAN NOT NULL DEFAULT 1, is_official BOOLEAN NOT NULL DEFAULT 0, notes TEXT, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE attendance_records (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, date VARCHAR(20) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'present', session_name VARCHAR(80) NOT NULL DEFAULT 'Regular Class', notes TEXT, created_at DATETIME NOT NULL, CONSTRAINT uq_subject_date_session UNIQUE (subject_id, date, session_name));
        CREATE TABLE calendar_events (id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE, subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL, event_type VARCHAR(30) NOT NULL DEFAULT 'personal', event_date VARCHAR(20) NOT NULL, end_date VARCHAR(20), start_time VARCHAR(10), end_time VARCHAR(10), is_all_day BOOLEAN NOT NULL DEFAULT 1, location VARCHAR(120), description TEXT, color VARCHAR(20), created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE, subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(255) NOT NULL, content TEXT NOT NULL, tags VARCHAR(255), is_pinned BOOLEAN NOT NULL DEFAULT 0, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE settings (key VARCHAR(50) PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE student_profile (id INTEGER PRIMARY KEY, full_name VARCHAR(120) NOT NULL, attendance_target FLOAT NOT NULL DEFAULT 75.0, onboarding_completed BOOLEAN NOT NULL DEFAULT 1, total_semesters INTEGER, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        INSERT INTO student_profile (id, full_name, attendance_target, onboarding_completed, created_at, updated_at) VALUES (1, 'Riya Sharma', 75.0, 1, '{ts}', '{ts}');
        """
    )
    conn.commit()
    conn.close()


def test_migration_005_backup_history_and_abrupt_kill_recovery(tmp_path):
    db_path = tmp_path / "phase4_to_5.db"
    _create_phase4_v4_db(db_path)

    marker = tmp_path / "m005.marker"
    worker_code = """
import sys, time
from pathlib import Path
from sqlalchemy import create_engine
from backend.app.services.migration_service import ensure_database_migrated

db_path = Path(sys.argv[1])
marker = Path(sys.argv[2])
eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
def hook(stage):
    if stage == "before_record_version_5":
        marker.write_text("LOCKED", encoding="utf-8")
        time.sleep(10)
ensure_database_migrated(eng, pre_step_hook=hook)
"""
    proc = subprocess.Popen([sys.executable, "-c", worker_code, str(db_path), str(marker)])
    try:
        deadline = time.monotonic() + 8.0
        while not marker.exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert marker.exists(), "Worker subprocess did not reach migration 005 lock point"
        proc.kill()
        proc.wait(timeout=5)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    eng = _make_engine(db_path)
    try:
        res = ensure_database_migrated(eng)
        assert res["action"] == "migrated"
        assert res["version"] == CURRENT_SCHEMA_VERSION == 10
        conn = sqlite3.connect(str(db_path))
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        assert "backup_history" in tables
        assert conn.execute("SELECT code FROM subjects WHERE id=1").fetchone()[0] == "CS405"
        conn.close()
    finally:
        eng.dispose()


def test_risk_dashboard_and_historical_analytics_accuracy(tmp_path):
    db_file = tmp_path / "phase5_risk_analytics.db"
    eng = _make_engine(db_file)
    ensure_database_migrated(eng)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=eng)

    def _override():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override
    try:
        headers = {"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}
        with TestClient(app, headers=headers) as c:
            rules = {
                "mode": "advanced",
                "gpa_strategy": "credit_weighted",
                "cgpa_strategy": "cumulative_credit_weighted",
                "graduation_credits_required": 20.0,
                "precision": {"decimal_places": 2, "rounding_mode": "half_up"},
                "repeated_subject_policy": "best_attempt",
                "failed_subject_policy": "include_zero",
                "passing_requirements": {
                    "min_overall_percentage": 50.0,
                    "min_internal_percentage": 40.0,
                    "min_external_percentage": 40.0,
                    "require_separate_pass": True,
                },
                "assessment_ratio": {"internal_weight": 40.0, "external_weight": 60.0},
                "grading_scale": {
                    "scale_type": "points",
                    "max_scale": 10.0,
                    "missing_grade_policy": "exclude",
                    "grade_mappings": [
                        {"letter": "O", "grade_point": 10.0, "min_percentage": 90, "max_percentage": 100, "is_passing": True, "counts_in_gpa": True, "is_pass_fail": False},
                        {"letter": "A", "grade_point": 8.0, "min_percentage": 70, "max_percentage": 89.99, "is_passing": True, "counts_in_gpa": True, "is_pass_fail": False},
                        {"letter": "U", "grade_point": 0.0, "min_percentage": 0, "max_percentage": 49.99, "is_passing": False, "counts_in_gpa": True, "is_pass_fail": False},
                    ],
                },
            }
            prof = c.post("/api/regulations", json={"name": "R2026", "mode": "advanced", "rules": rules}).json()
            ver_id = prof["versions"][0]["id"]

            # Sem 1: Historical Official GPA 8.0 over 10.0 credits
            sem1 = c.post(
                "/api/semesters",
                json={
                    "name": "Semester 1",
                    "semester_number": 1,
                    "is_historical_only": True,
                    "official_gpa": 8.0,
                    "official_credits": 10.0,
                    "regulation_version_id": ver_id,
                    "set_as_current": False,
                },
            ).json()

            # Sem 2: Active semester with risky subject & healthy unrecorded subject
            sem2 = c.post(
                "/api/semesters",
                json={"name": "Semester 2", "semester_number": 2, "regulation_version_id": ver_id, "set_as_current": True},
            ).json()
            s_risky = c.post("/api/subjects", json={"semester_id": sem2["id"], "name": "Compilers", "code": "CS301", "credits": 3.5}).json()
            s_clean = c.post("/api/subjects", json={"semester_id": sem2["id"], "name": "Ethics", "code": "HS301", "credits": 1.5}).json()

            # Low attendance on CS301: 3/5 = 60% (<75%)
            for i in range(3):
                c.post("/api/attendance", json={"subject_id": s_risky["id"], "date": f"2026-09-0{i+1}", "status": "present"})
            for i in range(2):
                c.post("/api/attendance", json={"subject_id": s_risky["id"], "date": f"2026-09-0{i+4}", "status": "absent"})

            # Low internal on CS301: 5/50 = 10% (<40% min internal AND max overall 0.4*10 + 0.6*100 = 64% or if min_overall=50% still triggers int fail!)
            c.post("/api/performance/assessments", json={"subject_id": s_risky["id"], "title": "IAT 1", "max_marks": 50, "obtained_marks": 5, "status": "graded"})
            # Unresolved arrear on CS301
            c.post("/api/performance/results", json={"semester_id": sem2["id"], "subject_id": s_risky["id"], "grade_letter": "U", "is_passed": False, "result_status": "failed"})

            # Passed HS301: O (10 pt, 1.5 credits)
            c.post("/api/performance/results", json={"semester_id": sem2["id"], "subject_id": s_clean["id"], "grade_letter": "O", "is_passed": True, "result_status": "passed"})

            # Overdue assignment + upcoming exam in 2 days
            yesterday = (date.today() - timedelta(days=1)).isoformat()
            in_2_days = (date.today() + timedelta(days=2)).isoformat()
            c.post("/api/assignments", json={"subject_id": s_risky["id"], "title": "Parser Lab", "due_date": yesterday, "priority": "high"})
            c.post("/api/exams", json={"subject_id": s_risky["id"], "title": "Midsem", "exam_date": in_2_days, "start_time": "09:00"})

            risk_res = c.get(f"/api/dashboard/risks?semester_id={sem2['id']}").json()
            assert risk_res["overall_health"] == "at_risk"
            cats = {a["category"] for a in risk_res["alerts"]}
            assert {"attendance", "internal_marks", "arrears", "assignment", "exam"}.issubset(cats)
            # Deduplicated UIDs
            uids = [a["uid"] for a in risk_res["alerts"]]
            assert len(uids) == len(set(uids))
            # Unrecorded HS301 attendance must NOT generate an attendance risk alert!
            assert not any(a["subject_id"] == s_clean["id"] and a["category"] == "attendance" for a in risk_res["alerts"])
            assert any("no attendance logs yet" in n for n in risk_res["insufficient_data_notes"])

            # Analytics overview: verify GPA/CGPA trends, credit completion, & missing-data honesty
            an = c.get("/api/analytics/overview").json()
            assert an["degree_summary"]["semesters_count"] == 2
            assert an["degree_summary"]["graduation_credits_required"] == 20.0
            # Earned credits: Sem 1 (10.0) + Sem 2 (1.5, CS301 failed so 0 earned!) = 11.5 -> 11.5/20 = 57.5%
            assert an["degree_summary"]["total_earned_credits"] == 11.5
            assert an["degree_summary"]["degree_completion_percentage"] == 57.5
            assert an["degree_summary"]["unresolved_arrears_count"] == 1
            assert an["degree_summary"]["cgpa_is_approximate"] is True

            # Subject filter returns only HS301 with internal_percentage=None (NOT fabricated 0%)
            an_hs = c.get(f"/api/analytics/overview?semester_id={sem2['id']}&subject_id={s_clean['id']}").json()
            assert len(an_hs["subject_analytics"]) == 1
            assert an_hs["subject_analytics"][0]["internal_percentage"] is None
            assert an_hs["subject_analytics"][0]["attendance_percentage"] is None

            # Verify no degree_completion_percentage is fabricated when graduation_credits_required is None
            reg_no_cap = c.post("/api/regulations", json={"name": "Basic No Cap", "mode": "basic", "rules": {"mode": "basic"}}).json()
            sem3 = c.post("/api/semesters", json={"name": "Semester 3", "semester_number": 3, "regulation_version_id": reg_no_cap["versions"][0]["id"], "set_as_current": False}).json()
            an_latest = c.get(f"/api/analytics/overview?semester_id={sem3['id']}").json()
            assert an_latest["semester_trends"][0]["display_gpa"] is None
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_backup_reliability_retention_and_semester_export_import(tmp_path):
    db_file = tmp_path / "phase5_backup.db"
    custom_bdir = tmp_path / "custom_backups"
    eng = _make_engine(db_file)
    ensure_database_migrated(eng)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=eng)

    def _override():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override
    try:
        headers = {"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}
        with TestClient(app, headers=headers) as c:
            # Configure custom backup folder & retention=2
            bad_file = tmp_path / "not_a_dir.txt"
            bad_file.write_text("x", encoding="utf-8")
            assert c.put("/api/backup/config", json={"custom_backup_dir": str(bad_file)}).status_code == 400

            cfg = c.put(
                "/api/backup/config",
                json={"auto_backup_enabled": True, "auto_backup_interval_hours": 1, "backup_retention_count": 2, "custom_backup_dir": str(custom_bdir)},
            ).json()
            assert cfg["effective_backup_dir"] == str(custom_bdir.resolve())

            sem = c.post("/api/semesters", json={"name": "Term A", "semester_number": 1, "academic_year": "2026", "set_as_current": True}).json()
            subj = c.post("/api/subjects", json={"semester_id": sem["id"], "name": "Algorithms", "code": "CS201", "credits": 3.25, "attendance_target_override": 80.0}).json()
            c.post("/api/calendar/events", json={"semester_id": sem["id"], "title": "Hackathon", "event_type": "milestone", "event_date": "2026-10-12"})

            # Create 1 protected manual backup + 3 unprotected auto backups -> retention=2 prunes ONLY 1 auto backup, keeps manual!
            man = c.post("/api/backup/create", json={"format_type": "sqlite", "notes": "Important Manual"}).json()
            assert man["is_protected"] is True
            assert Path(man["file_path"]).exists()

            with SessionLocal() as db:
                b1 = create_verified_backup(db, backup_type="auto", format_type="sqlite")
                b2 = create_verified_backup(db, backup_type="auto", format_type="sqlite")
                # Backdate b1 so ordering is deterministic
                b1.created_at = datetime.utcnow() - timedelta(hours=3)
                b2.created_at = datetime.utcnow() - timedelta(hours=2)
                db.commit()
                # Due auto backup triggers only after interval; with last_auto 2h ago & interval=1h -> creates a 3rd & prunes oldest!
                b3 = run_due_auto_backup(db)
                assert b3 is not None
                prune_backup_history(db, retention_count=2)

            hist = c.get("/api/backup/history").json()
            assert any(h["id"] == man["id"] and h["is_protected"] for h in hist)
            auto_rows = [h for h in hist if h["backup_type"] == "auto"]
            assert len(auto_rows) == 2

            # Tampered checksum on manual backup blocks restore safely
            man_path = Path(man["file_path"])
            orig_bytes = man_path.read_bytes()
            man_path.write_bytes(orig_bytes + b"corrupt")
            assert c.post(f"/api/backup/restore-snapshot/{man['id']}").status_code == 400
            man_path.write_bytes(orig_bytes)

            # Full JSON import creates a pre_restore snapshot automatically!
            full_json = c.get("/api/export").json()
            assert c.post("/api/import", json=full_json).status_code == 200
            hist_after_imp = c.get("/api/backup/history").json()
            assert any(h["backup_type"] == "pre_restore" for h in hist_after_imp)

            # Semester-scoped export & import preview / commit
            sem_pkg = c.get(f"/api/backup/semesters/{sem['id']}/export").json()
            assert sem_pkg["export_kind"] == "semester_export"
            assert sem_pkg["subjects"][0]["credits"] == 3.25
            assert sem_pkg["subjects"][0]["attendance_target_override"] == 80.0
            assert len(sem_pkg["calendar_events"]) == 1

            # Reject malformed, oversized, and wrong-kind payloads
            assert c.post("/api/backup/semesters/import/preview", json={"payload": "{bad"}).json()["valid"] is False
            assert c.post("/api/backup/semesters/import/preview", json={"payload": json.dumps({"export_kind": "wrong"})}).json()["valid"] is False
            oversized = "x" * (MAX_SEMESTER_IMPORT_BYTES + 10)
            assert c.post("/api/backup/semesters/import/preview", json={"payload": oversized}).json()["valid"] is False

            # Valid preview detects conflicting semester name 'Term A'
            prev = c.post("/api/backup/semesters/import/preview", json={"payload": json.dumps(sem_pkg)}).json()
            assert prev["valid"] is True
            assert "Term A" in prev["conflicting_semester_names"]
            assert prev["counts"]["calendar_events"] == 1

            # Unconfirmed import rejected (400)
            assert c.post("/api/backup/semesters/import", json={"payload": json.dumps(sem_pkg), "confirm": False}).status_code == 400

            # Confirmed import creates distinct renamed semester without overwriting Term A!
            imp_sem = c.post("/api/backup/semesters/import", json={"payload": json.dumps(sem_pkg), "confirm": True}).json()
            assert imp_sem["semester_name"] == "Term A (Imported)"
            all_sems = c.get("/api/semesters").json()
            assert len(all_sems) == 2
            assert len(c.get(f"/api/calendar/events?semester_id={imp_sem['semester_id']}").json()) == 1
            assert c.get(f"/api/subjects?semester_id={imp_sem['semester_id']}").json()[0]["credits"] == 3.25

        # CSRF check on Phase 5 mutating routes
        with TestClient(app) as unauth_c:
            assert unauth_c.post("/api/backup/create", json={"format_type": "sqlite"}).status_code == 403
            assert unauth_c.put("/api/backup/config", json={"auto_backup_enabled": False}).status_code == 403
            assert unauth_c.post("/api/backup/semesters/import", json={"payload": "{}", "confirm": True}).status_code == 403
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_phase6_backup_failure_isolation_and_v1_0_1_upgrade_path(tmp_path: Path):
    """
    Phase 6 release gate:
    1) Missing backup file and invalid custom backup dir fail safely without advancing auto-backup timestamp.
    2) Representative v1.0.1 SQLite DB upgrades cleanly through migrations 001..005, preserves all records
       and onboarding status, creates a pre-migration backup, and stays idempotent on relaunch.
    """
    from backend.tests.test_phase1_semesters_migration import _create_v1_0_1_db

    db_file = tmp_path / "v101_upgrade.db"
    _create_v1_0_1_db(db_file, populate=True, semester_val="3")

    eng = _make_engine(db_file)
    # Sequential migration 001..005
    ensure_database_migrated(eng)
    # Relaunch idempotency
    ensure_database_migrated(eng)

    chk_conn = sqlite3.connect(str(db_file))
    try:
        max_ver = chk_conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0]
    finally:
        chk_conn.close()
    assert max_ver == CURRENT_SCHEMA_VERSION
    assert any((tmp_path / "backups" / "pre_migration").glob("campusos_pre_v1.1.0_*.db"))

    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=eng)

    def _override():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override
    try:
        headers = {"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}
        with TestClient(app, headers=headers) as c:
            assert c.get("/api/profile").json()["onboarding_completed"] is True
            sems = c.get("/api/semesters").json()
            assert len(sems) == 1
            assert sems[0]["semester_number"] == 3
            assert len(c.get(f"/api/subjects?semester_id={sems[0]['id']}").json()) == 2
            assert len(c.get(f"/api/sessions?semester_id={sems[0]['id']}").json()) == 1
            assert len(c.get(f"/api/assignments?semester_id={sems[0]['id']}").json()) == 1
            assert len(c.get(f"/api/exams?semester_id={sems[0]['id']}").json()) == 1
            assert len(c.get(f"/api/attendance?semester_id={sems[0]['id']}").json()) == 2
            assert len(c.get(f"/api/notes?semester_id={sems[0]['id']}").json()) >= 1
            assert "theme" in c.get("/api/settings").json()

            # Create verified snapshot, delete file on disk -> restore rejected cleanly
            snap = c.post("/api/backup/create", json={"format_type": "sqlite"}).json()
            Path(snap["file_path"]).unlink()
            assert c.post(f"/api/backup/restore-snapshot/{snap['id']}").status_code == 400

            # Custom backup dir rejected upfront if invalid, and if replaced by a file later, auto-backup fails safely
            bad_file = tmp_path / "not_a_directory.txt"
            bad_file.write_text("file")
            assert c.put("/api/backup/config", json={"auto_backup_enabled": True, "custom_backup_dir": str(bad_file)}).status_code == 400
            temp_bdir = tmp_path / "temp_bdir"
            assert c.put("/api/backup/config", json={"auto_backup_enabled": True, "custom_backup_dir": str(temp_bdir)}).status_code == 200
            import shutil
            shutil.rmtree(temp_bdir)
            temp_bdir.write_text("replaced_with_file")
            with SessionLocal() as s:
                before_auto = s.query(BackupHistory).filter(BackupHistory.backup_type == "auto").count()
                try:
                    run_due_auto_backup(s)
                    assert False, "Expected OSError/ValueError when backup directory is replaced with a file"
                except (OSError, ValueError):
                    pass
                after_auto = s.query(BackupHistory).filter(BackupHistory.backup_type == "auto").count()
                assert after_auto == before_auto
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
