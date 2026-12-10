from backend.app.services.backup_service import export_all_data, import_all_data
from backend.tests.conftest import TestingSessionLocal


def _create_sem_and_subj(client, sem_name="Sem Assess", code="CS101", category="theory"):
    sem = client.post("/api/semesters", json={"name": sem_name, "semester_number": 1, "is_current": True}).json()
    subj = client.post(
        "/api/subjects",
        json={"name": f"Subj {code}", "code": code, "semester_id": sem["id"], "credits": 4, "category": category},
    ).json()
    return sem, subj


def test_three_internals_custom_names_reorder_and_rename_preserves_marks(client):
    """3 internal exams without assignments; renaming & reordering preserves component_id and marks."""
    sem, subj = _create_sem_and_subj(client)
    sid = sem["id"]

    res = client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sid,
            "calculation_method": "sum_applicable",
            "final_max_marks": 150,
            "rounding_mode": "half_up",
            "manual_final_only": False,
            "components": [
                {"name": "Internal 1", "component_type": "exam", "max_marks": 50, "is_enabled": True, "is_included": True},
                {"name": "Internal 2", "component_type": "exam", "max_marks": 50, "is_enabled": True, "is_included": True},
                {"name": "Internal 3", "component_type": "exam", "max_marks": 50, "is_enabled": True, "is_included": True},
            ],
        },
    )
    assert res.status_code == 200
    comps = res.json()["components"]
    assert [c["name"] for c in comps] == ["Internal 1", "Internal 2", "Internal 3"]
    c1_id, c2_id, c3_id = comps[0]["id"], comps[1]["id"], comps[2]["id"]

    # Record marks for Internal 1 (0 marks) and Internal 3 (45 marks)
    a1 = client.post(
        "/api/performance/assessments",
        json={"subject_id": subj["id"], "component_id": c1_id, "title": "Internal 1", "category": "exam", "max_marks": 50, "obtained_marks": 0, "status": "graded"},
    )
    a3 = client.post(
        "/api/performance/assessments",
        json={"subject_id": subj["id"], "component_id": c3_id, "title": "Internal 3", "category": "exam", "max_marks": 50, "obtained_marks": 45, "status": "graded"},
    )
    assert a1.status_code == 201 and a3.status_code == 201

    # Rename Internal 1 -> "Cycle Test 1" and reorder [c3, c1, c2]
    res2 = client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sid,
            "calculation_method": "sum_applicable",
            "final_max_marks": 150,
            "rounding_mode": "half_up",
            "manual_final_only": False,
            "components": [
                {"id": c3_id, "name": "Internal 3", "component_type": "exam", "max_marks": 50, "is_enabled": True, "is_included": True},
                {"id": c1_id, "name": "Cycle Test 1", "component_type": "exam", "max_marks": 50, "is_enabled": True, "is_included": True},
                {"id": c2_id, "name": "Internal 2", "component_type": "exam", "max_marks": 50, "is_enabled": True, "is_included": True},
            ],
        },
    )
    assert res2.status_code == 200
    bks = client.get(f"/api/performance/semesters/{sid}/internal-breakdowns").json()
    assert bks[0]["raw_obtained_sum"] == 45.0
    assert bks[0]["raw_max_sum"] == 100.0
    assert bks[0]["calculated_internal_percentage"] == 45.0
    assert bks[0]["calculated_internal_score"] == 67.5  # 45% of 150


def test_category_templates_subject_override_and_semester_copy(client):
    """Theory vs Lab templates, individual subject override + reset, and copying across semesters."""
    sem1 = client.post("/api/semesters", json={"name": "Sem 1", "semester_number": 1, "is_current": True}).json()
    sem2 = client.post("/api/semesters", json={"name": "Sem 2", "semester_number": 2, "is_current": False}).json()

    t_subj = client.post("/api/subjects", json={"name": "Networks", "code": "CS401", "semester_id": sem1["id"], "category": "theory"}).json()
    l_subj = client.post("/api/subjects", json={"name": "Networks Lab", "code": "CS402", "semester_id": sem1["id"], "category": "lab"}).json()

    # Semester default: 2 internals
    client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sem1["id"],
            "calculation_method": "sum_applicable",
            "final_max_marks": 100,
            "components": [
                {"name": "Internal 1", "component_type": "exam", "max_marks": 50},
                {"name": "Internal 2", "component_type": "exam", "max_marks": 50},
            ],
        },
    )
    # Lab category template: Practical + Viva
    client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sem1["id"],
            "subject_category": "lab",
            "calculation_method": "sum_applicable",
            "final_max_marks": 100,
            "components": [
                {"name": "Practical", "component_type": "lab", "max_marks": 70},
                {"name": "Viva", "component_type": "viva", "max_marks": 30},
            ],
        },
    )

    bundle = client.get(f"/api/performance/assessment-schemes?semester_id={sem1['id']}").json()
    assert bundle["resolved_by_subject"][str(t_subj["id"])]["source"] == "semester"
    assert bundle["resolved_by_subject"][str(l_subj["id"])]["source"] == "category"
    assert [c["name"] for c in bundle["resolved_by_subject"][str(l_subj["id"])]["scheme"]["components"]] == ["Practical", "Viva"]

    # Individual subject override on t_subj
    ov = client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sem1["id"],
            "subject_id": t_subj["id"],
            "calculation_method": "best_n",
            "best_n_count": 2,
            "final_max_marks": 100,
            "components": [
                {"name": "Quiz 1", "component_type": "quiz", "max_marks": 10},
                {"name": "Quiz 2", "component_type": "quiz", "max_marks": 20},
                {"name": "Quiz 3", "component_type": "quiz", "max_marks": 25},
            ],
        },
    ).json()

    bundle2 = client.get(f"/api/performance/assessment-schemes?semester_id={sem1['id']}").json()
    assert bundle2["resolved_by_subject"][str(t_subj["id"])]["source"] == "subject"

    # Reset subject override
    del_res = client.delete(f"/api/performance/assessment-schemes/{ov['id']}")
    assert del_res.status_code == 204
    bundle3 = client.get(f"/api/performance/assessment-schemes?semester_id={sem1['id']}").json()
    assert bundle3["resolved_by_subject"][str(t_subj["id"])]["source"] == "semester"

    # Copy Sem 1 templates into Sem 2
    copied = client.post(
        "/api/performance/assessment-schemes/copy-semester",
        json={"source_semester_id": sem1["id"], "target_semester_id": sem2["id"]},
    )
    assert copied.status_code == 200
    assert len(copied.json()["schemes"]) == 2


def test_weighted_best_n_manual_and_predictor(client):
    """Weighted validation, Best 2 of 3 calculation, Manual Final mode, and Marks Predictor."""
    sem, subj = _create_sem_and_subj(client, code="CS505")
    sid = sem["id"]

    # Invalid weight sum -> 400
    bad_w = client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sid,
            "calculation_method": "weighted_average",
            "final_max_marks": 100,
            "components": [
                {"name": "T1", "component_type": "exam", "max_marks": 50, "weight": 30},
                {"name": "T2", "component_type": "exam", "max_marks": 50, "weight": 30},
            ],
        },
    )
    assert bad_w.status_code == 400

    # Best 2 of 3 quizzes with different max marks
    sch = client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sid,
            "calculation_method": "best_n",
            "best_n_count": 2,
            "final_max_marks": 40,
            "components": [
                {"name": "Q1", "component_type": "quiz", "max_marks": 10},
                {"name": "Q2", "component_type": "quiz", "max_marks": 20},
                {"name": "Q3", "component_type": "quiz", "max_marks": 40},
            ],
        },
    ).json()
    c1, c2, c3 = sch["components"]
    client.post("/api/performance/assessments", json={"subject_id": subj["id"], "component_id": c1["id"], "title": "Q1", "category": "quiz", "max_marks": 10, "obtained_marks": 5, "status": "graded"})   # 50%
    client.post("/api/performance/assessments", json={"subject_id": subj["id"], "component_id": c2["id"], "title": "Q2", "category": "quiz", "max_marks": 20, "obtained_marks": 18, "status": "graded"})  # 90%
    client.post("/api/performance/assessments", json={"subject_id": subj["id"], "component_id": c3["id"], "title": "Q3", "category": "quiz", "max_marks": 40, "obtained_marks": 32, "status": "graded"})  # 80%

    bks = client.get(f"/api/performance/semesters/{sid}/internal-breakdowns").json()
    assert bks[0]["calculated_internal_percentage"] == 85.0  # avg(90, 80)
    assert bks[0]["calculated_internal_score"] == 34.0       # 85% of 40

    # Marks predictor uses configured breakdown (85%)
    pred = client.post(
        "/api/performance/predict/exam",
        json={"subject_id": subj["id"], "target_overall_percentage": 75.0},
    )
    assert pred.status_code == 200
    assert pred.json()["current_internal_percentage"] == 85.0

    # Manual final internal marks mode
    client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sid,
            "subject_id": subj["id"],
            "calculation_method": "manual",
            "final_max_marks": 40,
            "manual_final_only": True,
            "components": [],
        },
    )
    res_post = client.post(
        "/api/performance/results",
        json={"semester_id": sid, "subject_id": subj["id"], "internal_marks_obtained": 36, "internal_marks_max": 40, "is_official": True},
    )
    assert res_post.status_code == 201
    bks_manual = client.get(f"/api/performance/semesters/{sid}/internal-breakdowns").json()
    assert bks_manual[0]["is_manual_final"] is True
    assert bks_manual[0]["calculated_internal_percentage"] == 90.0
    assert bks_manual[0]["calculated_internal_score"] == 36.0


def test_component_removal_protection_and_backup_roundtrip(client):
    """Deleting a component with marks triggers impact check & archive; backup/restore preserves schemes."""
    sem, subj = _create_sem_and_subj(client, code="CS601")
    sid = sem["id"]
    sch = client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sid,
            "calculation_method": "sum_applicable",
            "final_max_marks": 100,
            "components": [
                {"name": "Internal 1", "component_type": "exam", "max_marks": 50},
                {"name": "Assignment", "component_type": "assignment", "max_marks": 50},
            ],
        },
    ).json()
    c1, c2 = sch["components"]
    client.post(
        "/api/performance/assessments",
        json={"subject_id": subj["id"], "component_id": c2["id"], "title": "Assignment", "category": "assignment", "max_marks": 50, "obtained_marks": 42, "status": "graded"},
    )

    # Impact check detects recorded mark on Assignment
    imp = client.post(
        "/api/performance/assessment-schemes/impact-check",
        json={
            "semester_id": sid,
            "calculation_method": "sum_applicable",
            "final_max_marks": 100,
            "components": [{"id": c1["id"], "name": "Internal 1", "component_type": "exam", "max_marks": 50}],
        },
    ).json()
    assert len(imp["impacts"]) == 1
    assert imp["impacts"][0]["component_name"] == "Assignment"

    # Without archive/delete flag -> 409 conflict
    conflict = client.put(
        "/api/performance/assessment-schemes",
        json={
            "semester_id": sid,
            "calculation_method": "sum_applicable",
            "final_max_marks": 100,
            "components": [{"id": c1["id"], "name": "Internal 1", "component_type": "exam", "max_marks": 50}],
        },
    )
    assert conflict.status_code == 409

    # Backup export -> wipe -> import preserves schemes & component links
    db = TestingSessionLocal()
    try:
        exported = export_all_data(db)
        assert len(exported["assessment_schemes"]) >= 1
        import_all_data(db, exported, wipe_existing=True)
        reexported = export_all_data(db)
        assert len(reexported["assessment_schemes"]) == len(exported["assessment_schemes"])
        assert len(reexported["internal_assessments"]) == len(exported["internal_assessments"])
    finally:
        db.close()
