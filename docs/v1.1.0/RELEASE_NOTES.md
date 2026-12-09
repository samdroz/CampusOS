# CampusOS v1.1.0 — The Academic Lifecycle Update (Release Notes Draft)

**Your entire academic life. On your device. Under your control.**

CampusOS v1.1.0 transforms CampusOS from a single-semester planner into a complete, 100% offline multi-semester degree management platform for Windows 10 and Windows 11.

## Highlights
- **Multi-Semester Management:** Manage every term of your degree, switch viewed semesters safely without changing your active semester, archive completed terms (read-only), and copy course templates into new semesters.
- **Configurable Academic Rules Engine:** Use **Basic Mode** immediately without formulas, or configure **Advanced Mode** with custom grading scales, fractional credits (up to 3 decimal places), failed/repeated subject policies, and versioned offline JSON regulation profiles.
- **GPA, CGPA & Attempt History:** Credit-weighted GPA/CGPA calculations, full arrear/supplementary/improvement attempt tracking, and clear separation between official institutional results and calculated estimates.
- **Internal Marks Centre & Predictor:** Track raw assessments across 9 calculation strategies and simulate required external/remaining internal marks.
- **Attendance Predictor & Unified Calendar:** Subject-specific attendance thresholds, what-if recovery simulations, and monthly/weekly/agenda calendar views across timetable sessions, deadlines, exams, holidays, and personal events.
- **Academic Risk Dashboard & Historical Analytics:** Deterministic risk alerts on the Dashboard and locally rendered GPA/CGPA/attendance trend charts in Analytics.
- **Verified Backups & Semester Export/Import:** SHA-256 verified SQLite/JSON snapshots, pre-migration & pre-restore safety backups, startup automatic backups with retention management, and single-semester export/import.

## Upgrading from v1.0.1
- Run `CampusOS_1.1.0_Setup.exe` directly over your existing installation.
- Your existing `%APPDATA%\CampusOS\campusos.db` database, profile, subjects, timetables, attendance, assignments, exams, notes, and settings are preserved and automatically migrated (`schema_version = 5`) with a pre-migration backup created first.
- Existing users are not forced through first-run onboarding again.
- **Note:** Local backups on the same device do not protect against physical drive failure. Automatic backups run at CampusOS startup (not while CampusOS is closed).
