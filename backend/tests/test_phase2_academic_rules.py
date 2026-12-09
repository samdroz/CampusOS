import json
import sqlite3
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.schemas.regulations import (
    ACADEMIC_PROFILE_SCHEMA_VERSION,
    AcademicRulesConfig,
    CourseCategoryRule,
    GpaPreviewRequest,
    GpaSubjectEntry,
    GradeMappingRule,
    GradingScaleConfig,
    PassingRequirementsConfig,
    PrecisionConfig,
)
from backend.app.services.calculators.academic_rules import (
    AssessmentComponentScore,
    aggregate_assessments,
    calculate_semester_gpa,
    evaluate_passing_status,
)
from backend.app.services.migration_service import (
    CURRENT_SCHEMA_VERSION,
    MIGRATION_CHECKSUM_001,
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


def _create_phase1_v1_db(db_path: Path) -> None:
    """Creates a genuine Phase 1 schema_version=1 SQLite DB with integer credits."""
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys=ON")
    ts = "2026-02-01 09:00:00"
    conn.executescript(
        f"""
        CREATE TABLE schema_migrations (
            version INTEGER PRIMARY KEY,
            name VARCHAR(120) NOT NULL,
            checksum VARCHAR(64) NOT NULL,
            applied_at DATETIME NOT NULL
        );
        INSERT INTO schema_migrations VALUES (1, '001_v1_1_0_academic_lifecycle', '{MIGRATION_CHECKSUM_001}', '{ts}');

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
            notes TEXT,
            archived_at DATETIME,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        CREATE UNIQUE INDEX uq_semesters_single_current ON semesters(is_current) WHERE is_current = 1;
        INSERT INTO semesters (id, name, semester_number, status, is_current, created_at, updated_at)
        VALUES (1, 'Semester 4', 4, 'active', 1, '{ts}', '{ts}');

        CREATE TABLE subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
            name VARCHAR(120) NOT NULL,
            code VARCHAR(30) NOT NULL,
            description TEXT,
            color VARCHAR(20) NOT NULL DEFAULT '#6366F1',
            instructor VARCHAR(120),
            credits INTEGER NOT NULL DEFAULT 3,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            CONSTRAINT uq_subject_semester_code UNIQUE (semester_id, code)
        );
        INSERT INTO subjects (id, semester_id, name, code, credits, created_at, updated_at)
        VALUES (10, 1, 'Operating Systems', 'CS401', 4, '{ts}', '{ts}'),
               (11, 1, 'Systems Lab', 'CS402', 2, '{ts}', '{ts}');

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
            semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
            subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
            title VARCHAR(255) NOT NULL,
            content TEXT NOT NULL,
            tags VARCHAR(255),
            is_pinned BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        CREATE TABLE settings (key VARCHAR(50) PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE student_profile (
            id INTEGER PRIMARY KEY,
            full_name VARCHAR(120) NOT NULL,
            attendance_target FLOAT NOT NULL DEFAULT 75.0,
            onboarding_completed BOOLEAN NOT NULL DEFAULT 1,
            total_semesters INTEGER,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        INSERT INTO student_profile (id, full_name, attendance_target, onboarding_completed, created_at, updated_at)
        VALUES (1, 'Kiran Patel', 75.0, 1, '{ts}', '{ts}');
        """
    )
    conn.commit()
    conn.close()


def test_migration_002_phase1_to_phase2_preserves_integer_credits(tmp_path):
    db_path = tmp_path / "phase1_to_phase2.db"
    _create_phase1_v1_db(db_path)

    eng = _make_engine(db_path)
    try:
        res = ensure_database_migrated(eng)
        assert res["action"] == "migrated"
        assert res["version"] == CURRENT_SCHEMA_VERSION

        conn = sqlite3.connect(str(db_path))
        try:
            rows = conn.execute("SELECT id, code, credits, category FROM subjects ORDER BY id").fetchall()
            assert rows == [(10, "CS401", 4.0, "theory"), (11, "CS402", 2.0, "theory")]
            col_types = {r[1]: r[2].upper() for r in conn.execute("PRAGMA table_info(subjects)").fetchall()}
            assert col_types["credits"] == "FLOAT"
            assert "regulation_version_id" in {r[1] for r in conn.execute("PRAGMA table_info(semesters)").fetchall()}
            assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        finally:
            conn.close()

        # Idempotent second run
        res2 = ensure_database_migrated(eng)
        assert res2["action"] == "up_to_date"
    finally:
        eng.dispose()


def test_deterministic_engine_all_strategies_policies_and_fractional_credits():
    # 1. All 9 Assessment Aggregation Strategies
    comps = [
        AssessmentComponentScore(obtained=18, maximum=20, weight=20, is_applicable=True, is_completed=True),  # 90%
        AssessmentComponentScore(obtained=14, maximum=20, weight=30, is_applicable=True, is_completed=True),  # 70%
        AssessmentComponentScore(obtained=10, maximum=20, weight=50, is_applicable=True, is_completed=False), # 50%
        AssessmentComponentScore(obtained=0, maximum=20, weight=10, is_applicable=False, is_completed=False),
    ]
    assert aggregate_assessments(comps, "simple_average") == 70.0
    assert aggregate_assessments(comps, "weighted_average") == 64.0
    assert aggregate_assessments(comps, "best_n", best_n_count=2) == 80.0
    assert aggregate_assessments(comps, "sum_applicable") == 70.0  # 42/60 = 70%
    assert aggregate_assessments(comps, "normalized", normalize_to=40.0) == 28.0  # 42/60 * 40
    assert aggregate_assessments(comps, "direct") == 90.0
    assert aggregate_assessments(comps, "threshold", threshold_min_percentage=65.0) == 100.0
    assert aggregate_assessments(comps, "threshold", threshold_min_percentage=75.0) == 0.0
    assert aggregate_assessments(comps, "completion") == 66.67  # 2 of 3 applicable completed
    assert aggregate_assessments(comps, "manual", manual_score=83.456) == 83.46

    # 2. GPA / CGPA with fractional credits, zero-credit, pass/fail, attempts, failed & missing policies, rounding
    rules = AcademicRulesConfig(
        mode="advanced",
        grading_scale=GradingScaleConfig(
            scale_type="points",
            max_scale=10.0,
            missing_grade_policy="exclude",
            grade_mappings=[
                GradeMappingRule(letter="O", grade_point=10.0, min_percentage=90, max_percentage=100, is_passing=True),
                GradeMappingRule(letter="A+", grade_point=9.0, min_percentage=80, max_percentage=89.99, is_passing=True),
                GradeMappingRule(letter="A", grade_point=8.0, min_percentage=70, max_percentage=79.99, is_passing=True),
                GradeMappingRule(letter="U", grade_point=0.0, min_percentage=0, max_percentage=49.99, is_passing=False),
                GradeMappingRule(letter="P", grade_point=0.0, counts_in_gpa=False, is_passing=True, is_pass_fail=True),
            ],
        ),
        precision=PrecisionConfig(decimal_places=2, rounding_mode="half_up"),
        repeated_subject_policy="best_attempt",
        failed_subject_policy="include_zero",
        pass_fail_policy="exclude_from_gpa",
        graduation_credits_required=None,  # Deliberately unconfigured -> must NOT fabricate completion %
        course_categories=[
            CourseCategoryRule(
                key="audit",
                label="Audit",
                counts_in_gpa=False,
                is_credit_bearing=False,
                internal_weight=0,
                external_weight=0,
                default_assessment_strategy="completion",
            )
        ],
    )

    preview = calculate_semester_gpa(
        rules,
        GpaPreviewRequest(
            subjects=[
                GpaSubjectEntry(code="MA101", name="Math", credits=3.5, grade_letter="O"),
                GpaSubjectEntry(code="CS102L", name="Lab", credits=1.5, grade_letter="A+"),
                # Repeated course: first failed attempt, second passed A
                GpaSubjectEntry(code="EC101", name="Circuits", credits=2.5, grade_letter="U", attempt_number=1),
                GpaSubjectEntry(code="EC101", name="Circuits", credits=2.5, grade_letter="A", attempt_number=2),
                # Zero-credit & audit excluded cleanly
                GpaSubjectEntry(code="NCC01", name="Sports", credits=0.0, grade_letter="O"),
                GpaSubjectEntry(code="AUD01", name="Ethics", credits=2.0, category="audit", grade_letter="P"),
            ]
        ),
    )
    # Grade points = 3.5*10 + 1.5*9 + 2.5*8 = 35 + 13.5 + 20 = 68.5; credits = 7.5 -> 9.1333 -> 9.13
    assert preview.gpa == 9.13
    assert preview.gpa_credits == 7.5
    assert preview.degree_completion_percentage is None  # NEVER fabricated when graduation_credits_required is None!

    # Rounding mode comparison
    truncate_rules = rules.model_copy(
        update={"precision": PrecisionConfig(decimal_places=2, rounding_mode="ceiling")}
    )
    ceil_res = calculate_semester_gpa(
        truncate_rules,
        GpaPreviewRequest(
            subjects=[
                GpaSubjectEntry(code="MA101", name="Math", credits=3.5, grade_letter="O"),
                GpaSubjectEntry(code="CS102L", name="Lab", credits=1.5, grade_letter="A+"),
                GpaSubjectEntry(code="EC101", name="Circuits", credits=2.5, grade_letter="A"),
            ]
        ),
    )
    assert ceil_res.gpa == 9.14  # ceiling(9.1333...) == 9.14

    # Incomplete block missing grade policy
    block_rules = rules.model_copy(
        update={
            "grading_scale": rules.grading_scale.model_copy(update={"missing_grade_policy": "incomplete_block"})
        }
    )
    blocked = calculate_semester_gpa(
        block_rules,
        GpaPreviewRequest(subjects=[GpaSubjectEntry(code="CS1", name="Incomplete", credits=3.0, is_completed=False)]),
    )
    assert blocked.blocked_incomplete is True
    assert blocked.gpa is None

    # Passing thresholds separate internal/external check
    sep_rules = rules.model_copy(
        update={
            "passing_requirements": PassingRequirementsConfig(
                min_overall_percentage=50.0,
                min_internal_percentage=40.0,
                min_external_percentage=45.0,
                require_separate_pass=True,
            )
        }
    )
    passed, reasons = evaluate_passing_status(sep_rules, overall_percentage=65.0, internal_percentage=80.0, external_percentage=40.0)
    assert passed is False
    assert any("External" in r for r in reasons)


def test_rules_validation_and_versioning_immutability_and_offline_sharing_api(tmp_path):
    db_path = tmp_path / "reg_api.db"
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
            # 1. Create Basic Mode profile (no grade mappings or weightages required)
            basic_res = c.post(
                "/api/regulations",
                json={"name": "Simple GPA Profile", "mode": "basic", "rules": {"mode": "basic"}},
            )
            assert basic_res.status_code == 201
            basic_prof = basic_res.json()
            assert basic_prof["mode"] == "basic"
            assert len(basic_prof["versions"]) == 1

            # 2. Reject invalid Advanced Mode rules (weightage != 100 or duplicate letters)
            bad_weight = c.post(
                "/api/regulations",
                json={
                    "name": "Bad Ratio",
                    "mode": "advanced",
                    "rules": {
                        "mode": "advanced",
                        "assessment_ratio": {"internal_weight": 30, "external_weight": 50},
                    },
                },
            )
            assert bad_weight.status_code == 422

            # 3. Create valid Advanced Mode profile & assign to semester
            adv_res = c.post(
                "/api/regulations",
                json={
                    "name": "Credit Scheme R1",
                    "code": "CS-R1",
                    "institution": "State Technical Institute",
                    "mode": "advanced",
                    "rules": {
                        "mode": "advanced",
                        "graduation_credits_required": 160.0,
                        "grading_scale": {
                            "scale_type": "points",
                            "max_scale": 10.0,
                            "missing_grade_policy": "exclude",
                            "grade_mappings": [
                                {"letter": "S", "grade_point": 10.0, "min_percentage": 90, "max_percentage": 100, "counts_in_gpa": True, "is_passing": True, "is_pass_fail": False},
                                {"letter": "A", "grade_point": 9.0, "min_percentage": 80, "max_percentage": 89.9, "counts_in_gpa": True, "is_passing": True, "is_pass_fail": False},
                            ],
                        },
                    },
                },
            )
            assert adv_res.status_code == 201
            adv_prof = adv_res.json()
            ver1_id = adv_prof["versions"][0]["id"]

            # Create active semester + 3-decimal fractional credit subject (1.375) with rule override
            sem_res = c.post("/api/semesters", json={"name": "Semester 1", "semester_number": 1, "regulation_version_id": ver1_id})
            assert sem_res.status_code == 201
            sem1 = sem_res.json()
            assert sem1["regulation_version_id"] == ver1_id

            # Assigned regulation version is immutable even while assigned semester is still active!
            assert (
                c.put(
                    f"/api/regulations/versions/{ver1_id}",
                    json={"version_label": "v1.1", "rules": adv_prof["versions"][0]["rules"]},
                ).status_code
                == 409
            )

            subj_res = c.post(
                "/api/subjects",
                json={
                    "semester_id": sem1["id"],
                    "name": "Data Structures Lab",
                    "code": "CS105L",
                    "credits": 1.375,
                    "category": "lab",
                    "instructor": "Private Instructor Name",
                    "rule_override": {"counts_in_gpa": True, "assessment_strategy": "best_n", "best_n_count": 2},
                },
            )
            assert subj_res.status_code == 201
            assert subj_res.json()["credits"] == 1.375
            assert subj_res.json()["rule_override_json"] is not None

            # Cannot delete profile/version referenced by a semester
            assert c.delete(f"/api/regulations/{adv_prof['id']}").status_code == 409

            # Populate private student PII AND inject free-text PII into profile description/notes to verify scrubbing
            c.put("/api/profile", json={"full_name": "Secret Student Name", "email": "secret@example.com", "roll_number": "23CS999"})
            c.post("/api/notes", json={"semester_id": sem1["id"], "subject_id": subj_res.json()["id"], "title": "Private Note", "content": "Sensitive note"})
            c.put(
                f"/api/regulations/{adv_prof['id']}",
                json={"description": "Prepared by Secret Student Name (secret@example.com) 23CS999"},
            )

            # Default export omits personal student PII AND optional free-text description/notes altogether
            export_res = c.get(f"/api/regulations/{adv_prof['id']}/export?include_semester_templates=true")
            assert export_res.status_code == 200
            exported_pkg = export_res.json()
            assert exported_pkg["schema_version"] == ACADEMIC_PROFILE_SCHEMA_VERSION
            assert exported_pkg["profile"]["description"] is None
            assert exported_pkg["notes"] is None
            exported_text = json.dumps(exported_pkg)
            assert "Secret Student Name" not in exported_text
            assert "secret@example.com" not in exported_text
            assert "23CS999" not in exported_text
            assert "Private Instructor Name" not in exported_text
            assert "Private Note" not in exported_text
            assert exported_pkg["semester_templates"][0]["subjects"][0]["credits"] == 1.375

            # Opt-in include_notes=true applies best-effort scrubbing to known student fields as an extra guard
            export_with_notes = c.get(
                f"/api/regulations/{adv_prof['id']}/export?include_semester_templates=true&include_notes=true"
            )
            assert export_with_notes.status_code == 200
            notes_text = json.dumps(export_with_notes.json())
            assert "Secret Student Name" not in notes_text
            assert "secret@example.com" not in notes_text
            assert "23CS999" not in notes_text

            # Archiving Semester 1 automatically locks regulation version 1!
            assert c.post(f"/api/semesters/{sem1['id']}/archive").status_code == 200
            # Reassigning regulation on archived semester is blocked (403)
            assert c.post(f"/api/regulations/semesters/{sem1['id']}/assign", json={"regulation_version_id": None}).status_code == 403
            # Editing locked regulation version is blocked (409), must create new version instead
            assert c.put(f"/api/regulations/versions/{ver1_id}", json={"version_label": "v1.1", "rules": {"mode": "advanced"}}).status_code == 409

            v2_res = c.post(
                f"/api/regulations/{adv_prof['id']}/versions",
                json={"version_label": "v2.0", "rules": adv_prof["versions"][0]["rules"]},
            )
            assert v2_res.status_code == 201

            # 4. Offline Import Preview & Transactional Commit
            # Reject unsupported schema version
            bad_schema = dict(exported_pkg, schema_version="campusos.academic_profile.v99")
            assert c.post("/api/regulations/import/preview", json={"payload": json.dumps(bad_schema)}).status_code == 422

            # Preview valid package -> finds existing profile conflict cleanly without mutating DB
            preview_res = c.post("/api/regulations/import/preview", json={"payload": json.dumps(exported_pkg)})
            assert preview_res.status_code == 200
            preview_data = preview_res.json()
            assert preview_data["valid"] is True
            assert preview_data["existing_profile_id"] == adv_prof["id"]

            # Reject strategy returns 409
            assert c.post(
                "/api/regulations/import",
                json={"payload": json.dumps(exported_pkg), "conflict_strategy": "reject"},
            ).status_code == 409

            # create_new imports cleanly as standalone profile without modifying student records
            imp_new = c.post(
                "/api/regulations/import",
                json={"payload": json.dumps(exported_pkg), "conflict_strategy": "create_new"},
            )
            assert imp_new.status_code == 201
            assert imp_new.json()["id"] != adv_prof["id"]
            assert len(c.get(f"/api/notes?semester_id={sem1['id']}").json()) == 1

            # Backup & restore preserves 3-decimal fractional credits, rule_override_json, regulation profiles/versions, & semester links
            full_backup = c.get("/api/export").json()
            assert len(full_backup["regulation_profiles"]) >= 2
            c.post("/api/profile/reset", json={"confirm": True})
            assert c.get("/api/regulations").json() == []
            assert c.post("/api/import", json=full_backup).status_code == 200
            restored_sems = c.get("/api/semesters").json()
            restored_sem = [s for s in restored_sems if s["name"] == "Semester 1"][0]
            assert restored_sem["regulation_profile_name"] == "Credit Scheme R1"
            restored_subjs = c.get(f"/api/subjects?semester_id={restored_sem['id']}").json()
            assert restored_subjs[0]["credits"] == 1.375
            assert restored_subjs[0]["rule_override_json"] is not None
            assert json.loads(restored_subjs[0]["rule_override_json"])["best_n_count"] == 2

        # CSRF checks on /api/regulations
        with TestClient(app) as unauth_c:
            assert unauth_c.post("/api/regulations", json={"name": "NoHeader", "mode": "basic", "rules": {"mode": "basic"}}).status_code == 403
            assert unauth_c.post("/api/regulations/import", json={"payload": "{}"}).status_code == 403
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_phase2_closure_abrupt_kill_migration_002_recovery(tmp_path):
    import subprocess
    import sys
    import time

    db_kill = tmp_path / "kill_002.db"
    _create_phase1_v1_db(db_kill)
    marker = tmp_path / "m002.marker"

    worker_code = """
import sys, time
from pathlib import Path
from sqlalchemy import create_engine
from backend.app.services.migration_service import ensure_database_migrated

db_path = Path(sys.argv[1])
marker = Path(sys.argv[2])
eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
def hook(stage):
    if stage == "before_record_version_2":
        marker.write_text("LOCKED", encoding="utf-8")
        time.sleep(10)
ensure_database_migrated(eng, pre_step_hook=hook)
"""
    proc = subprocess.Popen([sys.executable, "-c", worker_code, str(db_kill), str(marker)])
    try:
        deadline = time.monotonic() + 8.0
        while not marker.exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert marker.exists(), "Worker subprocess did not reach migration 002 lock point"
        proc.kill()
        proc.wait(timeout=5)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    eng_rec = _make_engine(db_kill)
    try:
        res = ensure_database_migrated(eng_rec)
        assert res["action"] == "migrated"
        assert res["version"] == CURRENT_SCHEMA_VERSION
        conn = sqlite3.connect(str(db_kill))
        try:
            rows = conn.execute("SELECT id, code, credits FROM subjects ORDER BY id").fetchall()
            assert rows == [(10, "CS401", 4.0), (11, "CS402", 2.0)]
        finally:
            conn.close()
    finally:
        eng_rec.dispose()
