# CampusOS v1.1.0 — Database Migration Plan

> **Tier-2 High-Stakes Operation Plan** (aligned with `/gravitas-highstakes` and Feature 2 & 6 requirements).  
> Every schema change preserves existing v1.0.1 primary keys, academic records, student profile, settings, and onboarding state.

---

## 1. Migration Strategy Decision: Lightweight Versioned SQLite Migrator vs. Alembic

**Decision:** Implement a **lightweight, deterministic, versioned Python/SQLite migration engine** (`backend/app/services/migration_service.py` + `backend/app/migrations/`), rather than introducing Alembic.

**Rationale:**
1. **Packaging & Runtime Simplicity:** `alembic` is not in `backend/requirements.txt` or `.venv`. PyInstaller builds a single-file binary (`campusos-backend.exe`) using `--onefile`; Alembic's `alembic.ini`, `env.py`, and directory discovery across `sys._MEIPASS` add fragile runtime path resolution.
2. **SQLite Table-Rebuild Control:** Migrating `subjects.code` from globally `UNIQUE` to `UNIQUE(semester_id, code)` requires a full SQLite table rebuild (`CREATE TABLE subjects_new ...`, `INSERT INTO subjects_new ...`, `DROP TABLE subjects`, `ALTER TABLE subjects_new RENAME TO subjects`) with `PRAGMA foreign_keys=OFF` inside an atomic connection and `PRAGMA foreign_key_check` verification before commit. Direct Python/SQLite control is clearer, simpler to test, and avoids Alembic batch-mode edge cases.
3. **Consistent Pre-Migration Backup:** Python's built-in `sqlite3.Connection.backup()` safely snapshots live databases including WAL (`-wal`/`-shm`) journals before any DDL runs.

---

## 2. Schema Version Tracking

Introduce a dedicated metadata table:

```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL
);
```

### Existing Database Detection Rules
On startup (inside FastAPI `lifespan()` *before* serving requests, and independently callable in tests/CLI):
1. **Fresh/Empty DB** (no `subjects` and no `schema_migrations` tables): Run `Base.metadata.create_all()` for v1.1.0 schema and record all baseline migrations (`v1`, `v2`, ...) in `schema_migrations`.
2. **Legacy v1.0.x DB** (`subjects` table exists, `schema_migrations` does not exist or has no rows): Detected as `version = 0` (`v1.0.1`). Triggers pre-migration backup + sequential migrations.
3. **Partially Migrated / Corrupted State:** If `schema_migrations` shows an incomplete/failed state or `version > CURRENT_SCHEMA_VERSION`, fail closed (raise `MigrationError`, abort backend startup so the app never runs against a half-migrated DB, and preserve the pre-migration backup).
4. **Up-to-date DB** (`max(version) == CURRENT_SCHEMA_VERSION`): Verify `PRAGMA foreign_key_check` is clean and proceed immediately (<5ms).

---

## 3. Foreign Key Topology & Avoiding Redundant `semester_id`

| Table | Direct `semester_id`? | Rationale |
| :--- | :--- | :--- |
| `semesters` | PK (`id`) | New root entity representing an academic term |
| `academic_regulations` | No (referenced by `semesters.regulation_id`) | Reusable versioned rulesets (`regulation_versions`) |
| `subjects` | **Yes (`NOT NULL`, FK -> `semesters.id`)** | Courses belong directly to a semester; `UNIQUE(semester_id, code)` |
| `class_sessions` | **No** (via `subject_id` -> `subjects.semester_id`) | `subject_id` is `NOT NULL`; avoids dual-source-of-truth |
| `assignments` | **No** (via `subject_id` -> `subjects.semester_id`) | `subject_id` is `NOT NULL`; avoids dual-source-of-truth |
| `exams` | **No** (via `subject_id` -> `subjects.semester_id`) | `subject_id` is `NOT NULL`; avoids dual-source-of-truth |
| `attendance_records` | **No** (via `subject_id` -> `subjects.semester_id`) | `subject_id` is `NOT NULL`; avoids dual-source-of-truth |
| `notes` | **Yes (`NOT NULL`, FK -> `semesters.id`)** | `Note.subject_id` is **nullable** (general notes exist without a subject). API enforces `note.semester_id == subject.semester_id` when `subject_id` is set. |
| `internal_assessments` | **No** (via `subject_id` -> `subjects.semester_id`) | Every assessment belongs to a `Subject`; optional `exam_id` / `assignment_id` FK must belong to the same `subject_id`. |
| `subject_results` | **No** (via `subject_id` -> `subjects.semester_id`) | 1:1 per subject (`subject_id` UNIQUE FK) for grades, official internal marks, external marks, repeat/pass flags. |
| `semester_academic_records` | **Yes (`NOT NULL`, UNIQUE FK -> `semesters.id`)** | Stores official manual GPA, calculated GPA snapshot, historical summary-only GPA/credits, and locked regulation snapshot JSON. |
| `calendar_events` | **Yes (`NOT NULL`, FK -> `semesters.id`)** | User-created holidays, personal events, milestones, and single-date cancelled sessions (`subject_id` nullable FK); scoped to semester for clean isolation and backup. Derived timetable/assignment/exam/assessment events are computed dynamically rather than duplicated. |
| `backup_history` | No | Local audit & retention ledger for verified SQLite/JSON backups (`manual`, `auto`, `pre_migration`, `pre_restore`, `semester_export`), SHA-256 checksum, schema version, and `is_protected` pruning flag. |

All API endpoints validate that any referenced `subject_id`, `exam_id`, or `assignment_id` belongs to the target `semester_id` and that the target semester is not `archived` on writes.

---

## 4. Pre-Migration Backup & Recovery Procedure

Before executing any pending migration on an existing database file (when `db_path != ":memory:"` and existing tables are present):
1. Close/flush any pooled SQLAlchemy connections (`engine.dispose()`).
2. Create a destination path under `<app_data_dir>/backups/pre_migration/campusos_pre_v1.1.0_<timestamp>.db` (or `<db_dir>/backups/pre_migration/` when using `DATABASE_URL` in dev/tests).
3. Use `sqlite3.connect(src)` -> `src_conn.backup(dst_conn)` so WAL frames (`-wal`/`-shm`) are checkpointed and copied consistently.
4. Verify the backup file exists, is non-empty, and passes `PRAGMA integrity_check == 'ok'`.
5. Run the migration script inside an exclusive transaction (`BEGIN IMMEDIATE`).
6. **Post-migration validation (before final commit / completion):**
   - Assert exact row counts for `subjects`, `class_sessions`, `assignments`, `exams`, `attendance_records`, `notes`, `settings`, `student_profile`.
   - Assert every `subject` and `note` has a valid `semester_id` pointing to `semesters.id`.
   - Assert at least one `active` semester exists when legacy data or profile existed.
   - Run `PRAGMA foreign_key_check` and assert 0 violations.
7. **On any exception or validation failure:**
   - `ROLLBACK` the transaction.
   - Dispose connections and restore the SQLite file from the verified pre-migration backup via `sqlite3.Connection.backup()` (preserving the original pre-migration backup file in `backups/pre_migration/` for manual inspection).
   - Raise a fatal `MigrationError` so `lifespan()` aborts cleanly instead of serving partial state, and write full diagnostics to `%APPDATA%\CampusOS\logs\backend.log`.

---

## 5. Migration `001_v1_1_0_academic_lifecycle` Steps (Implemented in Phase 1)

1. **Create Phase 1 tables:** `schema_migrations`, `semesters` (with partial unique index `uq_semesters_single_current` on `is_current WHERE is_current = 1`). *(Regulation, assessment, calendar, and backup-history tables will be added via sequential migrations `002+` in Phases 2–5.)*
2. **Determine initial semester for existing v1.0.1 users:**
   - Inspect `student_profile` (if present):
     - Parse `semester` (e.g., `"4"`, `"Sem 4"`, `"Semester 4"`, `"Fall 2025"`). Extract integer `semester_number` if a digit (`1..30`) is found; otherwise `1`.
     - If `semester` is non-empty, use a clean display name (e.g., `"Semester 4"` if `"4"`, else `semester.strip()`); if empty/missing, name it `"Legacy Semester"` (renamable by user).
     - Use `student_profile.academic_year` if non-empty.
     - Set `status = 'active'`, `is_current = 1`, `is_legacy_migrated = 1`.
   - Only create this initial semester if legacy records/profile exist.
3. **Rebuild `subjects` table:**
   - Create `subjects_v110` with `semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE` and `UNIQUE(semester_id, code)`.
   - Copy all existing `subjects` preserving exact `id`, `name`, `code`, `description`, `color`, `instructor`, `credits`, `created_at`, `updated_at`, setting `semester_id = initial_semester_id`.
   - Drop old `subjects` and rename `subjects_v110` -> `subjects`; recreate indexes on `id`, `semester_id`, and `code`.
4. **Rebuild `notes` table:**
   - Create `notes_v110` with `semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE` and nullable `subject_id INTEGER NULL REFERENCES subjects(id) ON DELETE CASCADE`.
   - Copy all existing `notes` preserving exact `id`, `subject_id`, `title`, `content`, `tags`, `is_pinned`, `created_at`, `updated_at`, setting `semester_id = initial_semester_id`.
   - Swap tables and create indexes on `id`, `semester_id`, and `subject_id`.
5. **Preserve `student_profile` and `onboarding_completed`:**
   - Add `total_semesters INTEGER NULL` to `student_profile` via `ALTER TABLE` if missing, preserving `onboarding_completed` and all profile fields. (`semesters.is_current = 1` is the single authoritative persisted source; `student_profile.semester` is kept synced as a compatibility field.)
6. **Verify & Commit:** Validate row counts across all 8 legacy tables, `PRAGMA foreign_key_check == []`, and `notes.semester_id == subjects.semester_id`; then set `settings['v110_migration_notice_pending'] = 'true'` for upgraded onboarded users and record `version=1` in `schema_migrations` before `COMMIT`.

---

## 6. Startup Handshake Timing Impact

- `launcher/Program.cs` polls `/api/health` up to 40 iterations × 300ms (12s+ total).
- For a typical single-student SQLite DB (<50 MB), `sqlite3.Connection.backup()` + table rebuild completes in ~50–300ms.
- **No weakening of bounded readiness checks** is required; we will benchmark migration latency in tests and keep `Program.cs`'s bounded polling intact (potentially adding a clear diagnostic log stage `DB_MIGRATION_COMPLETE` in `backend.log` / `onboarding-debug.log`).

---

## 7. Migration Test Matrix (Phase 1)

1. **Representative v1.0.1 populated DB fixture** (profile with `onboarding_completed=True`, `semester="5"`, subjects, sessions, assignments, exams, attendance, general + subject notes, settings) -> verify 100% row/ID preservation, initial `"Semester 5"` active, subject codes reusable in a second semester.
2. **Legacy DB with blank/missing `student_profile.semester`** -> creates `"Legacy Semester"` active, preserves all records.
3. **Empty / brand-new DB** -> initializes v1.1.0 schema cleanly without creating bogus legacy records.
4. **Partially populated legacy DB** (e.g., notes only, no profile) -> creates `"Legacy Semester"`, links orphan notes, passes `PRAGMA foreign_key_check`.
5. **Repeated startup / idempotency** -> second and third launches run 0 migrations and create 0 duplicate semesters/records.
6. **Simulated migration failure** (e.g., injected constraint error mid-migration) -> rolls back, restores byte-consistent pre-migration backup, raises `MigrationError` (fail-closed).
7. **WAL-mode active connection backup test** -> verifies uncommitted WAL frames are safely included in pre-migration backup.

---

## 8. Backup Format Compatibility & Supported Schema Versions

- **Application Version:** `1.1.0`
- **Database Schema Versions Supported (`schema_migrations.version`):**
  - `0` (v1.0.x legacy database): automatically migrated sequentially through `001` -> `002` -> `003` -> `004` inside locked SQLite transactions after consistent snapshot backup.
  - `1` (Phase 1 multi-semester schema): upgraded via `002` -> `003` -> `004`.
  - `2` (Phase 2 academic rules & fractional credits): upgraded via `003` -> `004`.
  - `3` (Phase 3 academic performance & internal marks): upgraded via `004_v1_1_0_calendar_and_attendance`.
  - `4` (Phase 4 calendar & attendance productivity extensions): upgraded via `005_v1_1_0_backup_history` (creating `backup_history` ledger while preserving all academic tables verbatim).
  - `5` (Phase 5 risk dashboard, historical analytics & backup reliability): current schema baseline (`CURRENT_SCHEMA_VERSION = 5`).
  - Higher unknown schema versions (`> CURRENT_SCHEMA_VERSION`) or checksum mismatches fail closed (`MigrationError`, `/api/health` returns `503`).
- **Full JSON Backup & Semester Export Format Compatibility:**
  - `version: "1.0"` (legacy single-semester export): imported into a created active semester with legacy compatibility mapping.
  - `version: "1.1"` (multi-semester & academic lifecycle export): preserves semesters, fractional credits, subject `category`, `rule_override_json` & `attendance_target_override`, regulation profiles/versions, semester `regulation_version_id` links, Phase 3 performance entities, and Phase 4 `calendar_events` when present.
  - `export_kind: "semester_export"` (`schema_version: "1.1"`): single-semester portable export (distinct from PII-free `campusos.academic_profile.v1`), validated via preview and imported transactionally with ID remapping and conflict-safe renaming.
- **Offline Academic Profile Sharing Format:** `campusos.academic_profile.v1` (strict PII-free export allowlist + free-text scrubbing + 1 MiB validation cap).
