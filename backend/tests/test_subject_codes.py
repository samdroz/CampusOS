import json
import sqlite3

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from backend.app.models.models import Subject, Semester, Note
from backend.app.services.backup_service import (
    export_all_data, import_all_data, export_semester_package, commit_semester_import,
)
from backend.app.services.migration_service import ensure_database_migrated


def test_subject_code_unique_by_type(client):
    sem = client.post("/api/semesters", json={"name": "Shared course codes"}).json()
    payload = {"semester_id": sem["id"], "name": "Physics", "code": " px101 "}
    theory = client.post("/api/subjects", json=payload)
    lab = client.post("/api/subjects", json={**payload, "name": "Physics lab", "subject_type": "lab", "credits": 0})
    assert theory.status_code == lab.status_code == 201
    assert theory.json()["id"] != lab.json()["id"]
    assert lab.json()["credits"] == 0
    for kind in ("theory", "lab"):
        assert client.post("/api/subjects", json={**payload, "subject_type": kind}).status_code == 409
    lab_id = lab.json()["id"]
    assert client.put(f"/api/subjects/{lab_id}", json={"subject_type": "theory"}).status_code == 409
    assert client.put(f"/api/subjects/{lab_id}", json={"name": "Physical Science Lab"}).status_code == 200
    assert client.put(f"/api/subjects/{lab_id}", json={"code": "PX102", "subject_type": "theory"}).status_code == 200
    assert client.put(f"/api/subjects/{lab_id}", json={"code": "PX101"}).status_code == 409
    assert client.put(f"/api/subjects/{lab_id}", json={"code": "PX101", "subject_type": "lab"}).status_code == 200


def test_v9_migration_and_backup_roundtrip_with_shared_codes(tmp_path):
    path = tmp_path / "subject_codes.db"
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    ensure_database_migrated(engine)
    with Session(engine) as db:
        sem = Semester(name="Shared codes", status="active", is_current=True)
        db.add(sem)
        db.flush()
        subject = Subject(semester_id=sem.id, name="Physics", code="PX101", subject_type="theory", short_name="PHY")
        db.add(subject)
        db.flush()
        db.add(Note(semester_id=sem.id, subject_id=subject.id, title="Theory note", content="Theory"))
        db.commit()
        sem_id, theory_id = sem.id, subject.id

    # Reconstruct the v9 uniqueness constraint and migration history.
    engine.dispose()
    with sqlite3.connect(path) as conn:
        ddl = conn.execute("SELECT sql FROM sqlite_master WHERE name='subjects'").fetchone()[0]
        ddl = ddl.replace("CREATE TABLE subjects", "CREATE TABLE subjects_v9").replace(
            "uq_subject_semester_code_type UNIQUE (semester_id, code, subject_type)",
            "uq_subject_semester_code UNIQUE (semester_id, code)",
        )
        conn.execute(ddl)
        conn.execute("INSERT INTO subjects_v9 SELECT * FROM subjects")
        conn.execute("DROP TABLE subjects")
        conn.execute("ALTER TABLE subjects_v9 RENAME TO subjects")
        conn.execute("DELETE FROM schema_migrations WHERE version=10")
    result = ensure_database_migrated(engine)
    assert result["version"] == 10
    assert result["backup_path"]
    with sqlite3.connect(path) as conn:
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert conn.execute("SELECT subject_id FROM notes").fetchone()[0] == theory_id

    with Session(engine) as db:
        lab = Subject(semester_id=sem_id, name="Physics lab", code="PX101", subject_type="lab", short_name="PHYL")
        db.add(lab)
        db.flush()
        db.add(Note(semester_id=sem_id, subject_id=lab.id, title="Lab note", content="Lab"))
        db.commit()
        package = export_semester_package(db, sem_id)
        copied = commit_semester_import(db, json.dumps(package), confirm=True)
        assert copied
        backup = export_all_data(db)
        import_all_data(db, backup, wipe_existing=True)
        assert db.query(Subject).filter_by(code="PX101").count() == 4
        notes = db.query(Note).all()
        assert len(notes) == 4
        for note in notes:
            assert note.subject.subject_type == ("lab" if note.title == "Lab note" else "theory")
            assert note.subject.short_name == ("PHYL" if note.title == "Lab note" else "PHY")
    engine.dispose()
