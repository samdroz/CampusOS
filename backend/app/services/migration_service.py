import hashlib
import os
import re
import sqlite3
import sys
import uuid
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, Optional, Tuple
from sqlalchemy.engine import Engine

from backend.app.core.database import Base

CURRENT_SCHEMA_VERSION = 10

MIGRATION_CHECKSUM_001 = hashlib.sha256(b"001_v1_1_0_academic_lifecycle").hexdigest()
MIGRATION_CHECKSUM_002 = hashlib.sha256(b"002_v1_1_0_academic_rules").hexdigest()
MIGRATION_CHECKSUM_003 = hashlib.sha256(b"003_v1_1_0_academic_performance").hexdigest()
MIGRATION_CHECKSUM_004 = hashlib.sha256(b"004_v1_1_0_calendar_and_attendance").hexdigest()
MIGRATION_CHECKSUM_005 = hashlib.sha256(b"005_v1_1_0_backup_history").hexdigest()
MIGRATION_CHECKSUM_006 = hashlib.sha256(b"006_v1_2_0_design_overhaul").hexdigest()
MIGRATION_CHECKSUM_007 = hashlib.sha256(b"007_profile_avatar_customisation").hexdigest()
MIGRATION_CHECKSUM_008 = hashlib.sha256(b"008_customisable_timetable_schedule").hexdigest()
MIGRATION_CHECKSUM_009 = hashlib.sha256(b"009_customisable_internal_assessments").hexdigest()
MIGRATION_CHECKSUM_010 = hashlib.sha256(b"010_subject_code_and_type").hexdigest()
MIGRATION_CHECKSUMS: Dict[int, str] = {
    1: MIGRATION_CHECKSUM_001,
    2: MIGRATION_CHECKSUM_002,
    3: MIGRATION_CHECKSUM_003,
    4: MIGRATION_CHECKSUM_004,
    5: MIGRATION_CHECKSUM_005,
    6: MIGRATION_CHECKSUM_006,
    7: MIGRATION_CHECKSUM_007,
    8: MIGRATION_CHECKSUM_008,
    9: MIGRATION_CHECKSUM_009,
    10: MIGRATION_CHECKSUM_010,
}


class MigrationError(RuntimeError):
    """Raised when database migration or integrity verification fails."""


# Tracks runtime migration state for fail-closed health checks
_migration_state: Dict[str, Any] = {
    "status": "pending",  # pending | ready | failed
    "version": 0,
    "error": None,
    "backup_path": None,
}


def get_migration_state() -> Dict[str, Any]:
    return dict(_migration_state)


def set_migration_state(
    status: str,
    version: int = 0,
    error: Optional[str] = None,
    backup_path: Optional[str] = None,
) -> None:
    _migration_state["status"] = status
    _migration_state["version"] = version
    _migration_state["error"] = error
    _migration_state["backup_path"] = backup_path


def _resolve_sqlite_path(engine: Engine) -> Optional[Path]:
    url = str(engine.url)
    if not url.startswith("sqlite"):
        return None
    db_name = engine.url.database
    if not db_name or db_name == ":memory:":
        return None
    return Path(db_name).resolve()


def _resolve_backup_dir(db_path: Path) -> Path:
    backup_dir = db_path.parent / "backups" / "pre_migration"
    backup_dir.mkdir(parents=True, exist_ok=True)
    return backup_dir


@contextmanager
def _migration_lock(db_path: Optional[Path]):
    """Prevents concurrent migration execution across processes for file-backed SQLite DBs."""
    if db_path is None:
        yield
        return

    lock_path = db_path.with_name(f"{db_path.name}.migrate.lock")
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    fh = open(lock_path, "a+b")
    try:
        if sys.platform == "win32":
            import msvcrt

            fh.seek(0)
            if fh.tell() == 0 and os.path.getsize(lock_path) == 0:
                fh.write(b"\0")
                fh.flush()
            fh.seek(0)
            msvcrt.locking(fh.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
        yield
    finally:
        try:
            if sys.platform == "win32":
                import msvcrt

                fh.seek(0)
                msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl

                fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
        except OSError:
            pass
        fh.close()


def create_sqlite_backup(src_path: Path, backup_dir: Optional[Path] = None, prefix: str = "campusos_pre_v1.1.0") -> Path:
    """
    Creates a consistent SQLite backup using sqlite3.Connection.backup(),
    safely checkpointing/including WAL journal data without overwriting prior backups.
    """
    if not src_path.exists():
        raise MigrationError(f"Source database does not exist for backup: {src_path}")

    target_dir = backup_dir or _resolve_backup_dir(src_path)
    target_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    dest_path = target_dir / f"{prefix}_{stamp}_{uuid.uuid4().hex[:8]}.db"

    src_conn = sqlite3.connect(str(src_path), timeout=30.0)
    dst_conn = sqlite3.connect(str(dest_path), timeout=30.0)
    try:
        src_conn.backup(dst_conn)
        dst_conn.commit()
    finally:
        dst_conn.close()
        src_conn.close()

    # Verify backup integrity before trusting it
    if not dest_path.exists() or dest_path.stat().st_size == 0:
        raise MigrationError(f"Pre-migration backup file is missing or empty: {dest_path}")

    check_conn = sqlite3.connect(str(dest_path), timeout=30.0)
    try:
        res = check_conn.execute("PRAGMA integrity_check").fetchone()
        if not res or res[0] != "ok":
            raise MigrationError(f"Pre-migration backup failed integrity_check: {res}")
    finally:
        check_conn.close()

    return dest_path


def restore_sqlite_backup(backup_path: Path, target_path: Path) -> None:
    """
    Restores a verified backup into target_path using sqlite3.Connection.backup()
    while preserving the original backup file intact.
    """
    if not backup_path.exists():
        raise MigrationError(f"Cannot restore: backup file missing at {backup_path}")

    # Remove stale WAL/SHM sidecars if target is closed
    for suffix in ("-wal", "-shm"):
        sidecar = Path(str(target_path) + suffix)
        if sidecar.exists():
            try:
                sidecar.unlink()
            except OSError:
                pass

    src_conn = sqlite3.connect(str(backup_path), timeout=30.0)
    dst_conn = sqlite3.connect(str(target_path), timeout=30.0)
    try:
        src_conn.backup(dst_conn)
        dst_conn.commit()
    finally:
        dst_conn.close()
        src_conn.close()


def _get_tables(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    return {r[0] for r in rows}


def _get_columns(conn: sqlite3.Connection, table_name: str) -> set[str]:
    rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    return {r[1] for r in rows}


def _parse_legacy_semester(raw_semester: Optional[str]) -> Tuple[str, int]:
    """Derives initial semester display name and number from StudentProfile.semester."""
    if raw_semester and raw_semester.strip():
        cleaned = raw_semester.strip()
        match = re.search(r"(\d+)", cleaned)
        sem_num = int(match.group(1)) if match else 1
        if sem_num < 1 or sem_num > 30:
            sem_num = 1
        if re.fullmatch(r"\d+", cleaned):
            return f"Semester {sem_num}", sem_num
        return cleaned[:120], sem_num
    return "Legacy Semester", 1


def _verify_v110_schema_and_integrity(conn: sqlite3.Connection) -> int:
    tables = _get_tables(conn)
    if "schema_migrations" in tables:
        mig_rows = conn.execute(
            "SELECT version, name, checksum FROM schema_migrations ORDER BY version ASC"
        ).fetchall()
        for row_ver, row_name, row_checksum in mig_rows:
            v = int(row_ver)
            if v > CURRENT_SCHEMA_VERSION:
                raise MigrationError(
                    f"Unsupported database schema version {v} (application supports up to {CURRENT_SCHEMA_VERSION})"
                )
            expected_checksum = MIGRATION_CHECKSUMS.get(v)
            if expected_checksum is None:
                raise MigrationError(f"Unknown recorded migration version {v} ({row_name})")
            if row_checksum != expected_checksum:
                raise MigrationError(
                    f"Migration checksum mismatch for version {v} ({row_name})"
                )

    required_tables = {
        "schema_migrations",
        "academic_regulation_profiles",
        "academic_regulation_versions",
        "semesters",
        "semester_academic_records",
        "subject_results",
        "internal_assessments",
        "subjects",
        "class_sessions",
        "assignments",
        "exams",
        "attendance_records",
        "calendar_events",
        "backup_history",
        "period_timings",
        "semester_schedule_days",
        "semester_milestones",
        "assessment_schemes",
        "assessment_components",
        "notes",
        "settings",
        "student_profile",
    }
    missing_tables = required_tables - tables
    if missing_tables:
        raise MigrationError(f"Missing required tables after migration: {sorted(missing_tables)}")

    subj_cols = _get_columns(conn, "subjects")
    note_cols = _get_columns(conn, "notes")
    sem_cols = _get_columns(conn, "semesters")
    prof_cols = _get_columns(conn, "student_profile")

    if "semester_id" not in subj_cols:
        raise MigrationError("subjects table is missing semester_id column")
    if "category" not in subj_cols or "rule_override_json" not in subj_cols:
        raise MigrationError("subjects table is missing Phase 2 academic rule columns")
    if "attendance_target_override" not in subj_cols:
        raise MigrationError("subjects table is missing Phase 4 attendance_target_override column")
    if "short_name" not in subj_cols or "subject_type" not in subj_cols:
        raise MigrationError("subjects table is missing v1.2.0 short_name/subject_type columns")
    exam_cols = _get_columns(conn, "exams")
    if "topics_json" not in exam_cols:
        raise MigrationError("exams table is missing v1.2.0 topics_json column")
    if "color" not in note_cols:
        raise MigrationError("notes table is missing v1.2.0 color column")
    subj_info = {row[1]: (row[2] or "").upper() for row in conn.execute("PRAGMA table_info(subjects)").fetchall()}
    if subj_info.get("credits") not in ("FLOAT", "REAL", "DOUBLE", "NUMERIC"):
        raise MigrationError(f"subjects.credits expected fractional FLOAT type, got {subj_info.get('credits')}")
    if "semester_id" not in note_cols:
        raise MigrationError("notes table is missing semester_id column")
    if "is_current" not in sem_cols:
        raise MigrationError("semesters table is missing is_current column")
    if "regulation_version_id" not in sem_cols:
        raise MigrationError("semesters table is missing regulation_version_id column")
    if "official_gpa" in sem_cols or "official_credits" in sem_cols:
        raise MigrationError("semesters table still contains legacy official_gpa/official_credits columns")
    if "total_semesters" not in prof_cols:
        raise MigrationError("student_profile table is missing total_semesters column")

    keys = _subject_unique_keys(conn)
    if ("semester_id", "code", "subject_type") not in keys or ("semester_id", "code") in keys:
        raise MigrationError("subjects table is missing the code/type uniqueness constraint")

    # Verify foreign key integrity
    fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
    if fk_errors:
        raise MigrationError(f"Foreign key integrity violations detected: {fk_errors[:5]}")

    # Verify single current semester invariant
    current_count = conn.execute("SELECT COUNT(*) FROM semesters WHERE is_current = 1").fetchone()[0]
    if current_count > 1:
        raise MigrationError(f"Invalid state: {current_count} semesters marked is_current=1")

    # Verify recorded migration version
    row = conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()
    version = int(row[0]) if row and row[0] is not None else 0
    if version < CURRENT_SCHEMA_VERSION:
        raise MigrationError(
            f"Incomplete or unrecorded migration: schema_migrations max version is {version}, expected {CURRENT_SCHEMA_VERSION}"
        )
    if version > CURRENT_SCHEMA_VERSION:
        raise MigrationError(
            f"Unsupported database schema version {version} (application supports up to {CURRENT_SCHEMA_VERSION})"
        )

    return version


def _record_all_baseline_migrations(conn: sqlite3.Connection) -> None:
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")
    for ver, name, checksum in (
        (1, "001_v1_1_0_academic_lifecycle", MIGRATION_CHECKSUM_001),
        (2, "002_v1_1_0_academic_rules", MIGRATION_CHECKSUM_002),
        (3, "003_v1_1_0_academic_performance", MIGRATION_CHECKSUM_003),
        (4, "004_v1_1_0_calendar_and_attendance", MIGRATION_CHECKSUM_004),
        (5, "005_v1_1_0_backup_history", MIGRATION_CHECKSUM_005),
        (6, "006_v1_2_0_design_overhaul", MIGRATION_CHECKSUM_006),
        (7, "007_profile_avatar_customisation", MIGRATION_CHECKSUM_007),
        (8, "008_customisable_timetable_schedule", MIGRATION_CHECKSUM_008),
        (9, "009_customisable_internal_assessments", MIGRATION_CHECKSUM_009),
        (10, "010_subject_code_and_type", MIGRATION_CHECKSUM_010),
    ):
        conn.execute(
            """
            INSERT OR IGNORE INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (?, ?, ?, ?)
            """,
            (ver, name, checksum, now_iso),
        )


def _apply_v1_0_to_v1_1_0(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 001 (v1.0.x -> v1.1.0) inside an explicit SQLite transaction.
    Preserves all primary keys, relationships, profile details, and onboarding state.
    """
    tables = _get_tables(conn)
    count_tables = [
        t for t in (
            "subjects",
            "class_sessions",
            "assignments",
            "exams",
            "attendance_records",
            "notes",
            "settings",
            "student_profile",
        )
        if t in tables
    ]
    pre_counts = {
        t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        for t in count_tables
    }

    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    else:
        # foreign_keys pragma must be updated outside transaction if already inside BEGIN IMMEDIATE;
        # we rebuild tables atomically and verify PRAGMA foreign_key_check before COMMIT.
        pass
    try:
        # Clean up any leftover staging tables from a previously crashed un-committed attempt
        conn.execute("DROP TABLE IF EXISTS subjects_v110")
        conn.execute("DROP TABLE IF EXISTS notes_v110")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                name VARCHAR(120) NOT NULL,
                checksum VARCHAR(64) NOT NULL,
                applied_at DATETIME NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semesters (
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
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_id ON semesters (id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_status ON semesters (status)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_is_current ON semesters (is_current)")
        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS uq_semesters_single_current
            ON semesters (is_current) WHERE is_current = 1
            """
        )

        if pre_step_hook:
            pre_step_hook("after_create_semesters")

        # Determine whether any legacy records or profile exist
        has_legacy_data = any(pre_counts.get(t, 0) > 0 for t in count_tables)
        initial_semester_id: Optional[int] = None

        existing_sem_count = conn.execute("SELECT COUNT(*) FROM semesters").fetchone()[0]
        if existing_sem_count > 0:
            row = conn.execute("SELECT id FROM semesters WHERE is_current = 1 ORDER BY id ASC LIMIT 1").fetchone()
            if not row:
                row = conn.execute("SELECT id FROM semesters ORDER BY id ASC LIMIT 1").fetchone()
            initial_semester_id = row[0] if row else None
        elif has_legacy_data:
            raw_sem = None
            raw_year = None
            if "student_profile" in tables:
                prof_row = conn.execute(
                    "SELECT semester, academic_year FROM student_profile ORDER BY id ASC LIMIT 1"
                ).fetchone()
                if prof_row:
                    raw_sem, raw_year = prof_row[0], prof_row[1]

            sem_name, sem_num = _parse_legacy_semester(raw_sem)
            acad_year = raw_year.strip() if isinstance(raw_year, str) and raw_year.strip() else None

            cur = conn.execute(
                """
                INSERT INTO semesters (
                    name, semester_number, academic_year, status, is_current,
                    is_legacy_migrated, is_historical_only, created_at, updated_at
                ) VALUES (?, ?, ?, 'active', 1, 1, 0, ?, ?)
                """,
                (sem_name, sem_num, acad_year, now_iso, now_iso),
            )
            initial_semester_id = cur.lastrowid

        # Rebuild subjects with semester_id and per-semester code uniqueness
        subj_cols = _get_columns(conn, "subjects")
        if "semester_id" not in subj_cols:
            if pre_counts.get("subjects", 0) > 0 and initial_semester_id is None:
                raise MigrationError("Cannot migrate subjects without an initial semester")

            conn.execute(
                """
                CREATE TABLE subjects_v110 (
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
                )
                """
            )
            if pre_counts.get("subjects", 0) > 0:
                conn.execute(
                    """
                    INSERT INTO subjects_v110 (
                        id, semester_id, name, code, description, color,
                        instructor, credits, created_at, updated_at
                    )
                    SELECT
                        id, ?, name, code, description, color,
                        instructor, credits, created_at, updated_at
                    FROM subjects
                    """,
                    (initial_semester_id,),
                )
            conn.execute("DROP TABLE subjects")
            conn.execute("ALTER TABLE subjects_v110 RENAME TO subjects")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_subjects_id ON subjects (id)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_subjects_semester_id ON subjects (semester_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_subjects_code ON subjects (code)")

        if pre_step_hook:
            pre_step_hook("after_rebuild_subjects")

        # Rebuild notes with semester_id (keeping nullable subject_id)
        if "notes" in tables:
            note_cols = _get_columns(conn, "notes")
            if "semester_id" not in note_cols:
                if pre_counts.get("notes", 0) > 0 and initial_semester_id is None:
                    raise MigrationError("Cannot migrate notes without an initial semester")

                conn.execute(
                    """
                    CREATE TABLE notes_v110 (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                        subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
                        title VARCHAR(255) NOT NULL,
                        content TEXT NOT NULL,
                        tags VARCHAR(255),
                        is_pinned BOOLEAN NOT NULL DEFAULT 0,
                        created_at DATETIME NOT NULL,
                        updated_at DATETIME NOT NULL
                    )
                    """
                )
                if pre_counts.get("notes", 0) > 0:
                    conn.execute(
                        """
                        INSERT INTO notes_v110 (
                            id, semester_id, subject_id, title, content, tags,
                            is_pinned, created_at, updated_at
                        )
                        SELECT
                            id, ?, subject_id, title, content, tags,
                            is_pinned, created_at, updated_at
                        FROM notes
                        """,
                        (initial_semester_id,),
                    )
                conn.execute("DROP TABLE notes")
                conn.execute("ALTER TABLE notes_v110 RENAME TO notes")
                conn.execute("CREATE INDEX IF NOT EXISTS ix_notes_id ON notes (id)")
                conn.execute("CREATE INDEX IF NOT EXISTS ix_notes_semester_id ON notes (semester_id)")
                conn.execute("CREATE INDEX IF NOT EXISTS ix_notes_subject_id ON notes (subject_id)")

        if pre_step_hook:
            pre_step_hook("after_rebuild_notes")

        # Extend student_profile safely without altering onboarding_completed
        if "student_profile" in tables:
            prof_cols = _get_columns(conn, "student_profile")
            if "total_semesters" not in prof_cols:
                conn.execute("ALTER TABLE student_profile ADD COLUMN total_semesters INTEGER")

        # Validate row counts before inserting v1.1.0 metadata or recording migration version
        for t, expected_count in pre_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}': expected {expected_count}, got {actual_count}"
                )

        # Flag one-time v1.1.0 migration notice for upgraded users who already completed onboarding
        if has_legacy_data and "student_profile" in tables and "settings" in tables:
            prof_onboarded = conn.execute(
                "SELECT onboarding_completed FROM student_profile ORDER BY id ASC LIMIT 1"
            ).fetchone()
            if prof_onboarded and bool(prof_onboarded[0]):
                conn.execute(
                    """
                    INSERT OR IGNORE INTO settings (key, value)
                    VALUES ('v110_migration_notice_pending', 'true')
                    """
                )

        # Validate foreign keys while still in transaction
        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration: {fk_errors[:5]}")

        # Validate every note with subject_id belongs to matching semester_id
        mismatch = conn.execute(
            """
            SELECT n.id FROM notes n
            JOIN subjects s ON n.subject_id = s.id
            WHERE n.semester_id != s.semester_id
            LIMIT 1
            """
        ).fetchone()
        if mismatch:
            raise MigrationError(f"Note {mismatch[0]} semester_id mismatches its subject semester_id")

        if pre_step_hook:
            pre_step_hook("before_record_version")

        # Record migration 001 ONLY after all schema, count, and FK validations succeed
        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (1, '001_v1_1_0_academic_lifecycle', ?, ?)
            """,
            (MIGRATION_CHECKSUM_001, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_006_design_overhaul(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 006 (v1.1.0 -> v1.2.0 Design & Experience Overhaul):
      - Adds subjects.short_name and subjects.subject_type
      - Adds exams.topics_json
      - Adds notes.color
      - Creates period_timings and semester_milestones tables
      - Preserves all existing rows and verifies FK integrity
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    else:
        conn.execute("PRAGMA foreign_keys=OFF")

    try:
        before_counts = {
            t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            for t in ("semesters", "subjects", "exams", "notes", "assignments", "attendance_records")
        }

        subj_cols = _get_columns(conn, "subjects")
        if "short_name" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN short_name VARCHAR(24)")
        if "subject_type" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN subject_type VARCHAR(20) NOT NULL DEFAULT 'theory'")

        exam_cols = _get_columns(conn, "exams")
        if "topics_json" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN topics_json TEXT")

        note_cols = _get_columns(conn, "notes")
        if "color" not in note_cols:
            conn.execute("ALTER TABLE notes ADD COLUMN color VARCHAR(20)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS period_timings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label VARCHAR(60) NOT NULL,
                start_time VARCHAR(10) NOT NULL,
                end_time VARCHAR(10) NOT NULL,
                kind VARCHAR(20) NOT NULL DEFAULT 'class',
                sort_order INTEGER NOT NULL DEFAULT 0
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semester_milestones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                title VARCHAR(120) NOT NULL,
                target_date VARCHAR(20),
                is_completed BOOLEAN NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semester_milestones_semester_id ON semester_milestones (semester_id)")

        for t, expected_count in before_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 006: expected {expected_count}, got {actual_count}"
                )

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 006: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_6")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (6, '006_v1_2_0_design_overhaul', ?, ?)
            """,
            (MIGRATION_CHECKSUM_006, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_002_academic_rules(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 002 (Phase 1 -> Phase 2 Academic Rules Engine & fractional credits)
    inside an explicit SQLite transaction, preserving all existing integer subject credits and IDs.
    """
    tables = _get_tables(conn)
    count_tables = [
        t for t in (
            "semesters",
            "subjects",
            "class_sessions",
            "assignments",
            "exams",
            "attendance_records",
            "notes",
            "settings",
            "student_profile",
        )
        if t in tables
    ]
    pre_counts = {
        t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        for t in count_tables
    }
    pre_credits = {
        row[0]: row[1]
        for row in conn.execute("SELECT id, credits FROM subjects ORDER BY id").fetchall()
    }

    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    try:
        conn.execute("DROP TABLE IF EXISTS subjects_v2")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS academic_regulation_profiles (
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
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_academic_regulation_profiles_id ON academic_regulation_profiles (id)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS academic_regulation_versions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL REFERENCES academic_regulation_profiles(id) ON DELETE CASCADE,
                version_number INTEGER NOT NULL,
                version_label VARCHAR(60),
                is_locked BOOLEAN NOT NULL DEFAULT 0,
                rules_json TEXT NOT NULL,
                notes TEXT,
                created_at DATETIME NOT NULL,
                CONSTRAINT uq_reg_profile_version UNIQUE (profile_id, version_number)
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_academic_regulation_versions_id ON academic_regulation_versions (id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_academic_regulation_versions_profile_id ON academic_regulation_versions (profile_id)")

        sem_cols = _get_columns(conn, "semesters")
        if "regulation_version_id" not in sem_cols:
            conn.execute(
                "ALTER TABLE semesters ADD COLUMN regulation_version_id INTEGER REFERENCES academic_regulation_versions(id) ON DELETE RESTRICT"
            )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_regulation_version_id ON semesters (regulation_version_id)")

        # Rebuild subjects to convert credits from INTEGER -> FLOAT (preserving all integer values verbatim)
        # and add Phase 2 course category + subject rule override columns while keeping primary keys & FKs intact.
        conn.execute(
            """
            CREATE TABLE subjects_v2 (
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
            )
            """
        )
        conn.execute(
            """
            INSERT INTO subjects_v2 (
                id, semester_id, name, code, description, color, instructor,
                credits, category, rule_override_json, created_at, updated_at
            )
            SELECT
                id, semester_id, name, code, description, color, instructor,
                CAST(credits AS FLOAT), 'theory', NULL, created_at, updated_at
            FROM subjects
            """
        )
        conn.execute("DROP TABLE subjects")
        conn.execute("ALTER TABLE subjects_v2 RENAME TO subjects")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_subjects_id ON subjects (id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_subjects_semester_id ON subjects (semester_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_subjects_code ON subjects (code)")

        # Validate row counts and preserved credit values
        for t, expected_count in pre_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 002: expected {expected_count}, got {actual_count}"
                )

        for sid, old_cred in pre_credits.items():
            row = conn.execute("SELECT credits FROM subjects WHERE id = ?", (sid,)).fetchone()
            if not row or float(row[0]) != float(old_cred):
                raise MigrationError(f"Credit preservation check failed for subject id={sid}")

        # Validate FK integrity before committing
        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 002: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_2")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (2, '002_v1_1_0_academic_rules', ?, ?)
            """,
            (MIGRATION_CHECKSUM_002, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_006_design_overhaul(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 006 (v1.1.0 -> v1.2.0 Design & Experience Overhaul):
      - Adds subjects.short_name and subjects.subject_type
      - Adds exams.topics_json
      - Adds notes.color
      - Creates period_timings and semester_milestones tables
      - Preserves all existing rows and verifies FK integrity
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    else:
        conn.execute("PRAGMA foreign_keys=OFF")

    try:
        before_counts = {
            t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            for t in ("semesters", "subjects", "exams", "notes", "assignments", "attendance_records")
        }

        subj_cols = _get_columns(conn, "subjects")
        if "short_name" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN short_name VARCHAR(24)")
        if "subject_type" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN subject_type VARCHAR(20) NOT NULL DEFAULT 'theory'")

        exam_cols = _get_columns(conn, "exams")
        if "topics_json" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN topics_json TEXT")

        note_cols = _get_columns(conn, "notes")
        if "color" not in note_cols:
            conn.execute("ALTER TABLE notes ADD COLUMN color VARCHAR(20)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS period_timings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label VARCHAR(60) NOT NULL,
                start_time VARCHAR(10) NOT NULL,
                end_time VARCHAR(10) NOT NULL,
                kind VARCHAR(20) NOT NULL DEFAULT 'class',
                sort_order INTEGER NOT NULL DEFAULT 0
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semester_milestones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                title VARCHAR(120) NOT NULL,
                target_date VARCHAR(20),
                is_completed BOOLEAN NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semester_milestones_semester_id ON semester_milestones (semester_id)")

        for t, expected_count in before_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 006: expected {expected_count}, got {actual_count}"
                )

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 006: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_6")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (6, '006_v1_2_0_design_overhaul', ?, ?)
            """,
            (MIGRATION_CHECKSUM_006, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_003_academic_performance(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 003 (Phase 2 -> Phase 3 Academic Performance, Results & Internal Marks)
    inside an explicit SQLite transaction:
      1. Creates semester_academic_records, subject_results, and internal_assessments.
      2. Migrates all existing Semester.official_gpa & Semester.official_credits into
         semester_academic_records without data loss.
      3. Rebuilds semesters table without redundant official_gpa/official_credits columns
         so SemesterAcademicRecord is the single authoritative source of truth.
    """
    tables = _get_tables(conn)
    count_tables = [
        t for t in (
            "academic_regulation_profiles",
            "academic_regulation_versions",
            "semesters",
            "subjects",
            "class_sessions",
            "assignments",
            "exams",
            "attendance_records",
            "notes",
            "settings",
            "student_profile",
        )
        if t in tables
    ]
    pre_counts = {
        t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        for t in count_tables
    }

    sem_cols = _get_columns(conn, "semesters")
    has_legacy_official_cols = "official_gpa" in sem_cols or "official_credits" in sem_cols
    expected_historical_records: Dict[int, Tuple[Optional[float], Optional[float]]] = {}
    if has_legacy_official_cols:
        for sid, ogpa, ocred, is_hist in conn.execute(
            "SELECT id, official_gpa, official_credits, is_historical_only FROM semesters ORDER BY id"
        ).fetchall():
            if ogpa is not None or ocred is not None or bool(is_hist):
                expected_historical_records[int(sid)] = (ogpa, ocred)

    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    try:
        conn.execute("DROP TABLE IF EXISTS semesters_v3")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semester_academic_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL UNIQUE REFERENCES semesters(id) ON DELETE CASCADE,
                official_gpa FLOAT,
                official_cgpa FLOAT,
                official_earned_credits FLOAT,
                official_attempted_credits FLOAT,
                official_internal_marks_note TEXT,
                is_official_confirmed BOOLEAN NOT NULL DEFAULT 0,
                is_historical_rounded BOOLEAN NOT NULL DEFAULT 0,
                notes TEXT,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semester_academic_records_id ON semester_academic_records (id)")
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS ix_semester_academic_records_semester_id ON semester_academic_records (semester_id)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS subject_results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
                canonical_course_key VARCHAR(60),
                linked_previous_result_id INTEGER REFERENCES subject_results(id) ON DELETE SET NULL,
                attempt_number INTEGER NOT NULL DEFAULT 1,
                attempt_type VARCHAR(30) NOT NULL DEFAULT 'regular',
                exam_date VARCHAR(20),
                credits FLOAT NOT NULL,
                internal_marks_obtained FLOAT,
                internal_marks_max FLOAT,
                external_marks_obtained FLOAT,
                external_marks_max FLOAT,
                total_marks_obtained FLOAT,
                total_marks_max FLOAT,
                total_percentage FLOAT,
                grade_letter VARCHAR(16),
                grade_point FLOAT,
                is_passed BOOLEAN,
                is_absent BOOLEAN NOT NULL DEFAULT 0,
                is_official BOOLEAN NOT NULL DEFAULT 0,
                result_status VARCHAR(30) NOT NULL DEFAULT 'pending',
                notes TEXT,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_subject_results_id ON subject_results (id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_subject_results_semester_id ON subject_results (semester_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_subject_results_subject_id ON subject_results (subject_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_subject_results_canonical_course_key ON subject_results (canonical_course_key)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS internal_assessments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
                exam_id INTEGER REFERENCES exams(id) ON DELETE SET NULL,
                assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL,
                title VARCHAR(200) NOT NULL,
                category VARCHAR(60) NOT NULL DEFAULT 'continuous_assessment',
                assessment_date VARCHAR(20),
                max_marks FLOAT NOT NULL,
                obtained_marks FLOAT,
                weight FLOAT,
                status VARCHAR(20) NOT NULL DEFAULT 'upcoming',
                counts_toward_internal BOOLEAN NOT NULL DEFAULT 1,
                is_official BOOLEAN NOT NULL DEFAULT 0,
                notes TEXT,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_internal_assessments_id ON internal_assessments (id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_internal_assessments_semester_id ON internal_assessments (semester_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_internal_assessments_subject_id ON internal_assessments (subject_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_internal_assessments_exam_id ON internal_assessments (exam_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_internal_assessments_assignment_id ON internal_assessments (assignment_id)")

        # Consolidate historical Semester.official_gpa / Semester.official_credits into semester_academic_records
        for sid, (ogpa, ocred) in expected_historical_records.items():
            is_conf = 1 if (ogpa is not None or ocred is not None) else 0
            is_hist_round = 1 if ogpa is not None else 0
            conn.execute(
                """
                INSERT OR IGNORE INTO semester_academic_records (
                    semester_id, official_gpa, official_earned_credits,
                    is_official_confirmed, is_historical_rounded,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (sid, ogpa, ocred, is_conf, is_hist_round, now_iso, now_iso),
            )

        # Rebuild semesters without redundant official_gpa / official_credits columns
        if has_legacy_official_cols:
            conn.execute(
                """
                CREATE TABLE semesters_v3 (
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
                    regulation_version_id INTEGER REFERENCES academic_regulation_versions(id) ON DELETE RESTRICT,
                    notes TEXT,
                    archived_at DATETIME,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
                """
            )
            conn.execute(
                """
                INSERT INTO semesters_v3 (
                    id, name, semester_number, academic_year, start_date, end_date,
                    status, is_current, is_legacy_migrated, is_historical_only,
                    regulation_version_id, notes, archived_at, created_at, updated_at
                )
                SELECT
                    id, name, semester_number, academic_year, start_date, end_date,
                    status, is_current, is_legacy_migrated, is_historical_only,
                    regulation_version_id, notes, archived_at, created_at, updated_at
                FROM semesters
                """
            )
            conn.execute("DROP TABLE semesters")
            conn.execute("ALTER TABLE semesters_v3 RENAME TO semesters")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_id ON semesters (id)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_status ON semesters (status)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_is_current ON semesters (is_current)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_semesters_regulation_version_id ON semesters (regulation_version_id)")
            conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_semesters_single_current ON semesters(is_current) WHERE is_current = 1"
            )

        # Validate row counts and preserved official records
        for t, expected_count in pre_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 003: expected {expected_count}, got {actual_count}"
                )

        for sid, (ogpa, ocred) in expected_historical_records.items():
            row = conn.execute(
                "SELECT official_gpa, official_earned_credits FROM semester_academic_records WHERE semester_id = ?",
                (sid,),
            ).fetchone()
            if not row or row[0] != ogpa or row[1] != ocred:
                raise MigrationError(f"Historical official GPA migration check failed for semester_id={sid}")

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 003: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_3")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (3, '003_v1_1_0_academic_performance', ?, ?)
            """,
            (MIGRATION_CHECKSUM_003, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_006_design_overhaul(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 006 (v1.1.0 -> v1.2.0 Design & Experience Overhaul):
      - Adds subjects.short_name and subjects.subject_type
      - Adds exams.topics_json
      - Adds notes.color
      - Creates period_timings and semester_milestones tables
      - Preserves all existing rows and verifies FK integrity
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    else:
        conn.execute("PRAGMA foreign_keys=OFF")

    try:
        before_counts = {
            t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            for t in ("semesters", "subjects", "exams", "notes", "assignments", "attendance_records")
        }

        subj_cols = _get_columns(conn, "subjects")
        if "short_name" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN short_name VARCHAR(24)")
        if "subject_type" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN subject_type VARCHAR(20) NOT NULL DEFAULT 'theory'")

        exam_cols = _get_columns(conn, "exams")
        if "topics_json" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN topics_json TEXT")

        note_cols = _get_columns(conn, "notes")
        if "color" not in note_cols:
            conn.execute("ALTER TABLE notes ADD COLUMN color VARCHAR(20)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS period_timings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label VARCHAR(60) NOT NULL,
                start_time VARCHAR(10) NOT NULL,
                end_time VARCHAR(10) NOT NULL,
                kind VARCHAR(20) NOT NULL DEFAULT 'class',
                sort_order INTEGER NOT NULL DEFAULT 0
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semester_milestones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                title VARCHAR(120) NOT NULL,
                target_date VARCHAR(20),
                is_completed BOOLEAN NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semester_milestones_semester_id ON semester_milestones (semester_id)")

        for t, expected_count in before_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 006: expected {expected_count}, got {actual_count}"
                )

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 006: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_6")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (6, '006_v1_2_0_design_overhaul', ?, ?)
            """,
            (MIGRATION_CHECKSUM_006, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_004_calendar_and_attendance(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 004 (Phase 3 -> Phase 4 Unified Calendar & Attendance Enhancements)
    inside an explicit SQLite transaction:
      1. Creates calendar_events table for user holidays, milestones, cancelled sessions, & personal events.
      2. Adds nullable Subject.attendance_target_override column for per-subject thresholds.
      3. Preserves all existing rows and verifies foreign-key integrity.
    """
    tables = _get_tables(conn)
    count_tables = [
        t for t in (
            "academic_regulation_profiles",
            "academic_regulation_versions",
            "semesters",
            "semester_academic_records",
            "subject_results",
            "internal_assessments",
            "subjects",
            "class_sessions",
            "assignments",
            "exams",
            "attendance_records",
            "notes",
            "settings",
            "student_profile",
        )
        if t in tables
    ]
    pre_counts = {
        t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        for t in count_tables
    }
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS calendar_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
                title VARCHAR(200) NOT NULL,
                event_type VARCHAR(30) NOT NULL DEFAULT 'personal',
                event_date VARCHAR(20) NOT NULL,
                end_date VARCHAR(20),
                start_time VARCHAR(10),
                end_time VARCHAR(10),
                is_all_day BOOLEAN NOT NULL DEFAULT 1,
                location VARCHAR(120),
                description TEXT,
                color VARCHAR(20),
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_calendar_events_id ON calendar_events (id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_calendar_events_semester_id ON calendar_events (semester_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_calendar_events_subject_id ON calendar_events (subject_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_calendar_events_event_date ON calendar_events (event_date)")

        subj_cols = _get_columns(conn, "subjects")
        if "attendance_target_override" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN attendance_target_override FLOAT")

        for t, expected_count in pre_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 004: expected {expected_count}, got {actual_count}"
                )

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 004: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_4")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (4, '004_v1_1_0_calendar_and_attendance', ?, ?)
            """,
            (MIGRATION_CHECKSUM_004, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_006_design_overhaul(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 006 (v1.1.0 -> v1.2.0 Design & Experience Overhaul):
      - Adds subjects.short_name and subjects.subject_type
      - Adds exams.topics_json
      - Adds notes.color
      - Creates period_timings and semester_milestones tables
      - Preserves all existing rows and verifies FK integrity
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    else:
        conn.execute("PRAGMA foreign_keys=OFF")

    try:
        before_counts = {
            t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            for t in ("semesters", "subjects", "exams", "notes", "assignments", "attendance_records")
        }

        subj_cols = _get_columns(conn, "subjects")
        if "short_name" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN short_name VARCHAR(24)")
        if "subject_type" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN subject_type VARCHAR(20) NOT NULL DEFAULT 'theory'")

        exam_cols = _get_columns(conn, "exams")
        if "topics_json" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN topics_json TEXT")

        note_cols = _get_columns(conn, "notes")
        if "color" not in note_cols:
            conn.execute("ALTER TABLE notes ADD COLUMN color VARCHAR(20)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS period_timings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label VARCHAR(60) NOT NULL,
                start_time VARCHAR(10) NOT NULL,
                end_time VARCHAR(10) NOT NULL,
                kind VARCHAR(20) NOT NULL DEFAULT 'class',
                sort_order INTEGER NOT NULL DEFAULT 0
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semester_milestones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                title VARCHAR(120) NOT NULL,
                target_date VARCHAR(20),
                is_completed BOOLEAN NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semester_milestones_semester_id ON semester_milestones (semester_id)")

        for t, expected_count in before_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 006: expected {expected_count}, got {actual_count}"
                )

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 006: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_6")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (6, '006_v1_2_0_design_overhaul', ?, ?)
            """,
            (MIGRATION_CHECKSUM_006, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_005_backup_history(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 005 (Phase 4 -> Phase 5 Local Backup History Ledger)
    inside an explicit SQLite transaction without altering any academic records.
    """
    tables = _get_tables(conn)
    count_tables = [
        t for t in (
            "academic_regulation_profiles",
            "academic_regulation_versions",
            "semesters",
            "semester_academic_records",
            "subject_results",
            "internal_assessments",
            "subjects",
            "class_sessions",
            "assignments",
            "exams",
            "attendance_records",
            "calendar_events",
            "notes",
            "settings",
            "student_profile",
        )
        if t in tables
    ]
    pre_counts = {
        t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        for t in count_tables
    }
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS backup_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                backup_type VARCHAR(30) NOT NULL,
                format_type VARCHAR(20) NOT NULL DEFAULT 'sqlite',
                file_path VARCHAR(500) NOT NULL,
                file_size_bytes INTEGER NOT NULL DEFAULT 0,
                checksum VARCHAR(64) NOT NULL,
                schema_version INTEGER NOT NULL DEFAULT 5,
                is_protected BOOLEAN NOT NULL DEFAULT 1,
                status VARCHAR(20) NOT NULL DEFAULT 'verified',
                notes TEXT,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_backup_history_id ON backup_history (id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_backup_history_backup_type ON backup_history (backup_type)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_backup_history_created_at ON backup_history (created_at)")

        for t, expected_count in pre_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 005: expected {expected_count}, got {actual_count}"
                )

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 005: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_5")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (5, '005_v1_1_0_backup_history', ?, ?)
            """,
            (MIGRATION_CHECKSUM_005, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_006_design_overhaul(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 006 (v1.1.0 -> v1.2.0 Design & Experience Overhaul):
      - Adds subjects.short_name and subjects.subject_type
      - Adds exams.topics_json
      - Adds notes.color
      - Creates period_timings and semester_milestones tables
      - Preserves all existing rows and verifies FK integrity
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")

    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")
    else:
        conn.execute("PRAGMA foreign_keys=OFF")

    try:
        before_counts = {
            t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            for t in ("semesters", "subjects", "exams", "notes", "assignments", "attendance_records")
        }

        subj_cols = _get_columns(conn, "subjects")
        if "short_name" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN short_name VARCHAR(24)")
        if "subject_type" not in subj_cols:
            conn.execute("ALTER TABLE subjects ADD COLUMN subject_type VARCHAR(20) NOT NULL DEFAULT 'theory'")

        exam_cols = _get_columns(conn, "exams")
        if "topics_json" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN topics_json TEXT")

        note_cols = _get_columns(conn, "notes")
        if "color" not in note_cols:
            conn.execute("ALTER TABLE notes ADD COLUMN color VARCHAR(20)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS period_timings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label VARCHAR(60) NOT NULL,
                start_time VARCHAR(10) NOT NULL,
                end_time VARCHAR(10) NOT NULL,
                kind VARCHAR(20) NOT NULL DEFAULT 'class',
                sort_order INTEGER NOT NULL DEFAULT 0
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semester_milestones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                title VARCHAR(120) NOT NULL,
                target_date VARCHAR(20),
                is_completed BOOLEAN NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_semester_milestones_semester_id ON semester_milestones (semester_id)")

        for t, expected_count in before_counts.items():
            actual_count = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if actual_count != expected_count:
                raise MigrationError(
                    f"Row count mismatch on '{t}' during migration 006: expected {expected_count}, got {actual_count}"
                )

        conn.execute("PRAGMA foreign_keys=ON")
        fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_errors:
            raise MigrationError(f"Foreign key integrity violations after migration 006: {fk_errors[:5]}")

        if pre_step_hook:
            pre_step_hook("before_record_version_6")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (6, '006_v1_2_0_design_overhaul', ?, ?)
            """,
            (MIGRATION_CHECKSUM_006, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_007_profile_avatar(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 007 (v1.2.0 profile picture customisation):
    - Adds avatar_mode, avatar_id, avatar_initials_color, avatar_image_data to student_profile.
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")
    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")

    try:
        cols = _get_columns(conn, "student_profile")
        if "avatar_mode" not in cols:
            conn.execute(
                "ALTER TABLE student_profile ADD COLUMN avatar_mode VARCHAR(20) NOT NULL DEFAULT 'initials'"
            )
        if "avatar_id" not in cols:
            conn.execute("ALTER TABLE student_profile ADD COLUMN avatar_id VARCHAR(80)")
        if "avatar_initials_color" not in cols:
            conn.execute(
                "ALTER TABLE student_profile ADD COLUMN avatar_initials_color VARCHAR(20) NOT NULL DEFAULT '#2F3A8F'"
            )
        if "avatar_image_data" not in cols:
            conn.execute("ALTER TABLE student_profile ADD COLUMN avatar_image_data TEXT")

        if pre_step_hook:
            pre_step_hook("before_record_version_7")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (7, '007_profile_avatar_customisation', ?, ?)
            """,
            (MIGRATION_CHECKSUM_007, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_008_customisable_timetable_schedule(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 008 (v1.2.0 customisable timetable structure):
    - Adds semester_id and day_of_week columns to period_timings.
    - Creates semester_schedule_days table for non-teaching day configuration.
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")
    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")

    try:
        cols = _get_columns(conn, "period_timings")
        if "semester_id" not in cols:
            conn.execute(
                "ALTER TABLE period_timings ADD COLUMN semester_id INTEGER REFERENCES semesters(id) ON DELETE CASCADE"
            )
        if "day_of_week" not in cols:
            conn.execute(
                "ALTER TABLE period_timings ADD COLUMN day_of_week INTEGER"
            )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS semester_schedule_days (
                id INTEGER PRIMARY KEY,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                day_of_week INTEGER NOT NULL,
                is_non_teaching BOOLEAN NOT NULL DEFAULT 0,
                CONSTRAINT uq_semester_schedule_day UNIQUE (semester_id, day_of_week)
            )
            """
        )

        if pre_step_hook:
            pre_step_hook("before_record_version_8")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (8, '008_customisable_timetable_schedule', ?, ?)
            """,
            (MIGRATION_CHECKSUM_008, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _apply_009_customisable_assessments(
    conn: sqlite3.Connection,
    pre_step_hook: Optional[Callable[[str], None]] = None,
    in_transaction: bool = False,
    commit: bool = True,
) -> None:
    """
    Executes migration 009 (v1.2.0 customisable internal assessments):
    - Creates assessment_schemes and assessment_components tables.
    - Adds nullable component_id column to internal_assessments.
    """
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S.%f")
    if not in_transaction:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN IMMEDIATE")

    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS assessment_schemes (
                id INTEGER PRIMARY KEY,
                semester_id INTEGER REFERENCES semesters(id) ON DELETE CASCADE,
                subject_category VARCHAR(40),
                subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
                template_name VARCHAR(120),
                calculation_method VARCHAR(40) NOT NULL DEFAULT 'sum_applicable',
                best_n_count INTEGER,
                final_max_marks FLOAT NOT NULL DEFAULT 100.0,
                rounding_mode VARCHAR(20) NOT NULL DEFAULT 'half_up',
                min_passing_marks FLOAT,
                manual_final_only BOOLEAN NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS assessment_components (
                id INTEGER PRIMARY KEY,
                scheme_id INTEGER NOT NULL REFERENCES assessment_schemes(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                component_type VARCHAR(40) NOT NULL DEFAULT 'exam',
                max_marks FLOAT NOT NULL DEFAULT 100.0,
                weight FLOAT,
                is_required BOOLEAN NOT NULL DEFAULT 1,
                is_included BOOLEAN NOT NULL DEFAULT 1,
                is_enabled BOOLEAN NOT NULL DEFAULT 1,
                is_archived BOOLEAN NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        ia_cols = _get_columns(conn, "internal_assessments")
        if "component_id" not in ia_cols:
            conn.execute(
                "ALTER TABLE internal_assessments ADD COLUMN component_id INTEGER REFERENCES assessment_components(id) ON DELETE SET NULL"
            )

        if pre_step_hook:
            pre_step_hook("before_record_version_9")

        conn.execute(
            """
            INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (9, '009_customisable_internal_assessments', ?, ?)
            """,
            (MIGRATION_CHECKSUM_009, now_iso),
        )
        if commit:
            conn.execute("COMMIT")
            conn.execute("PRAGMA foreign_keys=ON")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise



def _subject_unique_keys(conn: sqlite3.Connection) -> set:
    return {
        tuple(col[2] for col in conn.execute("PRAGMA index_info(" + '"' + row[1].replace('"', '""') + '")'))
        for row in conn.execute("PRAGMA index_list(subjects)")
        if row[2] and not row[4]
    }


def _apply_010_subject_code_and_type(conn: sqlite3.Connection, pre_step_hook=None) -> None:
    """Rebuild the subjects table inside the existing migration transaction.
    Child foreign keys continue to reference the original table name and IDs.
    """
    keys = _subject_unique_keys(conn)
    if ("semester_id", "code") in keys or ("semester_id", "code", "subject_type") not in keys:
        conn.execute("""
            CREATE TABLE subjects_v10 (
                id INTEGER PRIMARY KEY,
                semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                name VARCHAR(120) NOT NULL,
                code VARCHAR(30) NOT NULL,
                short_name VARCHAR(24),
                subject_type VARCHAR(20) NOT NULL DEFAULT 'theory',
                description TEXT,
                color VARCHAR(20) NOT NULL DEFAULT '#6366F1',
                instructor VARCHAR(120),
                credits FLOAT NOT NULL DEFAULT 3.0,
                category VARCHAR(60) NOT NULL DEFAULT 'theory',
                rule_override_json TEXT,
                attendance_target_override FLOAT,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                CONSTRAINT uq_subject_semester_code_type UNIQUE (semester_id, code, subject_type)
            )
        """)
        columns = "id, semester_id, name, code, short_name, subject_type, description, color, instructor, credits, category, rule_override_json, attendance_target_override, created_at, updated_at"
        conn.execute(f"INSERT INTO subjects_v10 ({columns}) SELECT {columns} FROM subjects")
        conn.execute("DROP TABLE subjects")
        conn.execute("ALTER TABLE subjects_v10 RENAME TO subjects")
        for column in ("id", "semester_id", "code"):
            conn.execute(f"CREATE INDEX ix_subjects_{column} ON subjects ({column})")

    if pre_step_hook:
        pre_step_hook("before_record_version_10")
    conn.execute(
        "INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (10, ?, ?, ?)",
        ("010_subject_code_and_type", MIGRATION_CHECKSUM_010, datetime.utcnow().isoformat()),
    )


def _acquire_locked_backup_and_txn(
    db_path: Path,
    backup_dir: Optional[Path] = None,
    prefix: str = "campusos_pre_v1.1.0",
    pre_step_hook: Optional[Callable[[str], None]] = None,
) -> Tuple[sqlite3.Connection, Path]:
    """
    Creates a consistent pre-migration SQLite backup and acquires an exclusive BEGIN IMMEDIATE
    write transaction while verifying via PRAGMA data_version that no external writer committed
    between backup creation and lock acquisition.
    """
    watch_conn = sqlite3.connect(str(db_path), timeout=5.0)
    try:
        for attempt in range(5):
            dv_before = watch_conn.execute("PRAGMA data_version").fetchone()[0]
            created_backup = create_sqlite_backup(db_path, backup_dir=backup_dir, prefix=prefix)

            if pre_step_hook:
                pre_step_hook(f"after_backup_attempt_{attempt}")

            mig_conn = sqlite3.connect(str(db_path), timeout=10.0, isolation_level=None)
            try:
                mig_conn.execute("PRAGMA foreign_keys=OFF")
                mig_conn.execute("BEGIN IMMEDIATE")
                dv_after = watch_conn.execute("PRAGMA data_version").fetchone()[0]
                if dv_after == dv_before:
                    return mig_conn, created_backup
                mig_conn.execute("ROLLBACK")
            except Exception:
                try:
                    mig_conn.execute("ROLLBACK")
                except sqlite3.Error:
                    pass
                mig_conn.close()
                raise
            mig_conn.close()
            # External writer committed in the millisecond between backup and BEGIN IMMEDIATE;
            # replace the superseded snapshot and retry cleanly.
            try:
                created_backup.unlink(missing_ok=True)
            except OSError:
                pass

        raise MigrationError(
            "Unable to acquire consistent pre-migration snapshot due to continuous external database writes."
        )
    finally:
        watch_conn.close()


def ensure_database_migrated(
    engine: Engine,
    backup_dir: Optional[Path] = None,
    pre_step_hook: Optional[Callable[[str], None]] = None,
) -> Dict[str, Any]:
    """
    Ensures the SQLite database schema is initialized and migrated to CURRENT_SCHEMA_VERSION.
    Safe for repeated calls, empty DBs, and v1.0.x upgrades. Fails closed on errors.
    """
    db_path = _resolve_sqlite_path(engine)
    if db_path is None:
        # Non-SQLite or :memory: fallback (used only in isolated in-memory unit tests)
        Base.metadata.create_all(bind=engine)
        set_migration_state("ready", CURRENT_SCHEMA_VERSION)
        return {"action": "memory_init", "version": CURRENT_SCHEMA_VERSION, "backup_path": None}

    with _migration_lock(db_path):
        # Ensure all SQLAlchemy pooled connections are closed before direct sqlite3 inspection/DDL
        engine.dispose()

        conn = sqlite3.connect(str(db_path), timeout=30.0, isolation_level=None)
        try:
            tables = _get_tables(conn)
        finally:
            conn.close()

        # Case 1: Brand new / empty database file, or empty tables pre-created by Base.metadata.create_all()
        if not tables or (tables == {"schema_migrations"}):
            Base.metadata.create_all(bind=engine)
            engine.dispose()
            verify_conn = sqlite3.connect(str(db_path), timeout=30.0)
            try:
                _record_all_baseline_migrations(verify_conn)
                verify_conn.commit()
                version = _verify_v110_schema_and_integrity(verify_conn)
            finally:
                verify_conn.close()
            set_migration_state("ready", version)
            return {"action": "fresh_init", "version": version, "backup_path": None}

        # Case 2: Existing database — inspect migration status
        conn = sqlite3.connect(str(db_path), timeout=30.0)
        try:
            current_version = 0
            if "schema_migrations" in tables:
                rows = conn.execute(
                    "SELECT version, name, checksum FROM schema_migrations ORDER BY version ASC"
                ).fetchall()
                for row_ver, row_name, row_checksum in rows:
                    v = int(row_ver)
                    if v > CURRENT_SCHEMA_VERSION:
                        msg = (
                            f"Unsupported database schema version {v} "
                            f"(application supports up to {CURRENT_SCHEMA_VERSION})"
                        )
                        set_migration_state("failed", v, msg)
                        raise MigrationError(msg)
                    expected_checksum = MIGRATION_CHECKSUMS.get(v)
                    if expected_checksum is None or row_checksum != expected_checksum:
                        msg = f"Migration checksum mismatch for version {v} ({row_name})"
                        set_migration_state("failed", v, msg)
                        raise MigrationError(msg)
                    if v > current_version:
                        current_version = v

            # Detect partially migrated or un-stamped v1.1.0 schema
            if current_version == 0 and "subjects" in tables:
                subj_cols = _get_columns(conn, "subjects")
                if "semester_id" in subj_cols:
                    if "semesters" not in tables or "notes" not in tables or "semester_id" not in _get_columns(conn, "notes"):
                        msg = "Partially migrated database detected (subjects.semester_id present without complete v1.1.0 schema)."
                        set_migration_state("failed", 0, msg)
                        raise MigrationError(msg)

                    # If all v1.1.0 tables exist and are completely empty (e.g., Base.metadata.create_all() in tests), stamp v1
                    total_rows = sum(
                        conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                        for t in ("semesters", "subjects", "notes", "student_profile", "settings")
                        if t in tables
                    )
                    if total_rows == 0:
                        _record_all_baseline_migrations(conn)
                        conn.commit()
                        version = _verify_v110_schema_and_integrity(conn)
                        set_migration_state("ready", version)
                        return {"action": "fresh_init", "version": version, "backup_path": None}

                    msg = "Partially migrated database detected (populated v1.1.0 tables without recorded schema_migrations version)."
                    set_migration_state("failed", 0, msg)
                    raise MigrationError(msg)
        finally:
            conn.close()

        if current_version >= CURRENT_SCHEMA_VERSION:
            check_conn = sqlite3.connect(str(db_path), timeout=30.0)
            try:
                check_conn.execute("PRAGMA foreign_keys=ON")
                version = _verify_v110_schema_and_integrity(check_conn)
            except Exception as exc:
                set_migration_state("failed", current_version, str(exc))
                raise
            finally:
                check_conn.close()
            set_migration_state("ready", version)
            return {"action": "up_to_date", "version": version, "backup_path": None}

        # Case 3: Upgrade from v1.0.x (0), Phase 1 (1), Phase 2 (2), or Phase 3 (3)
        if "subjects" not in tables:
            msg = f"Unrecognized database state: tables={sorted(tables)} without subjects or schema_migrations."
            set_migration_state("failed", current_version, msg)
            raise MigrationError(msg)

        backup_prefix = (
            "campusos_pre_v1.1.0"
            if current_version == 0
            else "campusos_pre_v1.1.0_phase2"
            if current_version == 1
            else "campusos_pre_v1.1.0_phase3"
            if current_version == 2
            else "campusos_pre_v1.1.0_phase4"
            if current_version == 3
            else "campusos_pre_v1.1.0_phase5"
        )
        mig_conn, created_backup = _acquire_locked_backup_and_txn(
            db_path,
            backup_dir=backup_dir,
            prefix=backup_prefix,
            pre_step_hook=pre_step_hook,
        )
        try:
            if current_version < 1:
                _apply_v1_0_to_v1_1_0(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 2:
                _apply_002_academic_rules(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 3:
                _apply_003_academic_performance(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 4:
                _apply_004_calendar_and_attendance(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 5:
                _apply_005_backup_history(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 6:
                _apply_006_design_overhaul(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 7:
                _apply_007_profile_avatar(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 8:
                _apply_008_customisable_timetable_schedule(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 9:
                _apply_009_customisable_assessments(
                    mig_conn,
                    pre_step_hook=pre_step_hook,
                    in_transaction=True,
                    commit=False,
                )
            if current_version < 10:
                _apply_010_subject_code_and_type(mig_conn, pre_step_hook)
            version = _verify_v110_schema_and_integrity(mig_conn)
            mig_conn.execute("COMMIT")
            mig_conn.execute("PRAGMA foreign_keys=ON")
        except Exception as exc:
            # Verify whether transactional ROLLBACK restored DB cleanly; only fall back to
            # file restore if ROLLBACK itself left an inconsistent/corrupt database.
            needs_backup_restore = False
            try:
                res = mig_conn.execute("PRAGMA integrity_check").fetchone()
                if not res or res[0] != "ok":
                    needs_backup_restore = True
            except sqlite3.Error:
                needs_backup_restore = True
            finally:
                try:
                    mig_conn.close()
                except sqlite3.Error:
                    pass
                engine.dispose()

            if needs_backup_restore:
                try:
                    restore_sqlite_backup(created_backup, db_path)
                except Exception as restore_exc:
                    err_msg = (
                        f"Migration failed ({exc}); backup restore also failed ({restore_exc}). "
                        f"Backup preserved at {created_backup}"
                    )
                    set_migration_state("failed", current_version, err_msg, str(created_backup))
                    raise MigrationError(err_msg) from exc

            err_msg = f"Migration failed and was safely rolled back (pre-migration backup preserved): {exc}"
            set_migration_state("failed", current_version, err_msg, str(created_backup))
            raise MigrationError(err_msg) from exc
        finally:
            try:
                mig_conn.close()
            except sqlite3.Error:
                pass

        # Ensure any remaining tables defined in ORM exist without touching migrated tables
        Base.metadata.create_all(bind=engine)
        set_migration_state("ready", version, backup_path=str(created_backup))
        return {
            "action": "migrated",
            "version": version,
            "backup_path": str(created_backup),
        }


def is_database_healthy(engine: Engine) -> Tuple[bool, str]:
    """
    Verifies database schema readiness for /api/health.
    Returns (False, reason) if migration failed or database is partially migrated.
    """
    state = get_migration_state()
    if state["status"] == "failed":
        return False, state["error"] or "Database migration failed"

    db_path = _resolve_sqlite_path(engine)
    if db_path is None:
        return True, "ok"

    if not db_path.exists():
        return False, "Database file missing"

    conn = sqlite3.connect(str(db_path), timeout=5.0)
    try:
        _verify_v110_schema_and_integrity(conn)
        return True, "ok"
    except Exception as exc:
        return False, str(exc)
    finally:
        conn.close()
