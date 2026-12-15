# CampusOS v1.2.1 — Attendance & Security Patch

## Release Overview
CampusOS **v1.2.1** is a focused maintenance release on top of v1.2.0, resolving attendance register and local-date scheduling issues and hardening local API import and origin-check protections—100% offline, local-first, with zero telemetry.

> **Upgrading from v1.2.0 or earlier:** Your existing `%APPDATA%\CampusOS\campusos.db` academic data is preserved automatically.

---

## What's Fixed in v1.2.1

### Attendance & Today Schedule Reliability
- Derived **Today** classes from the local calendar weekday and matched Today sessions by `session_name` using local calendar dates.
- Added session name input, save lock, inline error feedback, and overlapping legacy entry flagging.
- Added delete confirmation, pagination, and session names to the attendance register (manually verified on Windows).

### Defensive Security Hardening
- Enforced a 50 MiB payload size cap (`413`) on `POST /api/import`, an explicit `StudentProfile` field allowlist during full-backup restore, and magic-byte PNG/JPEG/WebP validation on imported `avatar_image_data`.
- Fixed `HTTP_413_CONTENT_TOO_LARGE` handling in academic profile import preview.
- Enforced `verify_csrf_protection` consistently across `/api/performance/assessment-schemes/impact-check` and `/api/sessions/schedule/impact-check`.
