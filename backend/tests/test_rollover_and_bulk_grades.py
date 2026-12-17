from datetime import date


def _csrf_headers():
    return {
        "X-CampusOS-Request": "1",
        "Origin": "http://127.0.0.1:18420",
    }


def test_semester_rollover_copies_rules_assessments_subjects_timetable_and_preserves_source(client):
    h = _csrf_headers()

    # Create source semester and activate it
    sem_res = client.post("/api/semesters", headers=h, json={"name": "Fall 2026", "set_as_current": True})
    assert sem_res.status_code == 201
    src_sem = sem_res.json()

    # Create two subjects
    s1 = client.post(
        "/api/subjects",
        headers=h,
        json={"semester_id": src_sem["id"], "name": "Compilers", "code": "CS401", "credits": 4.0},
    ).json()
    s2 = client.post(
        "/api/subjects",
        headers=h,
        json={"semester_id": src_sem["id"], "name": "Networks", "code": "CS402", "credits": 3.0},
    ).json()

    # Add timetable slot for s1
    sess = client.post(
        "/api/sessions",
        headers=h,
        json={
            "subject_id": s1["id"],
            "day_of_week": 0,
            "start_time": "09:00",
            "end_time": "09:50",
            "room": "Room 101",
            "session_type": "Lecture",
        },
    )
    assert sess.status_code == 201

    # Add subject-specific assessment scheme on s1
    scheme_res = client.put(
        "/api/performance/assessment-schemes",
        headers=h,
        json={
            "semester_id": src_sem["id"],
            "subject_id": s1["id"],
            "calculation_method": "weighted_average",
            "final_max_marks": 50.0,
            "components": [
                {"name": "Midterm", "component_type": "exam", "max_marks": 50.0, "weight": 60.0},
                {"name": "Lab", "component_type": "lab", "max_marks": 50.0, "weight": 40.0},
            ],
        },
    )
    assert scheme_res.status_code == 200

    # Add historical records that MUST NOT be copied
    assert (
        client.post(
            "/api/attendance",
            headers=h,
            json={
                "semester_id": src_sem["id"],
                "subject_id": s1["id"],
                "date": date.today().isoformat(),
                "status": "present",
                "session_name": "Lecture",
            },
        ).status_code
        == 201
    )
    assert (
        client.put(
            f"/api/performance/semesters/{src_sem['id']}/record",
            headers=h,
            json={"official_gpa": 8.9, "official_cgpa": 8.75, "is_official_confirmed": True},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/performance/results",
            headers=h,
            json={
                "semester_id": src_sem["id"],
                "subject_id": s1["id"],
                "grade_letter": "A",
                "grade_point": 9.0,
                "is_official": True,
            },
        ).status_code
        == 201
    )

    # Preview rollover
    preview_res = client.get(f"/api/semesters/{src_sem['id']}/rollover-preview")
    assert preview_res.status_code == 200
    preview = preview_res.json()
    assert preview["subjects_count"] == 2
    assert preview["timetable_sessions_count"] == 1
    assert preview["subject_specific_schemes_count"] >= 1

    # Dependency error: copy_timetable=True with empty copy_subject_ids must fail atomically
    bad_rollover = client.post(
        "/api/semesters",
        headers=h,
        json={
            "name": "Should Fail",
            "copy_from_semester_id": src_sem["id"],
            "copy_subject_ids": [],
            "copy_timetable": True,
        },
    )
    assert bad_rollover.status_code == 400
    assert all(s["name"] != "Should Fail" for s in client.get("/api/semesters").json())

    # Valid rollover leaving current semester active
    rollover_res = client.post(
        "/api/semesters",
        headers=h,
        json={
            "name": "Spring 2027",
            "start_date": "2027-01-10",
            "end_date": "2027-05-20",
            "status": "planned",
            "set_as_current": False,
            "copy_from_semester_id": src_sem["id"],
            "copy_timetable": True,
            "copy_assessments": True,
        },
    )
    assert rollover_res.status_code == 201
    new_sem = rollover_res.json()
    assert new_sem["is_current"] is False

    # Source semester remains active and intact
    active_sem = client.get("/api/semesters/active").json()
    assert active_sem["id"] == src_sem["id"]

    # New semester has copied subjects and timetable, but 0 attendance/results/official GPA
    new_subjects = client.get(f"/api/subjects?semester_id={new_sem['id']}").json()
    assert {s["code"] for s in new_subjects} == {"CS401", "CS402"}
    new_s1 = next(s for s in new_subjects if s["code"] == "CS401")
    new_sessions = client.get(f"/api/sessions?semester_id={new_sem['id']}").json()
    assert len(new_sessions) == 1
    assert new_sessions[0]["subject_id"] == new_s1["id"]

    # Remapped subject-specific assessment scheme
    new_bundle = client.get(f"/api/performance/assessment-schemes?semester_id={new_sem['id']}").json()
    assert str(new_s1["id"]) in new_bundle["resolved_by_subject"]

    # Historical data excluded
    assert client.get(f"/api/attendance?semester_id={new_sem['id']}").json() == []
    assert client.get(f"/api/performance/results?semester_id={new_sem['id']}").json() == []
    assert client.get(f"/api/performance/semesters/{new_sem['id']}/record").json()["official_gpa"] is None


def test_bulk_official_grade_entry_transactions_attempts_and_archived_protection(client):
    h = _csrf_headers()

    sem = client.post("/api/semesters", headers=h, json={"name": "Grade Term", "set_as_current": True}).json()
    s1 = client.post(
        "/api/subjects",
        headers=h,
        json={"semester_id": sem["id"], "name": "Databases", "code": "CS301", "credits": 4.0},
    ).json()
    s2 = client.post(
        "/api/subjects",
        headers=h,
        json={"semester_id": sem["id"], "name": "OS", "code": "CS302", "credits": 4.0},
    ).json()

    # Seed existing result on s1 with notes & internal marks that must be preserved
    r1 = client.post(
        "/api/performance/results",
        headers=h,
        json={
            "semester_id": sem["id"],
            "subject_id": s1["id"],
            "grade_letter": "B",
            "grade_point": 7.0,
            "internal_marks_obtained": 42.0,
            "internal_marks_max": 50.0,
            "notes": "Keep this note",
            "is_official": True,
        },
    ).json()

    # Invalid batch: one valid row + one negative grade_point row -> entire batch must roll back
    bad_bulk = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={
            "items": [
                {"subject_id": s2["id"], "action": "upsert", "grade_letter": "A", "grade_point": 9.0},
                {"subject_id": s1["id"], "action": "upsert", "result_id": r1["id"], "grade_letter": "A", "grade_point": -1.0},
            ]
        },
    )
    assert bad_bulk.status_code == 400
    assert len(client.get(f"/api/performance/results?semester_id={sem['id']}").json()) == 1

    # Valid batch: update r1, create s2 result, leave nothing broken
    good_bulk = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={
            "items": [
                {"subject_id": s1["id"], "action": "upsert", "result_id": r1["id"], "grade_letter": "A", "grade_point": 9.0},
                {"subject_id": s2["id"], "action": "upsert", "grade_letter": "A+", "grade_point": 10.0},
            ]
        },
    )
    assert good_bulk.status_code == 200
    results = good_bulk.json()
    updated_r1 = next(r for r in results if r["id"] == r1["id"])
    assert updated_r1["grade_letter"] == "A"
    assert updated_r1["grade_point"] == 9.0
    assert updated_r1["notes"] == "Keep this note"
    assert updated_r1["internal_marks_obtained"] == 42.0

    # Add a second attempt on s1 linked to r1, then explicitly clear r2 (on s2) and verify attempt is preserved
    s2_res_id = next(r for r in results if r["subject_id"] == s2["id"])["id"]
    r1_attempt2 = client.post(
        "/api/performance/results",
        headers=h,
        json={
            "semester_id": sem["id"],
            "subject_id": s1["id"],
            "linked_previous_result_id": r1["id"],
            "attempt_type": "improvement",
            "grade_letter": "A+",
            "grade_point": 10.0,
            "is_official": True,
        },
    ).json()
    assert r1_attempt2["linked_previous_result_id"] == r1["id"]

    bulk2 = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={
            "items": [
                {"subject_id": s1["id"], "action": "clear", "result_id": r1["id"]},
                {"subject_id": s2["id"], "action": "clear", "result_id": s2_res_id},
            ]
        },
    )
    assert bulk2.status_code == 200
    results2 = bulk2.json()
    cleared_r1 = next(r for r in results2 if r["id"] == r1["id"])
    assert cleared_r1["grade_letter"] is None
    assert cleared_r1["grade_point"] is None
    assert cleared_r1["attempt_number"] == r1["attempt_number"]
    assert cleared_r1["is_official"] is True
    assert cleared_r1["notes"] == "Keep this note"
    assert cleared_r1["internal_marks_obtained"] == 42.0
    # Link from attempt 2 to attempt 1 is preserved
    preserved_a2 = next(r for r in results2 if r["id"] == r1_attempt2["id"])
    assert preserved_a2["linked_previous_result_id"] == r1["id"]

    cleared_s2 = next(r for r in results2 if r["id"] == s2_res_id)
    assert cleared_s2["grade_letter"] is None
    assert cleared_s2["grade_point"] is None

    # Unmapped grade in Basic Mode (no grade mappings) must NOT be silently marked Passed
    unmapped_bulk = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={"items": [{"subject_id": s2["id"], "action": "upsert", "grade_letter": "UNMAPPED", "grade_point": 5.0}]},
    )
    assert unmapped_bulk.status_code == 200
    unmapped_row = next(r for r in unmapped_bulk.json() if r["subject_id"] == s2["id"] and r["grade_letter"] == "UNMAPPED")
    assert unmapped_row["is_passed"] is None
    assert unmapped_row["result_status"] == "pending"

    # Archive semester and verify bulk writes are blocked
    assert client.post(f"/api/semesters/{sem['id']}/archive", headers=h).status_code == 200
    archived_attempt = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={"items": [{"subject_id": s2["id"], "action": "upsert", "grade_letter": "B", "grade_point": 8.0}]},
    )
    assert archived_attempt.status_code in (400, 403)


def test_bulk_grades_use_configured_rules_prevent_failing_credits_and_flag_conflicts(client):
    h = _csrf_headers()

    # Create an advanced regulation profile with passing ('A') and failing ('F') grade mappings
    reg = client.post(
        "/api/regulations",
        headers=h,
        json={
            "name": "Strict 10-Point Scale",
            "mode": "advanced",
            "rules": {
                "mode": "advanced",
                "grading_scale": {
                    "scale_type": "points",
                    "max_scale": 10.0,
                    "grade_mappings": [
                        {"letter": "A", "grade_point": 9.0, "is_passing": True, "counts_in_gpa": True},
                        {"letter": "F", "grade_point": 0.0, "is_passing": False, "counts_in_gpa": True},
                    ],
                    "missing_grade_policy": "exclude",
                },
                "gpa_strategy": "credit_weighted",
                "cgpa_strategy": "cumulative_credit_weighted",
                "failed_subject_policy": "include_zero",
            },
        },
    ).json()
    ver_id = reg["versions"][0]["id"]

    sem = client.post(
        "/api/semesters",
        headers=h,
        json={"name": "Advanced Term", "regulation_version_id": ver_id, "set_as_current": True},
    ).json()
    s1 = client.post(
        "/api/subjects",
        headers=h,
        json={"semester_id": sem["id"], "name": "Theory", "code": "CS601", "credits": 4.0},
    ).json()
    s2 = client.post(
        "/api/subjects",
        headers=h,
        json={"semester_id": sem["id"], "name": "Lab", "code": "CS602", "credits": 2.0},
    ).json()

    # Enter failing grade 'F' for s1 and unmapped 'Z' for s2
    res = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={
            "items": [
                {"subject_id": s1["id"], "action": "upsert", "grade_letter": "F", "grade_point": 0.0},
                {"subject_id": s2["id"], "action": "upsert", "grade_letter": "Z", "grade_point": 6.0},
            ]
        },
    )
    assert res.status_code == 200
    rows = res.json()
    r_fail = next(r for r in rows if r["subject_id"] == s1["id"])
    r_unmapped = next(r for r in rows if r["subject_id"] == s2["id"])
    assert r_fail["is_passed"] is False
    assert r_fail["result_status"] == "failed"
    assert r_unmapped["is_passed"] is None
    assert r_unmapped["result_status"] == "pending"

    # Neither failing nor unconfirmed grades earn credits
    summary = client.get(f"/api/performance/semesters/{sem['id']}/summary").json()
    assert summary["earned_credits"] == 0.0

    # Grade-only edit on r_fail to passing 'A' without resolving conflict -> 400
    conflict = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={"items": [{"subject_id": s1["id"], "action": "upsert", "result_id": r_fail["id"], "grade_letter": "A", "grade_point": 9.0}]},
    )
    assert conflict.status_code == 400

    # Resolve conflict explicitly with outcome='passed' -> succeeds and earns 4.0 credits
    resolved = client.post(
        f"/api/performance/semesters/{sem['id']}/results/bulk",
        headers=h,
        json={"items": [{"subject_id": s1["id"], "action": "upsert", "result_id": r_fail["id"], "grade_letter": "A", "grade_point": 9.0, "outcome": "passed"}]},
    )
    assert resolved.status_code == 200
    summary_after = client.get(f"/api/performance/semesters/{sem['id']}/summary").json()
    assert summary_after["earned_credits"] == 4.0
