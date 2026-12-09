from datetime import date, timedelta
from fractions import Fraction
import sqlite3
import subprocess
import sys
import time
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.services.calculators.attendance_predictor import (
    calculate_attendance_projection,
    count_remaining_scheduled_sessions,
)
from backend.app.services.migration_service import (
    CURRENT_SCHEMA_VERSION,
    MIGRATION_CHECKSUM_001,
    MIGRATION_CHECKSUM_002,
    MIGRATION_CHECKSUM_003,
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


def _create_phase3_v3_db(db_path: Path) -> None:
    """Creates a genuine schema_version=3 database before Phase 4 migration."""
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys=ON")
    ts = "2026-04-01 09:00:00"
    conn.executescript(
        f"""
        CREATE TABLE schema_migrations (
            version INTEGER PRIMARY KEY,
            name VARCHAR(120) NOT NULL,
            checksum VARCHAR(64) NOT NULL,
            applied_at DATETIME NOT NULL
        );
        INSERT INTO schema_migrations VALUES (1, '001_v1_1_0_academic_lifecycle', '{MIGRATION_CHECKSUM_001}', '{ts}');
        INSERT INTO schema_migrations VALUES (2, '002_v1_1_0_academic_rules', '{MIGRATION_CHECKSUM_002}', '{ts}');
        INSERT INTO schema_migrations VALUES (3, '003_v1_1_0_academic_performance', '{MIGRATION_CHECKSUM_003}', '{ts}');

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
        VALUES (1, 'Semester 4', 4, 'active', 1, '{ts}', '{ts}');

        CREATE TABLE semester_academic_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL UNIQUE REFERENCES semesters(id) ON DELETE CASCADE,
            official_gpa FLOAT, official_cgpa FLOAT, official_earned_credits FLOAT, official_attempted_credits FLOAT,
            official_internal_marks_note TEXT, is_official_confirmed BOOLEAN NOT NULL DEFAULT 0,
            is_historical_rounded BOOLEAN NOT NULL DEFAULT 0, notes TEXT,
            created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE TABLE subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
            name VARCHAR(120) NOT NULL, code VARCHAR(30) NOT NULL, description TEXT,
            color VARCHAR(20) NOT NULL DEFAULT '#6366F1', instructor VARCHAR(120),
            credits FLOAT NOT NULL DEFAULT 3.0, category VARCHAR(60) NOT NULL DEFAULT 'theory',
            rule_override_json TEXT, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
            CONSTRAINT uq_subject_semester_code UNIQUE (semester_id, code)
        );
        INSERT INTO subjects (id, semester_id, name, code, credits, created_at, updated_at)
        VALUES (1, 1, 'Computer Networks', 'CS401', 3.5, '{ts}', '{ts}');

        CREATE TABLE subject_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
            subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, canonical_course_key VARCHAR(60),
            linked_previous_result_id INTEGER REFERENCES subject_results(id) ON DELETE SET NULL,
            attempt_number INTEGER NOT NULL DEFAULT 1, attempt_type VARCHAR(30) NOT NULL DEFAULT 'regular',
            exam_date VARCHAR(20), credits FLOAT NOT NULL, internal_marks_obtained FLOAT, internal_marks_max FLOAT,
            external_marks_obtained FLOAT, external_marks_max FLOAT, total_marks_obtained FLOAT, total_marks_max FLOAT,
            total_percentage FLOAT, grade_letter VARCHAR(16), grade_point FLOAT, is_passed BOOLEAN,
            is_absent BOOLEAN NOT NULL DEFAULT 0, is_official BOOLEAN NOT NULL DEFAULT 1,
            result_status VARCHAR(30) NOT NULL DEFAULT 'pending', notes TEXT, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE TABLE class_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, day_of_week INTEGER NOT NULL, start_time VARCHAR(10) NOT NULL, end_time VARCHAR(10) NOT NULL, room VARCHAR(50), instructor VARCHAR(120), session_type VARCHAR(50) NOT NULL DEFAULT 'Lecture');
        CREATE TABLE assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, description TEXT, due_date VARCHAR(30) NOT NULL, priority VARCHAR(20) NOT NULL DEFAULT 'medium', status VARCHAR(20) NOT NULL DEFAULT 'todo', completed_at DATETIME, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, exam_date VARCHAR(20) NOT NULL, start_time VARCHAR(10) NOT NULL, end_time VARCHAR(10), location VARCHAR(100), weight FLOAT, notes TEXT, created_at DATETIME NOT NULL);
        CREATE TABLE internal_assessments (id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, exam_id INTEGER REFERENCES exams(id) ON DELETE SET NULL, assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL, category VARCHAR(50) NOT NULL DEFAULT 'continuous_assessment', assessment_date VARCHAR(20), max_marks FLOAT NOT NULL, obtained_marks FLOAT, weight FLOAT, status VARCHAR(30) NOT NULL DEFAULT 'upcoming', counts_toward_internal BOOLEAN NOT NULL DEFAULT 1, is_official BOOLEAN NOT NULL DEFAULT 0, notes TEXT, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE attendance_records (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, date VARCHAR(20) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'present', session_name VARCHAR(80) NOT NULL DEFAULT 'Regular Class', notes TEXT, created_at DATETIME NOT NULL, CONSTRAINT uq_subject_date_session UNIQUE (subject_id, date, session_name));
        INSERT INTO attendance_records (subject_id, date, status, session_name, created_at) VALUES (1, '2026-04-02', 'present', 'Lecture', '{ts}');
        CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE, subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(255) NOT NULL, content TEXT NOT NULL, tags VARCHAR(255), is_pinned BOOLEAN NOT NULL DEFAULT 0, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE settings (key VARCHAR(50) PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE student_profile (id INTEGER PRIMARY KEY, full_name VARCHAR(120) NOT NULL, attendance_target FLOAT NOT NULL DEFAULT 75.0, onboarding_completed BOOLEAN NOT NULL DEFAULT 1, total_semesters INTEGER, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        INSERT INTO student_profile (id, full_name, attendance_target, onboarding_completed, created_at, updated_at) VALUES (1, 'Arjun Menon', 75.0, 1, '{ts}', '{ts}');
        """
    )
    conn.commit()
    conn.close()


def test_migration_004_preserves_phase3_and_recovers_from_abrupt_kill(tmp_path):
    db_path = tmp_path / "phase3_to_4.db"
    _create_phase3_v3_db(db_path)

    marker = tmp_path / "m004.marker"
    worker_code = """
import sys, time
from pathlib import Path
from sqlalchemy import create_engine
from backend.app.services.migration_service import ensure_database_migrated

db_path = Path(sys.argv[1])
marker = Path(sys.argv[2])
eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
def hook(stage):
    if stage == "before_record_version_4":
        marker.write_text("LOCKED", encoding="utf-8")
        time.sleep(10)
ensure_database_migrated(eng, pre_step_hook=hook)
"""
    proc = subprocess.Popen([sys.executable, "-c", worker_code, str(db_path), str(marker)])
    try:
        deadline = time.monotonic() + 8.0
        while not marker.exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert marker.exists(), "Worker subprocess did not reach migration 004 lock point"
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
        assert res["version"] == CURRENT_SCHEMA_VERSION

        conn = sqlite3.connect(str(db_path))
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        assert "calendar_events" in tables
        subj_cols = {r[1] for r in conn.execute("PRAGMA table_info(subjects)").fetchall()}
        assert "attendance_target_override" in subj_cols
        # Existing attendance & fractional subject credits untouched
        assert conn.execute("SELECT credits FROM subjects WHERE id=1").fetchone()[0] == 3.5
        assert conn.execute("SELECT COUNT(*) FROM attendance_records").fetchone()[0] == 1
        conn.close()
    finally:
        eng.dispose()


@pytest.mark.parametrize(
    "attended,absent,excused,cancelled,thresh,excused_pol,exp_pct,exp_warn,exp_safe,exp_rec,exp_feasible,exp_deficit",
    [
        # 1. Zero conducted records (classes_needed_to_recover is None when total_eligible == 0)
        (0, 0, 2, 1, 75.0, "exclude", None, False, 0, None, True, 0),
        # 2. Exact 75.0% boundary (3/4): safe=0, need=0
        (3, 1, 0, 0, 75.0, "exclude", 75.0, False, 0, 0, True, 0),
        # 3. Display rounding trap: 3748/5000 = 74.96% -> rounds to 75.0% for 1-decimal display, MUST STILL flag warning!
        # Needs 8 consecutive: (3748+8)/(5000+8) = 3756/5008 = 0.75 exactly. Deficit = 3750 - 3748 = 2.
        (3748, 1252, 0, 0, 75.0, "exclude", 75.0, True, 0, 8, True, 2),
        # 4. Comfortable margin: 9/10 at 75% -> can miss 2 (9/12=75%), missing 3 makes 9/13=69.23%
        (9, 1, 0, 0, 75.0, "exclude", 90.0, False, 2, 0, True, 0),
        # 5. Below threshold recovery: 10/16 = 62.5% at 75% -> need 8 consecutive (18/24=75%), deficit = 12 - 10 = 2
        (10, 6, 0, 0, 75.0, "exclude", 62.5, True, 0, 8, True, 2),
        # 6. Excused excluded vs counted as attended
        (6, 4, 2, 3, 75.0, "exclude", 60.0, True, 0, 6, True, 2),
        (6, 4, 2, 3, 75.0, "count_as_attended", 66.7, True, 0, 4, True, 1),
        # 7. 100% threshold after an unexcused absence -> mathematically impossible!
        (9, 1, 0, 0, 100.0, "exclude", 90.0, True, 0, None, False, 1),
        # 8. 100% threshold with 0 absences
        (5, 0, 0, 0, 100.0, "exclude", 100.0, False, 0, 0, True, 0),
    ],
)
def test_attendance_predictor_exact_boundaries_and_policies(
    attended, absent, excused, cancelled, thresh, excused_pol, exp_pct, exp_warn, exp_safe, exp_rec, exp_feasible, exp_deficit
):
    m = calculate_attendance_projection(
        attended=attended,
        absent=absent,
        excused=excused,
        cancelled=cancelled,
        threshold_pct=thresh,
        excused_policy=excused_pol,
    )
    assert m.percentage == exp_pct
    assert m.is_warning is exp_warn
    assert m.safe_to_miss == exp_safe
    assert m.classes_needed_to_recover == exp_rec
    assert m.recovery_feasible is exp_feasible
    assert m.attendance_deficit == exp_deficit

    # Independent rational verification on safe_to_miss & classes_needed_to_recover boundaries
    if not m.is_warning and m.total_eligible > 0:
        t = Fraction(str(thresh)) / 100
        assert Fraction(m.effective_attended, m.total_eligible + m.safe_to_miss) >= t
        assert Fraction(m.effective_attended, m.total_eligible + m.safe_to_miss + 1) < t
    if m.is_warning and m.recovery_feasible and m.classes_needed_to_recover is not None:
        t = Fraction(str(thresh)) / 100
        y = m.classes_needed_to_recover
        assert Fraction(m.effective_attended + y, m.total_eligible + y) >= t
        if y > 0:
            assert Fraction(m.effective_attended + y - 1, m.total_eligible + y - 1) < t


def test_remaining_scheduled_sessions_bounds_and_holidays():
    # Missing dates -> honest None
    cnt_none = count_remaining_scheduled_sessions([0, 2], None, None)
    assert cnt_none is None

    # Exact Mon/Wed classes strictly within 2026-05-04..2026-05-15 after ref 2026-05-03:
    # Mon May 4, Wed May 6, Mon May 11, Wed May 13 = 4 classes, minus Holiday May 6 & Cancelled May 11 => 2 remaining!
    cnt = count_remaining_scheduled_sessions(
        session_weekdays=[0, 2],
        semester_start_date="2026-05-01",
        semester_end_date="2026-05-15",
        excluded_dates={"2026-05-06", "2026-05-11"},
        reference_date=date(2026, 5, 3),
    )
    assert cnt == 2


def test_unified_calendar_attendance_override_simulation_command_search_and_onboarding(tmp_path):
    db_file = tmp_path / "phase4_api.db"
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
            # 1. Extended onboarding with semester dates, total_semesters, and graduation_credits_required
            ob = c.post(
                "/api/profile/onboarding",
                json={
                    "profile": {
                        "full_name": "Kavya Rao",
                        "degree": "B.Tech",
                        "department": "ECE",
                        "semester": "Semester 3",
                        "academic_year": "2026-2027",
                        "total_semesters": 8,
                        "attendance_target": 75.0,
                    },
                    "subjects": [
                        {"name": "Signals & Systems", "code": "EC301", "credits": 3.5},
                    ],
                    "semester_start_date": "2026-08-03",
                    "semester_end_date": "2026-08-21",
                    "academic_mode": "advanced",
                    "graduation_credits_required": 160.0,
                },
            )
            assert ob.status_code == 200
            prof_out = c.get("/api/profile").json()
            assert prof_out["total_semesters"] == 8
            sem_list = c.get("/api/semesters").json()
            sem3 = [s for s in sem_list if s["name"] == "Semester 3"][0]
            assert sem3["start_date"] == "2026-08-03"
            assert sem3["end_date"] == "2026-08-21"
            assert sem3["regulation_version_id"] is not None

            # Create second subject WITH custom attendance_target_override = 85%
            subjs = c.get(f"/api/subjects?semester_id={sem3['id']}").json()
            s_sig = subjs[0]
            s_lab = c.post(
                "/api/subjects",
                json={
                    "semester_id": sem3["id"],
                    "name": "DSP Lab",
                    "code": "EC302L",
                    "credits": 1.5,
                    "attendance_target_override": 85.0,
                },
            ).json()
            assert s_lab["attendance_target_override"] == 85.0

            # Log 4 present, 1 absent on BOTH (80%): EC301 (75%) safe_to_miss=0, EC302L (85%) at_risk needing 2 in a row!
            for idx in range(4):
                d = f"2026-08-0{idx + 3}"
                c.post("/api/attendance", json={"subject_id": s_sig["id"], "date": d, "status": "present"})
                c.post("/api/attendance", json={"subject_id": s_lab["id"], "date": d, "status": "present"})
            c.post("/api/attendance", json={"subject_id": s_sig["id"], "date": "2026-08-08", "status": "absent"})
            c.post("/api/attendance", json={"subject_id": s_lab["id"], "date": "2026-08-08", "status": "absent"})

            att_summary = c.get(f"/api/attendance/summary?semester_id={sem3['id']}").json()
            by_code = {s["subject_code"]: s for s in att_summary["subjects"]}
            assert by_code["EC301"]["percentage"] == 80.0
            assert by_code["EC301"]["is_warning"] is False
            assert by_code["EC302L"]["percentage"] == 80.0
            assert by_code["EC302L"]["is_warning"] is True
            assert by_code["EC302L"]["is_custom_threshold"] is True
            assert by_code["EC302L"]["classes_needed_to_recover"] == 2  # (4+2)/(5+2) = 6/7 = 85.7%

            # Excused policy switch updates computed rate cleanly
            assert c.post("/api/attendance", json={"subject_id": s_sig["id"], "date": "2026-08-09", "status": "excused"}).status_code == 201
            c.post("/api/settings", json={"attendance_excused_policy": "count_as_attended"})
            att_exc = c.get(f"/api/attendance/summary?semester_id={sem3['id']}").json()
            assert att_exc["excused_policy"] == "count_as_attended"
            sig_exc = [s for s in att_exc["subjects"] if s["subject_code"] == "EC301"][0]
            assert sig_exc["total_eligible"] == 6  # 4 present + 1 excused + 1 absent

            # Attendance simulator stays strictly non-destructive
            sim = c.post(
                "/api/attendance/simulate",
                json={"subject_id": s_lab["id"], "additional_present": 2, "additional_absent": 0},
            ).json()
            assert sim["is_simulation"] is True
            assert sim["simulated_percentage"] == 85.7
            assert sim["is_below_threshold"] is False
            assert len(c.get(f"/api/attendance?subject_id={s_lab['id']}").json()) == 5

            # 2. Unified Calendar Feed + Timetable Bounded Recurrence + Deduplication + Holidays
            # Weekly session Monday 09:00-10:00 (2026-08-03, 2026-08-10, 2026-08-17)
            c.post(
                "/api/sessions",
                json={"subject_id": s_sig["id"], "day_of_week": 0, "start_time": "09:00", "end_time": "10:00", "session_type": "Lecture"},
            )
            # Exam + linked InternalAssessment on 2026-08-12 -> MUST deduplicate! Plus unlinked InternalAssessment on 2026-08-14!
            ex = c.post(
                "/api/exams",
                json={"subject_id": s_sig["id"], "title": "Midterm 1", "exam_date": "2026-08-12", "start_time": "10:00"},
            ).json()
            c.post(
                "/api/performance/assessments",
                json={"subject_id": s_sig["id"], "exam_id": ex["id"], "title": "Midterm 1", "assessment_date": "2026-08-12", "max_marks": 50},
            )
            c.post(
                "/api/performance/assessments",
                json={"subject_id": s_sig["id"], "title": "Surprise Quiz", "assessment_date": "2026-08-14", "max_marks": 10},
            )
            c.post(
                "/api/assignments",
                json={"subject_id": s_sig["id"], "title": "Lab Report 1", "due_date": "2026-08-15", "priority": "high"},
            )
            # Holiday on Monday 2026-08-10 -> must cancel 2026-08-10 timetable recurrence!
            hol = c.post(
                "/api/calendar/events",
                json={"semester_id": sem3["id"], "title": "Founders Day Holiday", "event_type": "holiday", "event_date": "2026-08-10"},
            )
            assert hol.status_code == 201

            feed = c.get(f"/api/calendar/feed?semester_id={sem3['id']}&date_from=2026-08-01&date_to=2026-08-31").json()
            assert feed["timetable_recurrence_status"] == "active"
            tt_dates = [it["date"] for it in feed["items"] if it["source"] == "timetable"]
            # Strictly inside [2026-08-03..2026-08-21], Mondays are 03, 10 (holiday!), 17
            assert tt_dates == ["2026-08-03", "2026-08-17"]
            # Exam + linked assessment deduplicated (only exam appears, NOT ia for 2026-08-12; unlinked 2026-08-14 DOES appear)
            ia_dates = [it["date"] for it in feed["items"] if it["source"] == "internal_assessment"]
            assert ia_dates == ["2026-08-14"]
            exam_dates = [it["date"] for it in feed["items"] if it["source"] == "exam"]
            assert exam_dates == ["2026-08-12"]
            # Assignment preserves exact local date string
            assert [it["date"] for it in feed["items"] if it["source"] == "assignment"] == ["2026-08-15"]
            # Semester boundary markers included
            assert sorted([it["date"] for it in feed["items"] if it["source"] == "semester_boundary"]) == ["2026-08-03", "2026-08-21"]

            # Bounded span rejection (>366 days) & invalid order
            assert c.get(f"/api/calendar/feed?semester_id={sem3['id']}&date_from=2026-01-01&date_to=2027-06-01").status_code == 400
            assert c.get(f"/api/calendar/feed?semester_id={sem3['id']}&date_from=2026-08-20&date_to=2026-08-10").status_code == 400

            # Missing semester dates guard: new semester with timetable session but NO dates -> dates_required, zero recurring classes emitted!
            sem4 = c.post("/api/semesters", json={"name": "Semester 4", "semester_number": 4, "set_as_current": False}).json()
            s4 = c.post("/api/subjects", json={"semester_id": sem4["id"], "name": "OS", "code": "CS402"}).json()
            c.post("/api/sessions", json={"subject_id": s4["id"], "day_of_week": 1, "start_time": "11:00", "end_time": "12:00"})
            feed4 = c.get(f"/api/calendar/feed?semester_id={sem4['id']}&date_from=2026-08-01&date_to=2026-08-31").json()
            assert feed4["timetable_recurrence_status"] == "dates_required"
            assert [it for it in feed4["items"] if it["source"] == "timetable"] == []

            # Search includes CalendarEvent across semesters
            search_cal = c.get("/api/search?q=Founders&all_semesters=true").json()
            assert any(r["entity_type"] == "calendar_event" and r["url"] == "/calendar" for r in search_cal["results"])

            # Cross-semester subject assignment rejected (400)
            assert c.post(
                "/api/calendar/events",
                json={"semester_id": sem4["id"], "subject_id": s_sig["id"], "title": "Invalid Subject Link", "event_date": "2026-08-18"},
            ).status_code == 400

            # Archived semester blocks CalendarEvent create/delete (403)
            c.post(f"/api/semesters/{sem3['id']}/archive")
            assert c.post(
                "/api/calendar/events",
                json={"semester_id": sem3["id"], "title": "Blocked Event", "event_date": "2026-08-19"},
            ).status_code == 403
            assert c.delete(f"/api/calendar/events/{hol.json()['id']}").status_code == 403

            # Backup & restore preserves CalendarEvent and attendance_target_override
            exported = c.get("/api/export").json()
            assert len(exported["calendar_events"]) == 1
            c.post("/api/profile/reset", json={"confirm": True})
            assert c.post("/api/import", json=exported).status_code == 200
            restored_sems = c.get("/api/semesters").json()
            restored_s3 = [s for s in restored_sems if s["name"] == "Semester 3"][0]
            assert len(c.get(f"/api/calendar/events?semester_id={restored_s3['id']}").json()) == 1
            restored_lab = [s for s in c.get(f"/api/subjects?semester_id={restored_s3['id']}").json() if s["code"] == "EC302L"][0]
            assert restored_lab["attendance_target_override"] == 85.0

        # CSRF check on Phase 4 endpoints
        with TestClient(app) as unauth_c:
            assert unauth_c.post("/api/calendar/events", json={"title": "NoCsrf", "event_date": "2026-08-19"}).status_code == 403
            assert unauth_c.post("/api/attendance/simulate", json={"additional_present": 1}).status_code == 403
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
