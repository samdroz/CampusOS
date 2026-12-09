import json
import sqlite3
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event

from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.services.migration_service import (
    CURRENT_SCHEMA_VERSION,
    MigrationError,
    ensure_database_migrated,
    is_database_healthy,
    set_migration_state,
)


def _create_v1_0_1_db(db_path: Path, populate: bool = True, include_profile: bool = True, semester_val: str = "5", wal_mode: bool = False):
    """Creates a genuine v1.0.1 SQLite database using the exact v1.0.1 schema."""
    conn = sqlite3.connect(str(db_path))
    if wal_mode:
        conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.executescript(
        """
        CREATE TABLE subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name VARCHAR(120) NOT NULL,
            code VARCHAR(30) NOT NULL UNIQUE,
            description TEXT,
            color VARCHAR(20) NOT NULL DEFAULT '#6366F1',
            instructor VARCHAR(120),
            credits INTEGER NOT NULL DEFAULT 3,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );

        CREATE TABLE class_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
            day_of_week INTEGER NOT NULL,
            start_time VARCHAR(10) NOT NULL,
            end_time VARCHAR(10) NOT NULL,
            room VARCHAR(50),
            instructor VARCHAR(120),
            session_type VARCHAR(50) NOT NULL DEFAULT 'Lecture'
        );

        CREATE TABLE assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
            title VARCHAR(200) NOT NULL,
            description TEXT,
            due_date VARCHAR(30) NOT NULL,
            priority VARCHAR(20) NOT NULL DEFAULT 'medium',
            status VARCHAR(20) NOT NULL DEFAULT 'todo',
            completed_at DATETIME,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );

        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
            title VARCHAR(200) NOT NULL,
            exam_date VARCHAR(20) NOT NULL,
            start_time VARCHAR(10) NOT NULL,
            end_time VARCHAR(10),
            location VARCHAR(100),
            weight FLOAT,
            notes TEXT,
            created_at DATETIME NOT NULL
        );

        CREATE TABLE attendance_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
            date VARCHAR(20) NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'present',
            session_name VARCHAR(80) NOT NULL DEFAULT 'Regular Class',
            notes TEXT,
            created_at DATETIME NOT NULL,
            CONSTRAINT uq_subject_date_session UNIQUE (subject_id, date, session_name)
        );

        CREATE TABLE notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
            title VARCHAR(255) NOT NULL,
            content TEXT NOT NULL,
            tags VARCHAR(255),
            is_pinned BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );

        CREATE TABLE settings (
            key VARCHAR(50) PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE student_profile (
            id INTEGER PRIMARY KEY,
            full_name VARCHAR(120) NOT NULL,
            preferred_name VARCHAR(120),
            roll_number VARCHAR(50),
            register_number VARCHAR(50),
            email VARCHAR(120),
            institution VARCHAR(200),
            degree VARCHAR(100),
            department VARCHAR(150),
            admission_year VARCHAR(20),
            academic_year VARCHAR(20),
            semester VARCHAR(20),
            university VARCHAR(200),
            attendance_target FLOAT NOT NULL DEFAULT 75.0,
            onboarding_completed BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        """
    )

    if populate:
        ts = "2026-01-15 10:00:00"
        if include_profile:
            conn.execute(
                """
                INSERT INTO student_profile (
                    id, full_name, preferred_name, roll_number, institution, degree,
                    department, admission_year, academic_year, semester,
                    attendance_target, onboarding_completed, created_at, updated_at
                ) VALUES (1, 'Asha Nair', 'Asha', '23CS018', 'National Tech', 'B.Tech',
                          'Computer Science', '2023', '2025-2026', ?, 80.0, 1, ?, ?)
                """,
                (semester_val, ts, ts),
            )
        conn.execute(
            """
            INSERT INTO subjects (id, name, code, color, instructor, credits, created_at, updated_at)
            VALUES (10, 'Algorithms', 'CS301', '#3B82F6', 'Dr. Rao', 4, ?, ?),
                   (11, 'Databases', 'CS302', '#10B981', 'Dr. Lin', 3, ?, ?)
            """,
            (ts, ts, ts, ts),
        )
        conn.execute(
            """
            INSERT INTO class_sessions (id, subject_id, day_of_week, start_time, end_time, room, session_type)
            VALUES (1, 10, 0, '09:00', '10:30', 'LH-1', 'Lecture')
            """
        )
        conn.execute(
            """
            INSERT INTO assignments (id, subject_id, title, due_date, priority, status, created_at, updated_at)
            VALUES (1, 10, 'Graph Homework', '2026-02-10', 'high', 'todo', ?, ?)
            """,
            (ts, ts),
        )
        conn.execute(
            """
            INSERT INTO exams (id, subject_id, title, exam_date, start_time, weight, created_at)
            VALUES (1, 10, 'Midterm', '2026-03-01', '10:00', 30.0, ?)
            """,
            (ts,),
        )
        conn.execute(
            """
            INSERT INTO attendance_records (id, subject_id, date, status, session_name, created_at)
            VALUES (1, 10, '2026-01-20', 'present', 'Lecture 1', ?),
                   (2, 10, '2026-01-22', 'absent', 'Lecture 2', ?)
            """,
            (ts, ts),
        )
        conn.execute(
            """
            INSERT INTO notes (id, subject_id, title, content, is_pinned, created_at, updated_at)
            VALUES (1, 10, 'DP Notes', 'Memoization basics', 1, ?, ?),
                   (2, NULL, 'General Study Plan', 'Weekly goals', 0, ?, ?)
            """,
            (ts, ts, ts, ts),
        )
        conn.execute("INSERT INTO settings (key, value) VALUES ('attendance_threshold', '80.0')")

    conn.commit()
    conn.close()


def _make_file_engine(db_path: Path):
    eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})

    @event.listens_for(eng, "connect")
    def _fk(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    return eng


def test_migration_v1_0_1_populated_database_preserves_all_data(tmp_path):
    db_path = tmp_path / "campusos.db"
    _create_v1_0_1_db(db_path, populate=True, include_profile=True, semester_val="5")

    eng = _make_file_engine(db_path)
    try:
        res = ensure_database_migrated(eng)
        assert res["action"] == "migrated"
        assert res["version"] == CURRENT_SCHEMA_VERSION
        assert res["backup_path"] is not None
        assert Path(res["backup_path"]).exists()

        conn = sqlite3.connect(str(db_path))
        try:
            # Verify initial semester created from StudentProfile.semester='5'
            sems = conn.execute(
                "SELECT id, name, semester_number, academic_year, status, is_current, is_legacy_migrated FROM semesters"
            ).fetchall()
            assert len(sems) == 1
            sem_id, name, sem_num, acad_yr, st, is_cur, is_leg = sems[0]
            assert name == "Semester 5"
            assert sem_num == 5
            assert acad_yr == "2025-2026"
            assert st == "active"
            assert is_cur == 1
            assert is_leg == 1

            # Verify primary keys and row counts preserved
            subjs = conn.execute("SELECT id, semester_id, code FROM subjects ORDER BY id").fetchall()
            assert subjs == [(10, sem_id, "CS301"), (11, sem_id, "CS302")]

            notes = conn.execute("SELECT id, semester_id, subject_id, title FROM notes ORDER BY id").fetchall()
            assert notes == [
                (1, sem_id, 10, "DP Notes"),
                (2, sem_id, None, "General Study Plan"),
            ]

            assert conn.execute("SELECT COUNT(*) FROM class_sessions").fetchone()[0] == 1
            assert conn.execute("SELECT COUNT(*) FROM assignments").fetchone()[0] == 1
            assert conn.execute("SELECT COUNT(*) FROM exams").fetchone()[0] == 1
            assert conn.execute("SELECT COUNT(*) FROM attendance_records").fetchone()[0] == 2

            # Verify onboarding_completed preserved and one-time upgrade notice flagged
            prof = conn.execute("SELECT full_name, onboarding_completed FROM student_profile WHERE id=1").fetchone()
            assert prof == ("Asha Nair", 1)
            notice = conn.execute(
                "SELECT value FROM settings WHERE key='v110_migration_notice_pending'"
            ).fetchone()
            assert notice == ("true",)

            # Verify FK integrity
            assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        finally:
            conn.close()

        # Idempotent re-run must not duplicate semesters or records
        res2 = ensure_database_migrated(eng)
        assert res2["action"] == "up_to_date"
        conn2 = sqlite3.connect(str(db_path))
        try:
            assert conn2.execute("SELECT COUNT(*) FROM semesters").fetchone()[0] == 1
            assert conn2.execute("SELECT COUNT(*) FROM subjects").fetchone()[0] == 2
        finally:
            conn2.close()
    finally:
        eng.dispose()


def test_migration_legacy_missing_semester_and_partial_db(tmp_path):
    # Case A: Profile exists with blank semester -> "Legacy Semester"
    db_blank = tmp_path / "blank_sem.db"
    _create_v1_0_1_db(db_blank, populate=True, include_profile=True, semester_val="   ")
    eng_a = _make_file_engine(db_blank)
    try:
        ensure_database_migrated(eng_a)
        conn = sqlite3.connect(str(db_blank))
        assert conn.execute("SELECT name FROM semesters").fetchone()[0] == "Legacy Semester"
        conn.close()
    finally:
        eng_a.dispose()

    # Case B: Partially populated legacy DB (notes/subjects without student_profile)
    db_partial = tmp_path / "partial.db"
    _create_v1_0_1_db(db_partial, populate=True, include_profile=False)
    eng_b = _make_file_engine(db_partial)
    try:
        ensure_database_migrated(eng_b)
        conn = sqlite3.connect(str(db_partial))
        assert conn.execute("SELECT name FROM semesters").fetchone()[0] == "Legacy Semester"
        assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 2
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        conn.close()
    finally:
        eng_b.dispose()

    # Case C: Empty brand-new DB
    db_fresh = tmp_path / "fresh.db"
    eng_c = _make_file_engine(db_fresh)
    try:
        res_c = ensure_database_migrated(eng_c)
        assert res_c["action"] == "fresh_init"
        conn = sqlite3.connect(str(db_fresh))
        assert conn.execute("SELECT COUNT(*) FROM semesters").fetchone()[0] == 0
        assert conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0] == CURRENT_SCHEMA_VERSION
        conn.close()
    finally:
        eng_c.dispose()


def test_migration_wal_backup_and_failure_recovery(tmp_path):
    db_path = tmp_path / "wal_fail.db"
    _create_v1_0_1_db(db_path, populate=True, include_profile=True, semester_val="4", wal_mode=True)

    eng = _make_file_engine(db_path)

    def _inject_failure(stage: str):
        if stage == "before_record_version":
            raise RuntimeError("Simulated disk/constraint failure during migration")

    try:
        with pytest.raises(MigrationError, match="safely rolled back"):
            ensure_database_migrated(eng, pre_step_hook=_inject_failure)

        # Backup must still exist and be intact
        backups = list((tmp_path / "backups" / "pre_migration").glob("*.db"))
        assert len(backups) == 1

        # Database must be restored to original v1.0.1 state (no semesters table, original 2 subjects)
        conn = sqlite3.connect(str(db_path))
        try:
            tables = {
                r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            }
            assert "semesters" not in tables
            assert conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0] == 2
        finally:
            conn.close()

        # Health check must report NOT healthy when migration failed
        healthy, reason = is_database_healthy(eng)
        assert healthy is False
        assert "rolled back" in reason or "failed" in reason.lower()
    finally:
        set_migration_state("ready", CURRENT_SCHEMA_VERSION)
        eng.dispose()


def test_partial_migration_detection_fails_closed(tmp_path):
    db_path = tmp_path / "partial_corrupt.db"
    conn = sqlite3.connect(str(db_path))
    conn.execute("CREATE TABLE subjects (id INTEGER PRIMARY KEY, semester_id INTEGER, code TEXT)")
    conn.commit()
    conn.close()

    eng = _make_file_engine(db_path)
    try:
        with pytest.raises(MigrationError, match="Partially migrated database"):
            ensure_database_migrated(eng)
        healthy, _ = is_database_healthy(eng)
        assert healthy is False
    finally:
        set_migration_state("ready", CURRENT_SCHEMA_VERSION)
        eng.dispose()


def test_semester_lifecycle_isolation_archive_and_copy(tmp_path):
    db_path = tmp_path / "api_iso.db"
    eng = _make_file_engine(db_path)
    ensure_database_migrated(eng)
    from sqlalchemy.orm import sessionmaker

    LocalSession = sessionmaker(autocommit=False, autoflush=False, bind=eng)

    def _override():
        db = LocalSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override
    try:
        with TestClient(app, headers={"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}) as c:
            # 1. Create Semester 1 (active)
            s1 = c.post(
                "/api/semesters",
                json={
                    "name": "Semester 1",
                    "semester_number": 1,
                    "academic_year": "2025-2026",
                    "set_as_current": True,
                },
            )
            assert s1.status_code == 201
            sem1_id = s1.json()["id"]

            # Add subject CS301 + timetable + assignment + attendance + general note in Sem 1
            subj1 = c.post(
                "/api/subjects",
                json={"semester_id": sem1_id, "name": "Algorithms", "code": "CS301", "credits": 4},
            ).json()
            c.post(
                "/api/sessions",
                json={"subject_id": subj1["id"], "day_of_week": 0, "start_time": "09:00", "end_time": "10:00"},
            )
            c.post(
                "/api/assignments",
                json={"subject_id": subj1["id"], "title": "HW1", "due_date": "2025-10-10", "status": "completed"},
            )
            c.post(
                "/api/attendance",
                json={"subject_id": subj1["id"], "date": "2025-09-01", "status": "present"},
            )
            c.post(
                "/api/notes",
                json={"semester_id": sem1_id, "title": "Sem1 General Note", "content": "Details"},
            )

            # 2. Create Semester 2 copying subjects & timetable ONLY from Sem 1
            s2 = c.post(
                "/api/semesters",
                json={
                    "name": "Semester 2",
                    "semester_number": 2,
                    "academic_year": "2026-2027",
                    "set_as_current": True,
                    "copy_from_semester_id": sem1_id,
                    "copy_subject_ids": [subj1["id"]],
                    "copy_timetable": True,
                },
            )
            assert s2.status_code == 201
            sem2_id = s2.json()["id"]

            # Subject code CS301 reused in Semester 2; timetable copied; assignments & attendance NOT copied!
            s2_subjs = c.get(f"/api/subjects?semester_id={sem2_id}").json()
            assert len(s2_subjs) == 1
            assert s2_subjs[0]["code"] == "CS301"
            assert s2_subjs[0]["id"] != subj1["id"]
            assert len(c.get(f"/api/sessions?semester_id={sem2_id}").json()) == 1
            assert len(c.get(f"/api/assignments?semester_id={sem2_id}").json()) == 0
            assert len(c.get(f"/api/attendance?semester_id={sem2_id}").json()) == 0
            assert len(c.get(f"/api/notes?semester_id={sem2_id}").json()) == 0

            # Browsing Semester 1 must NOT change active semester
            assert len(c.get(f"/api/subjects?semester_id={sem1_id}").json()) == 1
            assert c.get("/api/semesters/active").json()["id"] == sem2_id

            # Cross-semester validation: cannot attach Sem 1 subject to Sem 2 note
            bad_note = c.post(
                "/api/notes",
                json={"semester_id": sem2_id, "subject_id": subj1["id"], "title": "Bad", "content": "Cross"},
            )
            assert bad_note.status_code == 400

            # Cannot move subject to another semester via PUT
            bad_move = c.put(f"/api/subjects/{subj1['id']}", json={"semester_id": sem2_id})
            assert bad_move.status_code == 400

            # 3. Archive Semester 1 and verify backend write protections
            arch = c.post(f"/api/semesters/{sem1_id}/archive")
            assert arch.status_code == 200
            assert arch.json()["status"] == "archived"

            assert c.post("/api/subjects", json={"semester_id": sem1_id, "name": "X", "code": "X1"}).status_code == 403
            assert c.put(f"/api/subjects/{subj1['id']}", json={"name": "Mutated"}).status_code == 403
            assert c.delete(f"/api/subjects/{subj1['id']}").status_code == 403
            assert c.post("/api/notes", json={"semester_id": sem1_id, "title": "X", "content": "Y"}).status_code == 403
            assert c.post(f"/api/semesters/{sem1_id}/activate").status_code == 409

            # Reopen Semester 1 -> writes succeed again
            reopen = c.post(f"/api/semesters/{sem1_id}/reopen")
            assert reopen.status_code == 200
            assert reopen.json()["status"] == "active"
            assert c.put(f"/api/subjects/{subj1['id']}", json={"name": "Algorithms Updated"}).status_code == 200

            # 4. Cross-semester search returns semester attribution
            search_res = c.get("/api/search?q=CS301&all_semesters=true").json()
            sem_ids_found = {item["semester_id"] for item in search_res["results"]}
            assert sem_ids_found == {sem1_id, sem2_id}

            # 5. Seed demo data must NOT delete Sem 1 or Sem 2
            seed_res = c.post("/api/seed", json={"confirm": True})
            assert seed_res.status_code == 200
            all_sems = c.get("/api/semesters").json()
            assert any(s["id"] == sem1_id for s in all_sems)
            assert any(s["id"] == sem2_id for s in all_sems)

            # 6. Multi-semester backup export & restore preserves duplicate course codes per semester
            exported = c.get("/api/export").json()
            assert exported["version"] == "1.1"
            c.post("/api/profile/reset", json={"confirm": True})
            assert len(c.get("/api/semesters").json()) == 0
            imp = c.post("/api/import", json=exported)
            assert imp.status_code == 200
            restored_sems = c.get("/api/semesters").json()
            assert len(restored_sems) >= 3

            # 7. Delete semester requires confirm=true, blocks active semester, and creates pre-delete backup
            no_conf = c.delete(f"/api/semesters/{sem1_id}")
            assert no_conf.status_code == 400

            current_sem = [s for s in restored_sems if s["is_current"]][0]
            del_active = c.request("DELETE", f"/api/semesters/{current_sem['id']}", json={"confirm": True})
            assert del_active.status_code == 409

            # Deleting Sem 1 (inactive, with records) with confirm=True creates pre-delete SQLite backup
            del_target = [s for s in restored_sems if s["name"] == "Semester 1"][0]
            assert del_target["is_current"] is False
            del_ok = c.request("DELETE", f"/api/semesters/{del_target['id']}", json={"confirm": True})
            assert del_ok.status_code == 200
            assert del_ok.json()["backup_path"] is not None
            assert Path(del_ok.json()["backup_path"]).exists()

            # 8. Legacy v1.0 backup restore compatibility
            legacy_backup = {
                "version": "1.0",
                "subjects": [{"name": "Legacy Math", "code": "MTH101", "credits": 3}],
                "class_sessions": [],
                "assignments": [{"subject_code": "MTH101", "title": "Legacy HW", "due_date": "2026-01-01"}],
                "exams": [],
                "attendance": [],
                "notes": [{"subject_code": None, "title": "Legacy Note", "content": "Hello"}],
                "settings": {"attendance_threshold": "75.0"},
                "profile": {"full_name": "Legacy User", "semester": "Semester 3", "onboarding_completed": True},
            }
            leg_imp = c.post("/api/import", json=legacy_backup)
            assert leg_imp.status_code == 200
            leg_sems = c.get("/api/semesters").json()
            assert len(leg_sems) == 1
            assert leg_sems[0]["name"] == "Semester 3"
            assert len(c.get("/api/subjects").json()) == 1
            assert len(c.get("/api/assignments").json()) == 1
            assert len(c.get("/api/notes").json()) == 1

            # 9. CSRF check across new and existing state-changing endpoints
            with TestClient(app) as unauth_c:
                assert unauth_c.post("/api/semesters", json={"name": "Unauthorized"}).status_code == 403
                assert unauth_c.post("/api/subjects", json={"name": "X", "code": "X1"}).status_code == 403
                assert unauth_c.post("/api/notes", json={"title": "X", "content": "Y"}).status_code == 403
                assert unauth_c.post("/api/settings", json={"theme": "light"}).status_code == 403
                assert unauth_c.put("/api/profile", json={"full_name": "Attacker"}).status_code == 403
                assert unauth_c.post("/api/debug/log", json={"stage": "TEST"}).status_code == 403
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_phase1_closure_checksum_and_unsupported_version_rejected(tmp_path):
    # Unsupported higher schema version (e.g., future schema v99)
    db_future = tmp_path / "future.db"
    eng_future = _make_file_engine(db_future)
    try:
        ensure_database_migrated(eng_future)
        eng_future.dispose()
        conn = sqlite3.connect(str(db_future))
        conn.execute(
            "INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (99, '999_future', 'abc', '2026-12-01')"
        )
        conn.commit()
        conn.close()

        with pytest.raises(MigrationError, match="Unsupported database schema version 99"):
            ensure_database_migrated(eng_future)
        healthy, reason = is_database_healthy(eng_future)
        assert healthy is False
        assert "99" in reason
    finally:
        set_migration_state("ready", CURRENT_SCHEMA_VERSION)
        eng_future.dispose()

    # Migration checksum mismatch
    db_bad_cs = tmp_path / "bad_checksum.db"
    eng_cs = _make_file_engine(db_bad_cs)
    try:
        ensure_database_migrated(eng_cs)
        eng_cs.dispose()
        conn = sqlite3.connect(str(db_bad_cs))
        conn.execute("UPDATE schema_migrations SET checksum = 'tampered' WHERE version = 1")
        conn.commit()
        conn.close()

        with pytest.raises(MigrationError, match="Migration checksum mismatch"):
            ensure_database_migrated(eng_cs)
        healthy, _ = is_database_healthy(eng_cs)
        assert healthy is False
    finally:
        set_migration_state("ready", CURRENT_SCHEMA_VERSION)
        eng_cs.dispose()


def test_phase1_closure_abrupt_kill_concurrent_lock_and_external_commit_preservation(tmp_path):
    import subprocess
    import sys
    import time

    # 1. Abrupt subprocess kill mid-migration + lock contention verification
    db_kill = tmp_path / "kill_recovery.db"
    _create_v1_0_1_db(db_kill, populate=True, include_profile=True, semester_val="5")
    marker_file = tmp_path / "mid_txn.marker"

    worker_code = """
import sys, time
from pathlib import Path
from sqlalchemy import create_engine
from backend.app.services.migration_service import ensure_database_migrated

db_path = Path(sys.argv[1])
marker = Path(sys.argv[2])
eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
def hook(stage):
    if stage == "before_record_version":
        marker.write_text("LOCKED", encoding="utf-8")
        time.sleep(10)
ensure_database_migrated(eng, pre_step_hook=hook)
"""
    proc = subprocess.Popen([sys.executable, "-c", worker_code, str(db_kill), str(marker_file)])
    try:
        deadline = time.monotonic() + 8.0
        while not marker_file.exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert marker_file.exists(), "Worker subprocess did not reach mid-migration lock state in time"

        # Another writer process cannot write to DB while migration transaction holds BEGIN IMMEDIATE
        ext_conn = sqlite3.connect(str(db_kill), timeout=0.2)
        try:
            with pytest.raises(sqlite3.OperationalError, match="locked"):
                ext_conn.execute(
                    "INSERT INTO settings (key, value) VALUES ('race_key', 'race_val')"
                )
        finally:
            ext_conn.close()

        # Abruptly kill worker process mid-transaction (uncommitted hot journal)
        proc.kill()
        proc.wait(timeout=5)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    # Next startup recovers cleanly without losing original data and finishes migration
    eng_rec = _make_file_engine(db_kill)
    try:
        res = ensure_database_migrated(eng_rec)
        assert res["action"] == "migrated"
        conn = sqlite3.connect(str(db_kill))
        try:
            codes = [r[0] for r in conn.execute("SELECT code FROM subjects ORDER BY id").fetchall()]
            assert codes == ["CS301", "CS302"]
        finally:
            conn.close()
    finally:
        set_migration_state("ready", CURRENT_SCHEMA_VERSION)
        eng_rec.dispose()

    # 2. Recovery does not overwrite valid records committed by another process before BEGIN IMMEDIATE
    db_ext = tmp_path / "ext_commit.db"
    _create_v1_0_1_db(db_ext, populate=True, include_profile=True, semester_val="5")
    eng_ext = _make_file_engine(db_ext)
    injected_ext = {"done": False}

    def _race_then_fail_hook(stage: str):
        if stage == "after_backup_attempt_0" and not injected_ext["done"]:
            injected_ext["done"] = True
            c2 = sqlite3.connect(str(db_ext), timeout=1.0)
            c2.execute(
                "INSERT INTO subjects (id, name, code, color, credits, created_at, updated_at) "
                "VALUES (99, 'Distributed Systems', 'CS999', '#EF4444', 4, '2026-01-15 10:00:00', '2026-01-15 10:00:00')"
            )
            c2.commit()
            c2.close()
        elif stage == "before_record_version":
            raise RuntimeError("Simulated mid-migration failure after external commit")

    try:
        with pytest.raises(MigrationError, match="safely rolled back"):
            ensure_database_migrated(eng_ext, pre_step_hook=_race_then_fail_hook)

        # CS999 committed before BEGIN IMMEDIATE MUST still be intact!
        c_check = sqlite3.connect(str(db_ext))
        try:
            codes = [r[0] for r in c_check.execute("SELECT code FROM subjects ORDER BY id").fetchall()]
            assert "CS999" in codes
        finally:
            c_check.close()
    finally:
        set_migration_state("ready", CURRENT_SCHEMA_VERSION)
        eng_ext.dispose()


def test_phase1_closure_abort_delete_on_backup_failure(tmp_path, monkeypatch):
    from sqlalchemy.orm import sessionmaker
    from backend.app.services import semester_service

    db_path = tmp_path / "del_fail.db"
    eng = _make_file_engine(db_path)
    ensure_database_migrated(eng)
    LocalSession = sessionmaker(autocommit=False, autoflush=False, bind=eng)

    def _override():
        db = LocalSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override
    try:
        with TestClient(app, headers={"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}) as c:
            s1 = c.post("/api/semesters", json={"name": "Sem 1", "is_current": True}).json()
            s2 = c.post("/api/semesters", json={"name": "Sem 2", "is_current": False}).json()
            c.post("/api/subjects", json={"semester_id": s2["id"], "name": "Test Subj", "code": "TST101"})

            def _boom(*args, **kwargs):
                raise RuntimeError("Simulated backup write error")

            monkeypatch.setattr(semester_service, "create_sqlite_backup", _boom)
            res = c.request("DELETE", f"/api/semesters/{s2['id']}", json={"confirm": True})
            assert res.status_code == 500
            assert "Aborting semester deletion" in res.json()["detail"]

            # Semester 2 and its subject must still exist untouched
            assert any(s["id"] == s2["id"] for s in c.get("/api/semesters").json())
            assert len(c.get(f"/api/subjects?semester_id={s2['id']}").json()) == 1
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
