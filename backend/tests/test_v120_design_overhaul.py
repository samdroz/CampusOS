import sqlite3
from backend.app.services.migration_service import CURRENT_SCHEMA_VERSION, ensure_database_migrated


def test_v120_migration_006_and_new_endpoints(client, tmp_path):
    assert CURRENT_SCHEMA_VERSION == 6

    # Default period timings fallback
    res = client.get("/api/sessions/timings")
    assert res.status_code == 200
    timings = res.json()
    assert len(timings) >= 6
    assert any(t["kind"] == "break" for t in timings)

    # Save custom period timings
    csrf = {"X-CampusOS-Request": "1"}
    save_res = client.put(
        "/api/sessions/timings",
        json={
            "timings": [
                {"label": "P1", "start_time": "08:30", "end_time": "09:20", "kind": "class", "sort_order": 0},
                {"label": "Break", "start_time": "09:20", "end_time": "09:40", "kind": "break", "sort_order": 1},
            ]
        },
        headers=csrf,
    )
    assert save_res.status_code == 200
    assert len(save_res.json()) == 2

    # Semester milestones CRUD
    sem = client.post(
        "/api/semesters",
        json={"name": "Sem 5", "number": 5, "academic_year": "2026-2027", "status": "active"},
        headers=csrf,
    ).json()
    m1 = client.post(
        f"/api/semesters/{sem['id']}/milestones",
        json={"title": "Internal 1", "target_date": "2026-09-15", "is_completed": False, "sort_order": 0},
        headers=csrf,
    )
    assert m1.status_code == 201
    mid = m1.json()["id"]
    m_upd = client.patch(f"/api/semesters/milestones/{mid}", json={"is_completed": True}, headers=csrf)
    assert m_upd.status_code == 200
    assert m_upd.json()["is_completed"] is True

    # Subject short_name & subject_type + Exam topics + Note color
    subj = client.post(
        "/api/subjects",
        json={
            "semester_id": sem["id"],
            "name": "Operating Systems",
            "code": "CS501",
            "short_name": "OS",
            "subject_type": "theory",
            "credits": 4.0,
        },
        headers=csrf,
    )
    assert subj.status_code == 201
    assert subj.json()["short_name"] == "OS"
    assert subj.json()["subject_type"] == "theory"

    exam = client.post(
        "/api/exams",
        json={
            "subject_id": subj.json()["id"],
            "title": "Midterm",
            "exam_date": "2026-10-10",
            "start_time": "09:30",
            "topics": [{"text": "Processes", "done": True}, {"text": "Memory", "done": False}],
        },
        headers=csrf,
    )
    assert exam.status_code == 201
    assert len(exam.json()["topics"]) == 2

    note = client.post(
        "/api/notes",
        json={
            "semester_id": sem["id"],
            "subject_id": subj.json()["id"],
            "title": "TLB Summary",
            "content": "Page table walk",
            "color": "yellow",
            "is_pinned": True,
        },
        headers=csrf,
    )
    assert note.status_code == 201
    assert note.json()["color"] == "yellow"
    assert note.json()["is_pinned"] is True
