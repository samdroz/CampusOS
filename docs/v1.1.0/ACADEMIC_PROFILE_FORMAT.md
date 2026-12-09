# CampusOS — Offline Academic Profile Sharing Format (`campusos.academic_profile.v1`)

## 1. Purpose

Enables students and cohorts to share institution-independent academic regulation rule sets and optional non-personal semester course templates **100% offline** via portable `.json` files — with zero cloud dependency and zero leakage of personal or academic performance data.

---

## 2. Schema Specification (`campusos.academic_profile.v1`)

Top-level JSON envelope (strictly validated with `extra="forbid"`, maximum payload size **1 MiB**):

```json
{
  "schema_version": "campusos.academic_profile.v1",
  "exported_at": "2026-12-07T06:30:00.000000",
  "version_label": "v1.0",
  "notes": "Optional human-readable regulation summary",
  "profile": {
    "name": "Engineering Credit System",
    "code": "REG-2023",
    "institution": "Institute Name",
    "university": "University Name",
    "degree": "B.Tech",
    "programme": "Computer Science and Engineering",
    "department": "CSE",
    "regulation_year": "2023",
    "mode": "advanced",
    "description": "Optional regulation notes"
  },
  "rules": {
    "mode": "advanced",
    "grading_scale": { "...": "..." },
    "gpa_strategy": "credit_weighted",
    "cgpa_strategy": "cumulative_credit_weighted",
    "precision": { "decimal_places": 2, "rounding_mode": "half_up" },
    "failed_subject_policy": "include_zero",
    "repeated_subject_policy": "latest_attempt",
    "pass_fail_policy": "exclude_from_gpa",
    "non_credit_policy": "exclude_from_gpa",
    "graduation_credits_required": 160.0,
    "passing_requirements": { "require_separate_pass": true, "min_overall_percentage": 50.0 },
    "assessment_ratio": { "internal_weight": 40.0, "external_weight": 60.0 },
    "course_categories": []
  },
  "semester_templates": [
    {
      "semester_number": 1,
      "label": "Semester 1",
      "subjects": [
        { "code": "MA101", "name": "Engineering Mathematics I", "credits": 4.0, "category": "theory" },
        { "code": "CS102L", "name": "Programming Lab", "credits": 1.5, "category": "lab" }
      ]
    }
  ]
}
```

---

## 3. Privacy Allowlist Guarantee

Export serialization uses a strict field allowlist (`SharedAcademicProfilePackage`) and **never** includes:
- Student profile fields (`full_name`, `preferred_name`, `email`, `roll_number`, `register_number`, admission metadata)
- Instructor names, room numbers, personal notes, attendance records, assignment submissions, exam dates, or obtained marks/grades
- `semester_templates` is opt-in (`include_semester_templates=true`) and exports only `semester_number`, `label`, `code`, `name`, `credits`, and `category`.

---

## 4. Import Preview & Transactional Commit

1. **`POST /api/regulations/import/preview`**:
   - Enforces <= 1 MiB byte size and valid JSON object structure.
   - Rejects unknown or mismatched `schema_version` (`HTTP 422`).
   - Validates all grading mappings, percentage bands, weight sums, and strategies cleanly.
   - Surfaces duplicate local profile matches (`existing_profile_id`) and non-blocking warnings without writing to SQLite.
2. **`POST /api/regulations/import`**:
   - Re-validates the payload transactionally and applies the chosen conflict policy:
     - `create_new`: creates a standalone regulation profile without altering existing records.
     - `new_version`: appends a new immutable-ready `AcademicRegulationVersion` to the matching profile without altering older versions or student records.
     - `reject`: aborts with `HTTP 409 Conflict` if a matching profile exists.
