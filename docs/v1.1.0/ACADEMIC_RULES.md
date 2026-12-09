# CampusOS v1.1.0 — Academic Rules Engine Architecture

## 1. Design Goals

CampusOS implements a **deterministic, institution-independent** Academic Rules Engine. Zero university regulations, grade cutoffs, or passing rules are hardcoded. Every calculation runs locally using Python's `decimal.Decimal` arithmetic with explicit precision (`0–4` decimal places) and explicit rounding rules (`half_up`, `half_even`, `truncate`, `ceiling`, `floor`).

---

## 2. Version Identifiers Distinction

CampusOS distinguishes three independent version spaces:

| Identifier | Current Value | Purpose | Storage / Source |
| --- | --- | --- | --- |
| **Application Version** | `1.1.0` | Desktop application release & UI/API build version | `backend/app/version.py`, `frontend/package.json`, `launcher/CampusOS.csproj` |
| **Database Schema Version** | `2` | Sequential SQLite schema migration version | `schema_migrations.version` (`001_v1_1_0_academic_lifecycle`, `002_v1_1_0_academic_rules`) |
| **JSON Backup Format Version** | `1.1` (full backup) / `campusos.academic_profile.v1` (regulation profile share) | Portable export/import envelope schema version | Top-level `"version"` or `"schema_version"` field in JSON files |

---

## 3. Configuration Modes

### Basic Mode (`mode: "basic"`)
Designed for students who prefer minimal setup without institutional regulations:
- Does **not** require grade-point mappings, internal/external ratios, category rules, or passing thresholds.
- Supports semester historical `official_gpa` and `official_credits` alongside manual entry in future Phase 3 result tracking.
- Supports optional `graduation_credits_required`. If left `null`, degree completion percentage remains uncomputed (`null`) and is never fabricated.

### Advanced Mode (`mode: "advanced"`)
Declarative JSON configuration (`AcademicRulesConfig`, validated via Pydantic `extra="forbid"`, zero dynamic code execution):
- **Grading Scale:** `points`, `percentage`, or `letter_only`, configurable `max_scale`, non-overlapping `grade_mappings`, and `missing_grade_policy` (`exclude`, `zero`, `incomplete_block`).
- **GPA & CGPA Strategies:** `credit_weighted`, `simple_average`, or `manual_only` for GPA; `cumulative_credit_weighted`, `semester_gpa_average`, or `manual_only` for CGPA.
- **Precision & Rounding:** `decimal_places` (`0..4`) with `half_up`, `half_even`, `truncate`, `ceiling`, or `floor`.
- **Course & Attempt Policies:**
  - `failed_subject_policy`: `include_zero`, `exclude_until_passed`, `manual_only`
  - `repeated_subject_policy`: `latest_attempt`, `best_attempt`, `all_attempts`, `average_attempts`
  - `pass_fail_policy`: `exclude_from_gpa`, `use_grade_point`
  - `non_credit_policy`: `exclude_from_gpa`
- **Assessment Weightage & Thresholds:** `internal_weight + external_weight` validated to `100` or `0`, optional `min_overall_percentage`, `min_internal_percentage`, `min_external_percentage`, and `require_separate_pass`.
- **Course Categories & Assessment Strategies:** All 9 aggregation strategies supported deterministically in `backend/app/services/calculators/academic_rules.py`:
  `simple_average`, `weighted_average`, `best_n`, `sum_applicable`, `normalized`, `direct`, `threshold`, `completion`, `manual`.

---

## 4. Fractional Academic Credits

Migration `002_v1_1_0_academic_rules` converts `subjects.credits` from SQLite `INTEGER` to `FLOAT` (`REAL`) while preserving all existing integer credit values (`CAST(credits AS FLOAT)`). API validation enforces finite numbers rounded to 2 decimal places within `[0.0, 30.0]`, and `academic_rules.py` converts inputs via `Decimal(str(credits))` so `0.5`, `1.5`, and `2.5` credit labs compute without IEEE-754 float drift.

---

## 5. Rule Versioning & Archive Immutability

- Every `AcademicRegulationProfile` contains numbered `AcademicRegulationVersion` snapshots (`v1.0`, `v2.0`, ...).
- Archiving any semester referencing a `regulation_version_id` automatically marks that version `is_locked = True`.
- Locked versions and versions referenced by archived semesters reject in-place mutation (`HTTP 409 Conflict`) and deletion, preserving historical GPA accuracy. Revisions create a new version instead.
