from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.services.calculators.attendance_predictor import calculate_attendance_projection
from backend.app.services.migration_service import ensure_database_migrated


def _make_engine(db_path: Path):
    eng = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})

    @event.listens_for(eng, "connect")
    def _fk(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    return eng


def test_acceptance_internal_predictor_official_marks_and_missing_not_zero(tmp_path: Path):
    """
    Regression:
    1) Missing/ungraded internal marks must never be treated as 0% (no fabricated 125% external requirement).
    2) Official internal marks (40/40 = 100%) on SubjectResult must be incorporated so target 75% requires 58.33% external under 40:60.
    """
    db_file = tmp_path / "accept_pred.db"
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
    headers = {"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}
    try:
        with TestClient(app, headers=headers) as c:
            sem = c.post("/api/semesters", json={"name": "Sem 5", "semester_number": 5, "is_current": True}).json()
            subj = c.post(
                "/api/subjects",
                json={"name": "Artificial Intelligence", "code": "CS501", "credits": 4.0, "semester_id": sem["id"]},
            ).json()

            # Case A: No internal marks recorded -> must NOT treat missing as 0%
            pred_missing = c.post(
                "/api/performance/predict/exam",
                json={"subject_id": subj["id"], "target_overall_percentage": 75.0},
            ).json()
            assert pred_missing["feasibility_status"] == "insufficient_configuration"
            assert pred_missing["required_external_percentage"] is None

            # Case B: Official internal score 40/40 recorded -> 100% internal -> 75% overall needs (7500 - 4000)/60 = 58.33%
            res = c.post(
                "/api/performance/results",
                json={
                    "semester_id": sem["id"],
                    "subject_id": subj["id"],
                    "credits": 4.0,
                    "internal_marks_obtained": 40.0,
                    "internal_marks_max": 40.0,
                    "result_status": "pending",
                    "is_official": True,
                },
            )
            assert res.status_code in (200, 201)

            pred_official = c.post(
                "/api/performance/predict/exam",
                json={"subject_id": subj["id"], "target_overall_percentage": 75.0},
            ).json()
            assert pred_official["feasibility_status"] == "feasible"
            assert pred_official["current_internal_percentage"] == 100.0
            assert round(pred_official["required_external_percentage"], 2) == 58.33
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_acceptance_attendance_above_threshold_no_margin_vs_exact():
    """
    Regression:
    13/17 = 76.47% is ABOVE 75%, even though safe_misses == 0; must not say 'At exact 75.0% threshold'.
    3/4 = 75.0% IS exact; must say 'At exact 75.0% threshold'.
    """
    above_no_margin = calculate_attendance_projection(13, 4, 0, 0, threshold_pct=75.0)
    assert above_no_margin.status_state == "above_threshold"
    assert above_no_margin.safe_to_miss == 0
    assert "At exact" not in above_no_margin.explanation
    assert "no margin" in above_no_margin.explanation

    exact = calculate_attendance_projection(3, 1, 0, 0, threshold_pct=75.0)
    assert exact.status_state == "at_threshold"
    assert "At exact 75.0% threshold" in exact.explanation


def test_acceptance_calendar_multiday_start_date_and_analytics_coverage(tmp_path: Path):
    """
    Regression:
    1) Multi-day holiday Dec 5..Dec 11 preserves start_date='2026-12-05' on the Dec 9 occurrence.
    2) Analytics discloses subjects_count and internal_subjects_with_marks accurately.
    """
    db_file = tmp_path / "accept_cal_an.db"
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
    headers = {"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}
    try:
        with TestClient(app, headers=headers) as c:
            sem = c.post("/api/semesters", json={"name": "Sem 5", "semester_number": 5, "is_current": True}).json()
            s1 = c.post("/api/subjects", json={"name": "AI", "code": "CS501", "credits": 4.0, "semester_id": sem["id"]}).json()
            c.post("/api/subjects", json={"name": "Networks", "code": "CS502", "credits": 3.0, "semester_id": sem["id"]})

            ev = c.post(
                "/api/calendar/events",
                json={
                    "semester_id": sem["id"],
                    "title": "Winter Break",
                    "event_type": "holiday",
                    "event_date": "2026-12-05",
                    "end_date": "2026-12-11",
                    "is_all_day": True,
                },
            )
            assert ev.status_code in (200, 201)

            feed = c.get(f"/api/calendar/feed?from_date=2026-12-01&to_date=2026-12-31&semester_id={sem['id']}").json()
            dec9 = [it for it in feed["items"] if it["date"] == "2026-12-09" and it["title"] == "Winter Break"]
            assert len(dec9) == 1
            assert dec9[0]["start_date"] == "2026-12-05"
            assert dec9[0]["end_date"] == "2026-12-11"

            # Record internal assessment on only 1 of 2 subjects
            ia = c.post(
                "/api/performance/assessments",
                json={
                    "semester_id": sem["id"],
                    "subject_id": s1["id"],
                    "title": "CAT 1",
                    "category": "internal_exam",
                    "max_marks": 50.0,
                    "obtained_marks": 45.0,
                    "status": "graded",
                    "counts_toward_internal": True,
                },
            )
            assert ia.status_code in (200, 201)

            an = c.get("/api/analytics/overview").json()
            row = an["semester_trends"][0]
            assert row["subjects_count"] == 2
            assert row["internal_subjects_with_marks"] == 1
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
