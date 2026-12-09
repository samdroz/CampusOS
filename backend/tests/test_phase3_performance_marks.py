import json
import sqlite3
import subprocess
import sys
import time
from decimal import Decimal
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.services.migration_service import (
    CURRENT_SCHEMA_VERSION,
    MIGRATION_CHECKSUM_001,
    MIGRATION_CHECKSUM_002,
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


def _create_phase2_v2_db_with_historical_gpa(db_path: Path) -> None:
    """Creates a genuine schema_version=2 DB containing historical Semester.official_gpa & official_credits."""
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys=ON")
    ts = "2026-03-01 10:00:00"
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

        CREATE TABLE academic_regulation_profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name VARCHAR(120) NOT NULL,
            code VARCHAR(40),
            institution VARCHAR(200),
            university VARCHAR(200),
            degree VARCHAR(100),
            programme VARCHAR(150),
            department VARCHAR(150),
            regulation_year VARCHAR(20),
            mode VARCHAR(20) NOT NULL DEFAULT 'basic',
            description TEXT,
            is_archived BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        CREATE TABLE academic_regulation_versions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            profile_id INTEGER NOT NULL REFERENCES academic_regulation_profiles(id) ON DELETE CASCADE,
            version_number INTEGER NOT NULL,
            version_label VARCHAR(60),
            is_locked BOOLEAN NOT NULL DEFAULT 0,
            rules_json TEXT NOT NULL,
            notes TEXT,
            created_at DATETIME NOT NULL,
            CONSTRAINT uq_reg_profile_version UNIQUE (profile_id, version_number)
        );
        CREATE TABLE semesters (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name VARCHAR(120) NOT NULL,
            semester_number INTEGER,
            academic_year VARCHAR(30),
            start_date VARCHAR(20),
            end_date VARCHAR(20),
            status VARCHAR(20) NOT NULL DEFAULT 'active',
            is_current BOOLEAN NOT NULL DEFAULT 0,
            is_legacy_migrated BOOLEAN NOT NULL DEFAULT 0,
            is_historical_only BOOLEAN NOT NULL DEFAULT 0,
            official_gpa FLOAT,
            official_credits FLOAT,
            regulation_version_id INTEGER REFERENCES academic_regulation_versions(id) ON DELETE RESTRICT,
            notes TEXT,
            archived_at DATETIME,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        CREATE UNIQUE INDEX uq_semesters_single_current ON semesters(is_current) WHERE is_current = 1;
        INSERT INTO semesters (id, name, semester_number, status, is_current, is_historical_only, official_gpa, official_credits, created_at, updated_at)
        VALUES (1, 'Semester 1 (Historical)', 1, 'archived', 0, 1, 8.75, 22.5, '{ts}', '{ts}'),
               (2, 'Semester 2 (Active)', 2, 'active', 1, 0, NULL, NULL, '{ts}', '{ts}');

        CREATE TABLE subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
            name VARCHAR(120) NOT NULL,
            code VARCHAR(30) NOT NULL,
            description TEXT,
            color VARCHAR(20) NOT NULL DEFAULT '#6366F1',
            instructor VARCHAR(120),
            credits FLOAT NOT NULL DEFAULT 3.0,
            category VARCHAR(60) NOT NULL DEFAULT 'theory',
            rule_override_json TEXT,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            CONSTRAINT uq_subject_semester_code UNIQUE (semester_id, code)
        );
        INSERT INTO subjects (id, semester_id, name, code, credits, created_at, updated_at)
        VALUES (10, 2, 'Algorithms', 'CS201', 4.0, '{ts}', '{ts}');

        CREATE TABLE class_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, day_of_week INTEGER NOT NULL, start_time VARCHAR(10) NOT NULL, end_time VARCHAR(10) NOT NULL, room VARCHAR(50), instructor VARCHAR(120), session_type VARCHAR(50) NOT NULL DEFAULT 'Lecture');
        CREATE TABLE assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, description TEXT, due_date VARCHAR(30) NOT NULL, priority VARCHAR(20) NOT NULL DEFAULT 'medium', status VARCHAR(20) NOT NULL DEFAULT 'todo', completed_at DATETIME, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, exam_date VARCHAR(20) NOT NULL, start_time VARCHAR(10) NOT NULL, end_time VARCHAR(10), location VARCHAR(100), weight FLOAT, notes TEXT, created_at DATETIME NOT NULL);
        CREATE TABLE attendance_records (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, date VARCHAR(20) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'present', session_name VARCHAR(80) NOT NULL DEFAULT 'Regular Class', notes TEXT, created_at DATETIME NOT NULL, CONSTRAINT uq_subject_date_session UNIQUE (subject_id, date, session_name));
        CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE, subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(255) NOT NULL, content TEXT NOT NULL, tags VARCHAR(255), is_pinned BOOLEAN NOT NULL DEFAULT 0, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE settings (key VARCHAR(50) PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE student_profile (id INTEGER PRIMARY KEY, full_name VARCHAR(120) NOT NULL, attendance_target FLOAT NOT NULL DEFAULT 75.0, onboarding_completed BOOLEAN NOT NULL DEFAULT 1, total_semesters INTEGER, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        INSERT INTO student_profile (id, full_name, attendance_target, onboarding_completed, created_at, updated_at) VALUES (1, 'Meera Iyer', 75.0, 1, '{ts}', '{ts}');
        """
    )
    conn.commit()
    conn.close()


def test_migration_003_consolidates_historical_gpa_and_removes_competing_columns(tmp_path):
    db_path = tmp_path / "phase2_to_phase3.db"
    _create_phase2_v2_db_with_historical_gpa(db_path)

    eng = _make_engine(db_path)
    try:
        res = ensure_database_migrated(eng)
        assert res["action"] == "migrated"
        assert res["version"] == CURRENT_SCHEMA_VERSION

        conn = sqlite3.connect(str(db_path))
        try:
            sem_cols = {r[1] for r in conn.execute("PRAGMA table_info(semesters)").fetchall()}
            assert "official_gpa" not in sem_cols
            assert "official_credits" not in sem_cols

            recs = conn.execute(
                "SELECT semester_id, official_gpa, official_earned_credits, is_official_confirmed, is_historical_rounded FROM semester_academic_records ORDER BY semester_id"
            ).fetchall()
            assert recs == [(1, 8.75, 22.5, 1, 1)]
            assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        finally:
            conn.close()

        # Idempotent re-run
        assert ensure_database_migrated(eng)["action"] == "up_to_date"
    finally:
        eng.dispose()


def test_phase3_gpa_cgpa_attempts_fractional_credits_and_mixed_scale_protection(tmp_path):
    db_path = tmp_path / "perf_gpa.db"
    eng = _make_engine(db_path)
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
        headers = {"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}
        with TestClient(app, headers=headers) as c:
            # Create two regulation versions on 10.0 scale (with best_attempt repeat policy)
            reg_10 = c.post(
                "/api/regulations",
                json={
                    "name": "10-Point Scheme",
                    "mode": "advanced",
                    "rules": {
                        "mode": "advanced",
                        "repeated_subject_policy": "best_attempt",
                        "failed_subject_policy": "include_zero",
                        "graduation_credits_required": 20.0,
                        "precision": {"decimal_places": 2, "rounding_mode": "half_up"},
                        "grading_scale": {
                            "scale_type": "points",
                            "max_scale": 10.0,
                            "missing_grade_policy": "exclude",
                            "grade_mappings": [
                                {"letter": "O", "grade_point": 10.0, "min_percentage": 90, "max_percentage": 100, "is_passing": True, "counts_in_gpa": True, "is_pass_fail": False},
                                {"letter": "A", "grade_point": 8.0, "min_percentage": 70, "max_percentage": 79.99, "is_passing": True, "counts_in_gpa": True, "is_pass_fail": False},
                                {"letter": "U", "grade_point": 0.0, "min_percentage": 0, "max_percentage": 49.99, "is_passing": False, "counts_in_gpa": True, "is_pass_fail": False},
                            ],
                        },
                    },
                },
            ).json()
            ver10_id = reg_10["versions"][0]["id"]

            # Semester 1 (Historical GPA 8.00 over 10.0 credits -> 80.0 points)
            sem1 = c.post(
                "/api/semesters",
                json={
                    "name": "Semester 1",
                    "semester_number": 1,
                    "is_historical_only": True,
                    "official_gpa": 8.0,
                    "official_credits": 10.0,
                    "regulation_version_id": ver10_id,
                    "set_as_current": False,
                },
            ).json()

            # Semester 2 (Active, detailed subject results with fractional credits & repeat attempt)
            sem2 = c.post(
                "/api/semesters",
                json={
                    "name": "Semester 2",
                    "semester_number": 2,
                    "regulation_version_id": ver10_id,
                    "set_as_current": True,
                },
            ).json()

            s_math = c.post("/api/subjects", json={"semester_id": sem2["id"], "name": "Discrete Math", "code": "MA201", "credits": 3.5}).json()
            s_lab = c.post("/api/subjects", json={"semester_id": sem2["id"], "name": "Circuits Lab", "code": "EC202L", "credits": 1.375}).json()
            s_zero = c.post("/api/subjects", json={"semester_id": sem2["id"], "name": "Yoga", "code": "NC201", "credits": 0.0}).json()

            # MA201: Attempt 1 failed U (0 pt), Attempt 2 passed A (8 pt) -> best_attempt selects 8 pt, earned credits counted ONCE (3.5)
            r_fail = c.post(
                "/api/performance/results",
                json={"semester_id": sem2["id"], "subject_id": s_math["id"], "attempt_type": "regular", "grade_letter": "U", "is_passed": False, "result_status": "failed", "is_official": True},
            ).json()
            assert r_fail["attempt_number"] == 1
            r_pass = c.post(
                "/api/performance/results",
                json={"semester_id": sem2["id"], "subject_id": s_math["id"], "attempt_type": "arrear", "linked_previous_result_id": r_fail["id"], "grade_letter": "A", "is_passed": True, "result_status": "passed", "is_official": True},
            ).json()
            assert r_pass["attempt_number"] == 2

            # EC202L: Passed O (10 pt, 1.375 credits)
            c.post(
                "/api/performance/results",
                json={"semester_id": sem2["id"], "subject_id": s_lab["id"], "attempt_type": "regular", "grade_letter": "O", "is_passed": True, "result_status": "passed"},
            )
            # Zero-credit subject ignored from GPA denominator
            c.post(
                "/api/performance/results",
                json={"semester_id": sem2["id"], "subject_id": s_zero["id"], "attempt_type": "regular", "grade_letter": "O", "is_passed": True, "result_status": "passed"},
            )

            # Record separate manual official GPA on Sem 2 -> must NOT be overwritten by calculated results!
            c.put(
                f"/api/performance/semesters/{sem2['id']}/record",
                json={"official_gpa": 8.45, "official_earned_credits": 4.875, "is_official_confirmed": True},
            )

            summ = c.get(f"/api/performance/semesters/{sem2['id']}/summary").json()
            # Independent hand calculation:
            # Sem 2: (3.5 * 8 + 1.375 * 10) / (3.5 + 1.375) = (28 + 13.75) / 4.875 = 41.75 / 4.875 = 8.5641025... -> 8.56
            assert summ["calculated_gpa"] == 8.56
            assert summ["earned_credits"] == 4.875
            # Official stays untouched at 8.45!
            assert summ["official_gpa"] == 8.45
            # Cumulative CGPA (NOT unweighted avg of 8.0 and 8.56 = 8.28!):
            # Exact weighted: (10*8.0 + 41.75) / (10 + 4.875) = 121.75 / 14.875 = 8.1848739... -> 8.18
            # Marked approximate_historical because Sem 1 used historical rounded official GPA
            assert summ["calculated_cgpa"] == 8.18
            assert summ["cumulative_is_approximate"] is True
            assert summ["cumulative_source_label"] == "approximate_historical"
            # Degree completion: (10 + 4.875) / 20.0 * 100 = 74.375 -> 74.38%
            assert summ["degree_completion_percentage"] == 74.38

            # Target GPA simulator does NOT alter actual results!
            sim_ok = c.post(
                "/api/performance/predict/gpa-target",
                json={
                    "semester_id": sem2["id"],
                    "hypothetical_courses": [{"code": "SIM1", "name": "Next", "credits": 4.0, "grade_point": 9.0}],
                    "target_cgpa": 8.5,
                    "future_credits": 10.0,
                },
            ).json()
            assert sim_ok["is_simulation"] is True
            assert sim_ok["target_achievable"] is True
            # Impossible CGPA target (> 10.0 scale) detected accurately
            sim_imp = c.post(
                "/api/performance/predict/gpa-target",
                json={"semester_id": sem2["id"], "hypothetical_courses": [], "target_cgpa": 9.9, "future_credits": 5.0},
            ).json()
            assert sim_imp["feasibility_status"] == "mathematically_impossible"
            assert sim_imp["target_achievable"] is False

            # Semester 3 using incompatible 4.0 scale -> cumulative CGPA refuses mixed scales cleanly!
            reg_4 = c.post(
                "/api/regulations",
                json={"name": "4-Point", "mode": "advanced", "rules": {"mode": "advanced", "grading_scale": {"scale_type": "points", "max_scale": 4.0, "grade_mappings": []}}},
            ).json()
            sem3 = c.post("/api/semesters", json={"name": "Semester 3", "semester_number": 3, "regulation_version_id": reg_4["versions"][0]["id"]}).json()
            summ3 = c.get(f"/api/performance/semesters/{sem3['id']}/summary").json()
            assert summ3["cumulative_source_label"] == "mixed_incompatible"
            assert summ3["calculated_cgpa"] is None

            # Cross-semester & archived restrictions
            assert c.post(f"/api/semesters/{sem1['id']}/archive").status_code == 200
            assert c.put(f"/api/performance/semesters/{sem1['id']}/record", json={"official_gpa": 9.0}).status_code == 403
            assert c.post("/api/performance/results", json={"semester_id": sem3["id"], "subject_id": s_math["id"]}).status_code == 400
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_phase3_internal_marks_predictor_basic_mode_and_backup_restore(tmp_path):
    db_path = tmp_path / "marks_pred.db"
    eng = _make_engine(db_path)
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
        headers = {"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}
        with TestClient(app, headers=headers) as c:
            # 1. Basic mode without any regulation profile configured
            sem = c.post("/api/semesters", json={"name": "Basic Term", "semester_number": 1}).json()
            subj = c.post("/api/subjects", json={"semester_id": sem["id"], "name": "OS", "code": "CS301", "credits": 3.25}).json()
            ex = c.post("/api/exams", json={"subject_id": subj["id"], "title": "Model 1", "exam_date": "2026-04-10", "start_time": "09:00"}).json()

            # Record graded, missing/upcoming (obtained=None -> must NOT become 0!), absent, excused
            c.post("/api/performance/assessments", json={"subject_id": subj["id"], "exam_id": ex["id"], "title": "Model 1", "category": "model_exam", "max_marks": 50, "obtained_marks": 20, "status": "graded"})
            c.post("/api/performance/assessments", json={"subject_id": subj["id"], "title": "Model 2", "category": "model_exam", "max_marks": 50, "obtained_marks": None, "status": "upcoming"})
            c.post("/api/performance/assessments", json={"subject_id": subj["id"], "title": "Quiz 1", "category": "quiz", "max_marks": 20, "obtained_marks": 0, "status": "absent"})
            c.post("/api/performance/assessments", json={"subject_id": subj["id"], "title": "Seminar", "category": "presentation", "max_marks": 10, "status": "cancelled"})

            bks = c.get(f"/api/performance/semesters/{sem['id']}/internal-breakdowns").json()
            assert len(bks) == 1
            bk = bks[0]
            # 20/50 = 40.0% (upcoming missing & absent=exclude & cancelled MUST NOT pull it down to 0!)
            assert bk["calculated_internal_percentage"] == 40.0
            assert bk["missing_count"] == 1
            assert bk["absent_count"] == 1
            assert bk["excused_cancelled_count"] == 1
            assert bk["status_label"] == "partial"

            # Impossible target detection: default 40% int / 60% ext, current int 40%, max achievable int with 100% remaining = 70%
            # For target 90% overall with 40% int & 60% ext -> needs (90 - 40*0.4)/0.6 = 123.33% external (>100%)!
            pred_imp = c.post(
                "/api/performance/predict/exam",
                json={"subject_id": subj["id"], "target_overall_percentage": 90.0},
            ).json()
            assert pred_imp["feasibility_status"] == "mathematically_impossible"
            assert pred_imp["target_feasible"] is False
            assert pred_imp["required_external_percentage"] == 123.33
            # Feasible target: 60% overall -> (60 - 16)/0.6 = 73.33% external
            pred_ok = c.post(
                "/api/performance/predict/exam",
                json={"subject_id": subj["id"], "target_overall_percentage": 60.0},
            ).json()
            assert pred_ok["feasibility_status"] == "feasible"
            assert pred_ok["required_external_percentage"] == 73.33

            # Backup & restore preserves all Phase 3 tables and fractional 3.25 credits
            exported = c.get("/api/export").json()
            assert len(exported["internal_assessments"]) == 4
            c.post("/api/profile/reset", json={"confirm": True})
            assert c.post("/api/import", json=exported).status_code == 200
            restored_sem = c.get("/api/semesters").json()[0]
            assert len(c.get(f"/api/performance/assessments?semester_id={restored_sem['id']}").json()) == 4
            assert c.get(f"/api/subjects?semester_id={restored_sem['id']}").json()[0]["credits"] == 3.25

        # CSRF check on Phase 3 endpoints
        with TestClient(app) as unauth_c:
            assert unauth_c.put(f"/api/performance/semesters/{sem['id']}/record", json={"official_gpa": 8.0}).status_code == 403
            assert unauth_c.post("/api/performance/predict/exam", json={"subject_id": subj["id"]}).status_code == 403
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


@pytest.mark.parametrize(
    "strategy,override_extra,assessments_spec,expected_pct,expected_label",
    [
        # 1. weighted_average: (40/50 * 0.25 + 15/20 * 0.75) / 1.0 = (0.20 + 0.5625) * 100 = 76.25%
        (
            "weighted_average",
            {},
            [
                {"title": "T1", "max_marks": 50, "obtained_marks": 40, "weight": 0.25, "status": "graded"},
                {"title": "T2", "max_marks": 20, "obtained_marks": 15, "weight": 0.75, "status": "graded"},
            ],
            76.25,
            "complete",
        ),
        # 2. simple_average: (80% + 60%) / 2 = 70.0%
        (
            "simple_average",
            {},
            [
                {"title": "T1", "max_marks": 50, "obtained_marks": 40, "status": "graded"},
                {"title": "T2", "max_marks": 100, "obtained_marks": 60, "status": "graded"},
            ],
            70.0,
            "complete",
        ),
        # 3. best_n (best 2 of 3): 90% and 80% -> avg 85.0%
        (
            "best_n",
            {"best_n_count": 2},
            [
                {"title": "Q1", "max_marks": 10, "obtained_marks": 5, "status": "graded"},
                {"title": "Q2", "max_marks": 10, "obtained_marks": 9, "status": "graded"},
                {"title": "Q3", "max_marks": 10, "obtained_marks": 8, "status": "graded"},
            ],
            85.0,
            "complete",
        ),
        # 4. sum_applicable: (18 + 27) / (25 + 35) = 45 / 60 = 75.0%
        (
            "sum_applicable",
            {},
            [
                {"title": "A1", "max_marks": 25, "obtained_marks": 18, "status": "graded"},
                {"title": "A2", "max_marks": 35, "obtained_marks": 27, "status": "graded"},
            ],
            75.0,
            "complete",
        ),
        # 5. normalized: 30/50 -> normalized to 25 => 15.0
        (
            "normalized",
            {"normalize_to": 25.0},
            [
                {"title": "M1", "max_marks": 50, "obtained_marks": 30, "status": "graded"},
            ],
            15.0,
            "complete",
        ),
        # 6. direct: single direct assessment 17/20 => 85.0%, "complete"
        (
            "direct",
            {},
            [
                {"title": "Jury", "max_marks": 20, "obtained_marks": 17, "status": "graded"},
            ],
            85.0,
            "complete",
        ),
        # 7. threshold: avg 65% >= threshold 60% -> 100.0% pass threshold
        (
            "threshold",
            {"threshold_min_percentage": 60.0},
            [
                {"title": "Lab1", "max_marks": 20, "obtained_marks": 13, "status": "graded"},
            ],
            100.0,
            "complete",
        ),
        # 8. completion: 2 graded out of 3 applicable (1 upcoming) -> 66.67%
        (
            "completion",
            {},
            [
                {"title": "W1", "max_marks": 10, "obtained_marks": 8, "status": "graded"},
                {"title": "W2", "max_marks": 10, "obtained_marks": 9, "status": "graded"},
                {"title": "W3", "max_marks": 10, "obtained_marks": None, "status": "upcoming"},
            ],
            66.67,
            "partial",
        ),
        # 9. manual: aggregation bypassed when no manual official internal -> None, "complete"
        (
            "manual",
            {},
            [
                {"title": "M", "max_marks": 50, "obtained_marks": 45, "status": "graded"},
            ],
            None,
            "complete",
        ),
    ],
)
def test_phase3_closure_all_nine_strategies_end_to_end(
    tmp_path, strategy, override_extra, assessments_spec, expected_pct, expected_label
):
    db_file = tmp_path / f"strat_{strategy}.db"
    _create_phase2_v2_db_with_historical_gpa(db_file)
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
            prof_res = c.post(
                "/api/regulations",
                json={"name": "Strat Rules", "mode": "advanced", "rules": {"mode": "advanced"}},
            )
            assert prof_res.status_code == 201, prof_res.text
            prof = prof_res.json()
            sem = c.post(
                "/api/semesters",
                json={"name": "Strat Sem", "academic_year": "2026", "term_number": 2, "regulation_version_id": prof["versions"][0]["id"]},
            ).json()
            override = {"assessment_strategy": strategy, **override_extra}
            subj = c.post(
                "/api/subjects",
                json={"semester_id": sem["id"], "name": f"Subj {strategy}", "code": "ST101", "credits": 2.5, "rule_override": override},
            ).json()
            for item in assessments_spec:
                c.post("/api/performance/assessments", json={"subject_id": subj["id"], "category": "quiz", **item})
            bks = c.get(f"/api/performance/semesters/{sem['id']}/internal-breakdowns").json()
            assert len(bks) == 1
            assert bks[0]["strategy_used"] == strategy
            assert bks[0]["calculated_internal_percentage"] == expected_pct
            assert bks[0]["status_label"] == expected_label
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


@pytest.mark.parametrize(
    "rounding_mode,val_a,val_b,expected_a,expected_b",
    [
        # Independently verified against exact midpoint 8.125 and 8.135 -> 2 decimal places
        ("half_up", 8.125, 8.135, 8.13, 8.14),
        ("half_even", 8.125, 8.135, 8.12, 8.14),
        ("truncate", 8.129, 8.139, 8.12, 8.13),
        ("ceiling", 8.121, 8.131, 8.13, 8.14),
        ("floor", 8.129, 8.131, 8.12, 8.13),
    ],
)
def test_phase3_closure_rounding_boundaries_and_precision(rounding_mode, val_a, val_b, expected_a, expected_b):
    from backend.app.schemas.regulations import PrecisionConfig
    from backend.app.services.calculators.academic_rules import round_decimal, round_credits, to_decimal

    prec = PrecisionConfig(decimal_places=2, rounding_mode=rounding_mode)
    assert float(round_decimal(to_decimal(val_a), prec)) == expected_a
    assert float(round_decimal(to_decimal(val_b), prec)) == expected_b
    # Credit precision must stay at 3 decimal places without 2-decimal rounding loss
    assert round_credits(Decimal("1.375") + Decimal("3.500")) == 4.875


def test_phase3_closure_external_override_missing_vs_zero_and_cross_semester_isolation(tmp_path):
    db_file = tmp_path / "p3_closure_rules.db"
    _create_phase2_v2_db_with_historical_gpa(db_file)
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
                "grading_scale": {"scale_type": "points", "max_scale": 10.0, "grade_mappings": [], "missing_grade_policy": "exclude"},
                "gpa_strategy": "credit_weighted",
                "cgpa_strategy": "cumulative_credit_weighted",
                "precision": {"decimal_places": 2, "rounding_mode": "half_up"},
                "failed_subject_policy": "include_zero",
                "repeated_subject_policy": "best_attempt",
                "passing_requirements": {
                    "min_overall_percentage": 40.0,
                    "min_internal_percentage": 40.0,
                    "min_external_percentage": 50.0,
                    "require_separate_pass": True,
                },
                "assessment_ratio": {"internal_weight": 40, "external_weight": 60},
            }
            prof = c.post("/api/regulations", json={"name": "Strict Ext", "mode": "advanced", "rules": rules}).json()
            ver_id = prof["versions"][0]["id"]
            sem2 = c.post("/api/semesters", json={"name": "Sem 2", "academic_year": "2026", "term_number": 2, "regulation_version_id": ver_id}).json()
            sem3 = c.post("/api/semesters", json={"name": "Sem 3", "academic_year": "2026", "term_number": 3, "regulation_version_id": ver_id}).json()

            # CS201 in Sem 2 has 80% internal (32/40), CS201 in Sem 3 is a DIFFERENT course unless explicitly linked
            s2 = c.post("/api/subjects", json={"semester_id": sem2["id"], "name": "Course S2", "code": "CS201", "credits": 3.0}).json()
            s3 = c.post("/api/subjects", json={"semester_id": sem3["id"], "name": "Course S3", "code": "CS201", "credits": 3.0}).json()
            c.post("/api/performance/assessments", json={"subject_id": s2["id"], "title": "Int", "max_marks": 50, "obtained_marks": 40, "status": "graded"})

            # Math overall target 46%: (46 - 80*0.4)/0.6 = 23.33% external, BUT min_external_percentage=50% must override -> 50.0%!
            pred_ext = c.post("/api/performance/predict/exam", json={"subject_id": s2["id"], "target_overall_percentage": 46.0}).json()
            assert pred_ext["required_external_percentage"] == 50.0
            assert pred_ext["target_feasible"] is True

            # Actual 0.0 internal vs missing internal: create subject with 0/50 graded -> fails separate internal pass (0 < 40%)
            s_zero = c.post("/api/subjects", json={"semester_id": sem2["id"], "name": "Zero Internal", "code": "Z101", "credits": 2.0}).json()
            c.post("/api/performance/assessments", json={"subject_id": s_zero["id"], "title": "Quiz", "max_marks": 50, "obtained_marks": 0, "status": "graded"})
            bk_zero = [b for b in c.get(f"/api/performance/semesters/{sem2['id']}/internal-breakdowns").json() if b["subject_id"] == s_zero["id"]][0]
            assert bk_zero["calculated_internal_percentage"] == 0.0
            assert bk_zero["status_label"] == "complete"

            # Record results on Sem 3 and Sem 4 with identical code CS201 but NO canonical_course_key -> MUST NOT auto-deduplicate
            # Fixture Sem 1 (id=1) already holds official_gpa=8.75, official_earned_credits=22.5
            assert c.post(
                "/api/performance/results",
                json={"semester_id": sem2["id"], "subject_id": s2["id"], "grade_point": 8.0, "is_passed": True, "result_status": "passed"},
            ).status_code == 201
            assert c.post(
                "/api/performance/results",
                json={"semester_id": sem3["id"], "subject_id": s3["id"], "grade_point": 6.0, "is_passed": True, "result_status": "passed"},
            ).status_code == 201
            summary = c.get(f"/api/performance/semesters/{sem3['id']}/summary").json()
            assert summary["cumulative_earned_credits"] == 28.5  # 22.5 (Sem 1) + 3.0 + 3.0 separate, NOT deduplicated

            # Historical GPA approximation:
            # (8.75 * 22.5 + 8.0 * 3.0 + 6.0 * 3.0) / 28.5 = 238.875 / 28.5 = 8.3815789... -> 8.38 (half_up)
            assert summary["calculated_cgpa"] == 8.38
            assert summary["cumulative_is_approximate"] is True

            # Archived semester write rejection (403)
            c.post(f"/api/semesters/{sem2['id']}/archive")
            assert c.post("/api/performance/results", json={"semester_id": sem2["id"], "subject_id": s2["id"], "grade_point": 10.0}).status_code == 403
            assert c.post("/api/performance/assessments", json={"subject_id": s2["id"], "title": "Late", "max_marks": 10}).status_code == 403
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_phase3_closure_abrupt_kill_migration_003_recovery(tmp_path):
    db_kill = tmp_path / "kill_003.db"
    _create_phase2_v2_db_with_historical_gpa(db_kill)
    marker = tmp_path / "m003.marker"

    worker_code = """
import sys, time
from pathlib import Path
from sqlalchemy import create_engine
from backend.app.services.migration_service import ensure_database_migrated

db_path = Path(sys.argv[1])
marker = Path(sys.argv[2])
eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
def hook(stage):
    if stage == "before_record_version_3":
        marker.write_text("LOCKED", encoding="utf-8")
        time.sleep(10)
ensure_database_migrated(eng, pre_step_hook=hook)
"""
    proc = subprocess.Popen([sys.executable, "-c", worker_code, str(db_kill), str(marker)])
    try:
        deadline = time.monotonic() + 8.0
        while not marker.exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert marker.exists(), "Worker subprocess did not reach migration 003 lock point"
        proc.kill()
        proc.wait(timeout=5)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    eng_rec = _make_engine(db_kill)
    try:
        applied = ensure_database_migrated(eng_rec)
        assert applied["version"] == CURRENT_SCHEMA_VERSION
        conn = sqlite3.connect(str(db_kill))
        recs = conn.execute("SELECT official_gpa, official_earned_credits, is_historical_rounded FROM semester_academic_records").fetchall()
        conn.close()
        assert len(recs) == 1
        assert recs[0][0] == 8.75
        assert recs[0][1] == 22.5
        assert recs[0][2] == 1
    finally:
        eng_rec.dispose()
