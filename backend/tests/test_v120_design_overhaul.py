import base64
import sqlite3
from backend.app.services.migration_service import CURRENT_SCHEMA_VERSION, ensure_database_migrated


def test_v120_migration_006_and_new_endpoints(client, tmp_path):
    assert CURRENT_SCHEMA_VERSION == 10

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


def test_v120_profile_avatar_customisation_validation_and_backup(client):
    csrf = {"X-CampusOS-Request": "1"}

    # Default avatar mode is initials
    prof = client.get("/api/profile").json()
    assert prof["avatar_mode"] == "initials"
    assert prof["avatar_initials_color"] == "#2F3A8F"

    # Select built-in avatar
    r_builtin = client.put(
        "/api/profile/avatar",
        json={"avatar_mode": "builtin", "avatar_id": "astronaut"},
        headers=csrf,
    )
    assert r_builtin.status_code == 200
    assert r_builtin.json()["avatar_mode"] == "builtin"
    assert r_builtin.json()["avatar_id"] == "astronaut"
    assert r_builtin.json()["avatar_image_data"] is None

    # Reject corrupted/spoofed PNG header
    fake_png = "data:image/png;base64," + base64.b64encode(b"NOT_A_PNG_FILE").decode("ascii")
    r_bad = client.put(
        "/api/profile/avatar",
        json={"avatar_mode": "upload", "avatar_image_data": fake_png},
        headers=csrf,
    )
    assert r_bad.status_code == 400

    # Accept valid 1x1 PNG upload
    valid_png_bytes = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01"
        b"\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    valid_png = "data:image/png;base64," + base64.b64encode(valid_png_bytes).decode("ascii")
    r_upload = client.put(
        "/api/profile/avatar",
        json={"avatar_mode": "upload", "avatar_image_data": valid_png},
        headers=csrf,
    )
    assert r_upload.status_code == 200
    assert r_upload.json()["avatar_mode"] == "upload"
    assert r_upload.json()["avatar_image_data"] == valid_png

    # Backup export includes avatar fields
    export_res = client.get("/api/export")
    assert export_res.status_code == 200
    exported_prof = export_res.json()["profile"]
    assert exported_prof["avatar_mode"] == "upload"
    assert exported_prof["avatar_image_data"] == valid_png

    # Delete avatar resets to initials and clears stored image data
    r_del = client.delete("/api/profile/avatar", headers=csrf)
    assert r_del.status_code == 200
    assert r_del.json()["avatar_mode"] == "initials"
    assert r_del.json()["avatar_image_data"] is None

    # Initials color customisation
    r_init = client.put(
        "/api/profile/avatar",
        json={"avatar_mode": "initials", "avatar_initials_color": "#2E7D5B"},
        headers=csrf,
    )
    assert r_init.status_code == 200
    assert r_init.json()["avatar_initials_color"] == "#2E7D5B"
