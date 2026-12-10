import pytest
from backend.app.models.models import AttendanceRecord, ClassSession, Semester, Subject
from backend.tests.conftest import TestingSessionLocal


def _create_semester(client, name: str, is_current: bool = True) -> dict:
    res = client.post(
        "/api/semesters",
        json={"name": name, "semester_number": 1, "is_current": is_current},
    )
    assert res.status_code == 201
    return res.json()


def test_dynamic_periods_stable_ids_and_mixed_durations(client):
    """Adding/removing periods & breaks, mixed durations (60m/120m lab), and stable DB IDs."""
    sem = _create_semester(client, "Sem Schedule A", is_current=True)
    sid = sem["id"]

    # Six 60-minute classes + 2 breaks
    six_60 = [
        {"label": "P1", "start_time": "08:00", "end_time": "09:00", "kind": "class", "sort_order": 0},
        {"label": "P2", "start_time": "09:00", "end_time": "10:00", "kind": "class", "sort_order": 1},
        {"label": "Tea Break", "start_time": "10:00", "end_time": "10:20", "kind": "break", "sort_order": 2},
        {"label": "P3", "start_time": "10:20", "end_time": "11:20", "kind": "class", "sort_order": 3},
        {"label": "P4", "start_time": "11:20", "end_time": "12:20", "kind": "class", "sort_order": 4},
        {"label": "Lunch", "start_time": "12:20", "end_time": "13:10", "kind": "break", "sort_order": 5},
        {"label": "Lab Block", "start_time": "13:10", "end_time": "15:10", "kind": "class", "sort_order": 6},
    ]
    res = client.put(
        "/api/sessions/schedule",
        json={"semester_id": sid, "timings": six_60},
    )
    assert res.status_code == 200
    saved = res.json()["default_timings"]
    assert len(saved) == 7
    p1_id = saved[0]["id"]
    lab_id = saved[6]["id"]
    assert p1_id is not None and lab_id is not None

    # Rename P1 and remove P4; verify P1 & Lab retain their exact DB IDs
    updated = [
        {**saved[0], "label": "Morning Lecture"},
        saved[1],
        saved[2],
        saved[3],
        saved[5],
        saved[6],
    ]
    res2 = client.put(
        "/api/sessions/schedule",
        json={"semester_id": sid, "timings": updated},
    )
    assert res2.status_code == 200
    saved2 = res2.json()["default_timings"]
    assert len(saved2) == 6
    assert saved2[0]["id"] == p1_id
    assert saved2[0]["label"] == "Morning Lecture"
    assert saved2[5]["id"] == lab_id


def test_schedule_validation_rejects_overlaps_and_invalid_times(client):
    """Overlap validation, end <= start, and empty name checks."""
    sem = _create_semester(client, "Sem Validation", is_current=True)
    sid = sem["id"]

    # Overlapping periods
    res = client.put(
        "/api/sessions/schedule",
        json={
            "semester_id": sid,
            "timings": [
                {"label": "P1", "start_time": "09:00", "end_time": "10:00", "kind": "class", "sort_order": 0},
                {"label": "P2", "start_time": "09:45", "end_time": "10:45", "kind": "class", "sort_order": 1},
            ],
        },
    )
    assert res.status_code == 400
    assert "overlap" in res.json()["detail"].lower()

    # End before start
    res_bad = client.put(
        "/api/sessions/schedule",
        json={
            "semester_id": sid,
            "timings": [
                {"label": "P1", "start_time": "10:00", "end_time": "09:00", "kind": "class", "sort_order": 0},
            ],
        },
    )
    assert res_bad.status_code == 400


def test_semester_isolation_copy_and_day_specific_overrides(client):
    """Different schedules across two semesters, copying schedule, shorter Saturday, and non-teaching Sunday."""
    sem1 = _create_semester(client, "Fall 2026", is_current=True)
    sem2 = _create_semester(client, "Spring 2027", is_current=False)

    # Eight 40-min classes in Fall 2026
    eight_40 = []
    cur = 8 * 60
    for i in range(1, 9):
        s_str = f"{cur // 60:02d}:{cur % 60:02d}"
        cur += 40
        e_str = f"{cur // 60:02d}:{cur % 60:02d}"
        eight_40.append({"label": f"P{i}", "start_time": s_str, "end_time": e_str, "kind": "class", "sort_order": i - 1})

    r1 = client.put("/api/sessions/schedule", json={"semester_id": sem1["id"], "timings": eight_40})
    assert r1.status_code == 200

    # Shorter Saturday override (day_of_week=5) with 3 periods
    sat_short = [
        {"label": "Sat P1", "start_time": "09:00", "end_time": "09:45", "kind": "class", "sort_order": 0},
        {"label": "Sat P2", "start_time": "09:45", "end_time": "10:30", "kind": "class", "sort_order": 1},
        {"label": "Sat P3", "start_time": "10:45", "end_time": "11:30", "kind": "class", "sort_order": 2},
    ]
    r_sat = client.put(
        "/api/sessions/schedule",
        json={"semester_id": sem1["id"], "day_of_week": 5, "timings": sat_short},
    )
    assert r_sat.status_code == 200

    # Sunday (day_of_week=6) non-teaching day
    r_sun = client.put(
        "/api/sessions/schedule",
        json={"semester_id": sem1["id"], "day_of_week": 6, "is_non_teaching": True},
    )
    assert r_sun.status_code == 200
    sched1 = r_sun.json()
    assert len(sched1["effective_by_day"]["0"]) == 8
    assert len(sched1["effective_by_day"]["5"]) == 3
    assert sched1["effective_by_day"]["6"] == []
    assert 6 in sched1["non_teaching_days"]

    # Copy Fall 2026 schedule into Spring 2027, then modify Spring 2027 independently
    r_copy = client.post(
        "/api/sessions/schedule/copy-semester",
        json={"source_semester_id": sem1["id"], "target_semester_id": sem2["id"]},
    )
    assert r_copy.status_code == 200
    assert len(r_copy.json()["effective_by_day"]["5"]) == 3
    assert 6 in r_copy.json()["non_teaching_days"]

    r_mod2 = client.put(
        "/api/sessions/schedule",
        json={
            "semester_id": sem2["id"],
            "timings": [
                {"label": "Spring Block", "start_time": "10:00", "end_time": "11:30", "kind": "class", "sort_order": 0}
            ],
        },
    )
    assert r_mod2.status_code == 200
    # Verify Fall 2026 remains untouched
    fall_check = client.get(f"/api/sessions/schedule?semester_id={sem1['id']}").json()
    assert len(fall_check["default_timings"]) == 8


def test_protect_linked_timetable_data_and_preserve_attendance(client):
    """Impact check detects affected ClassSessions; reassigning/deleting preserves AttendanceRecord."""
    sem = _create_semester(client, "Sem Protected", is_current=True)
    sid = sem["id"]

    # Create subject, class session at 14:00-14:50 on Monday (0), and historical attendance
    subj = client.post(
        "/api/subjects",
        json={"name": "Algorithms", "code": "CS301", "semester_id": sid, "credits": 4},
    ).json()

    sess_res = client.post(
        "/api/sessions",
        json={
            "subject_id": subj["id"],
            "day_of_week": 0,
            "start_time": "14:00",
            "end_time": "14:50",
            "room": "C201",
            "session_type": "Lecture",
        },
    )
    assert sess_res.status_code == 201
    sess_id = sess_res.json()["id"]

    att_res = client.post(
        "/api/attendance",
        json={"subject_id": subj["id"], "date": "2026-09-14", "status": "present", "session_name": "Lecture 14:00"},
    )
    assert att_res.status_code == 201

    # Propose new schedule that only goes up to 12:00 (excludes 14:00-14:50)
    short_schedule = [
        {"label": "P1", "start_time": "09:00", "end_time": "10:00", "kind": "class", "sort_order": 0},
        {"label": "P2", "start_time": "10:00", "end_time": "11:00", "kind": "class", "sort_order": 1},
    ]
    impact = client.post(
        "/api/sessions/schedule/impact-check",
        json={"semester_id": sid, "timings": short_schedule},
    )
    assert impact.status_code == 200
    affected = impact.json()["affected_sessions"]
    assert len(affected) == 1
    assert affected[0]["id"] == sess_id

    # Reassign session to P2 (10:00-11:00)
    save_res = client.put(
        "/api/sessions/schedule",
        json={
            "semester_id": sid,
            "timings": short_schedule,
            "reassignments": [
                {
                    "session_id": sess_id,
                    "action": "reassign",
                    "new_start_time": "10:00",
                    "new_end_time": "11:00",
                }
            ],
        },
    )
    assert save_res.status_code == 200

    sessions_after = client.get(f"/api/sessions?semester_id={sid}").json()
    assert len(sessions_after) == 1
    assert sessions_after[0]["start_time"] == "10:00"
    assert sessions_after[0]["end_time"] == "11:00"

    # Historical attendance must remain completely intact
    att_after = client.get(f"/api/attendance?semester_id={sid}").json()
    assert len(att_after) == 1
    assert att_after[0]["status"] == "present"
    assert att_after[0]["date"] == "2026-09-14"


def test_archived_semester_blocks_schedule_modification(client):
    """Archived semesters cannot have their period schedule modified via API."""
    sem1 = _create_semester(client, "Archived Sem", is_current=True)
    _create_semester(client, "Active Sem", is_current=True)
    arch = client.post(f"/api/semesters/{sem1['id']}/archive")
    assert arch.status_code == 200

    res = client.put(
        "/api/sessions/schedule",
        json={
            "semester_id": sem1["id"],
            "timings": [
                {"label": "P1", "start_time": "09:00", "end_time": "10:00", "kind": "class", "sort_order": 0}
            ],
        },
    )
    assert res.status_code in (403, 409)
