<div align="center">
  <img src="assets/branding/campusos-logo.png" alt="CampusOS Logo" width="84" />
  <h1>CampusOS</h1>
  <p><strong>Your entire academic life. On your device. Under your control.</strong></p>
  <p>
    A local-first Windows desktop workspace for managing your entire degree—semesters, courses, timetables, attendance, internal marks, GPA/CGPA, and backups—completely offline.
  </p>

  <p>
    <a href="https://github.com/samdroz/CampusOS/releases/tag/v1.1.0"><img src="https://img.shields.io/badge/release-v1.1.0-2563eb?style=flat-square" alt="Release v1.1.0" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0f172a?style=flat-square" alt="Windows 10 and 11" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/samdroz/CampusOS/actions/workflows/release.yml"><img src="https://github.com/samdroz/CampusOS/actions/workflows/release.yml/badge.svg" alt="Build and Release CI" /></a>
  </p>

  <p>
    <a href="https://github.com/samdroz/CampusOS/releases/download/v1.1.0/CampusOS_1.1.0_Setup.exe"><strong>Download CampusOS v1.1.0 for Windows</strong></a>
    &nbsp;·&nbsp;
    <a href="RELEASE_NOTES.md">Release Notes</a>
    &nbsp;·&nbsp;
    <a href="https://github.com/samdroz/CampusOS/releases/download/v1.1.0/CampusOS_1.1.0_Setup.exe.sha256">SHA-256 Checksum</a>
  </p>
  <p><sub>Windows 10 &amp; 11 (64-bit) · Free &amp; Open Source · No Account Required · 100% Offline</sub></p>
</div>

<br />

<p align="center">
  <img src="docs/screenshots/dashboard-dark.png" alt="CampusOS Dashboard (Dark Theme)" width="100%" />
</p>

## Why CampusOS

CampusOS replaces scattered spreadsheets, notes, and single-term trackers with one cohesive desktop application that stays on your computer.

- **Multi-Semester Management:** Organize your entire degree across active, planned, and archived semesters. Browse past terms in read-only mode without altering your active semester, or copy course definitions into new terms.
- **Configurable Academic Rules:** Use **Basic Mode** for quick manual GPA tracking or **Advanced Mode** to define custom grading scales, rounding rules, fractional credits, repeated-attempt policies, and assessment weights—without institution-specific lock-in.
- **GPA & CGPA Management:** Track credit-weighted semester GPA, cumulative CGPA, official confirmed results, full examination attempt history, and isolated what-if simulations.
- **Internal Marks & Exam Predictions:** Record model exams, labs, quizzes, and assignments using flexible calculation strategies, and see what you need in upcoming exams to reach your target score.
- **Attendance Tracking & Prediction:** Monitor course-by-course attendance against custom thresholds, see how many classes you can safely miss or must attend to recover, and simulate future attendance.
- **Unified Academic Calendar:** View timetable classes, assignment deadlines, exams, internal assessments, holidays, and personal events in Month, Week, and Agenda layouts.
- **Academic Risk Alerts:** Spot attendance deficits, overdue deliverables, upcoming exams, and unachievable targets early with clear explanations.
- **Historical Analytics:** Compare semester GPAs, cumulative CGPA progression, credit completion, and subject attendance with locally rendered charts.
- **Global Search (`Ctrl+K`):** Jump to any workspace view, run quick actions, or search across the active semester or your entire degree.
- **Backup & Recovery:** Create verified JSON or SQLite snapshots, configure automatic startup backups with retention rules, and export or import individual semesters.
- **Personalised Themes & Playful Messages:** Switch between Dark and Light themes with live previews, and enjoy time-aware greetings paired with optional, offline playful messages.

## Interface Previews

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/dashboard-light.png" alt="Dashboard Light Theme" />
      <p align="center"><sub><strong>Light Theme Dashboard</strong> — Balanced layout &amp; risk overview</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/analytics-dark.png" alt="Historical Academic Analytics" />
      <p align="center"><sub><strong>Historical Analytics</strong> — Multi-semester GPA &amp; attendance trends</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/calendar-dark.png" alt="Weekly Academic Calendar" />
      <p align="center"><sub><strong>Weekly Calendar</strong> — Time-based classes &amp; all-day events</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/calendar-light.png" alt="Monthly Academic Calendar" />
      <p align="center"><sub><strong>Monthly Calendar</strong> — Continuous multi-day event bars</sub></p>
    </td>
  </tr>
</table>

<details>
  <summary><strong>More screenshots</strong> (Performance, Internal Marks, Attendance, Semesters, Academic Rules, Settings)</summary>
  <br />
  <table>
    <tr>
      <td width="50%">
        <img src="docs/screenshots/performance-dark.png" alt="Academic Performance" />
        <p align="center"><sub><strong>Academic Performance</strong> — Official vs. calculated GPA &amp; attempt history</sub></p>
      </td>
      <td width="50%">
        <img src="docs/screenshots/internal-marks-dark.png" alt="Internal Marks Centre" />
        <p align="center"><sub><strong>Internal Marks Centre</strong> — Assessments &amp; external exam predictor</sub></p>
      </td>
    </tr>
    <tr>
      <td width="50%">
        <img src="docs/screenshots/attendance-dark.png" alt="Attendance Predictor" />
        <p align="center"><sub><strong>Attendance Predictor</strong> — Safe-absence margins &amp; recovery targets</sub></p>
      </td>
      <td width="50%">
        <img src="docs/screenshots/semesters-dark.png" alt="Semester Management" />
        <p align="center"><sub><strong>Semester Management</strong> — Active &amp; archived degree terms</sub></p>
      </td>
    </tr>
    <tr>
      <td width="50%">
        <img src="docs/screenshots/academic-rules-dark.png" alt="Academic Rules" />
        <p align="center"><sub><strong>Academic Rules</strong> — Custom grading scales &amp; offline JSON sharing</sub></p>
      </td>
      <td width="50%">
        <img src="docs/screenshots/settings-appearance-dark.png" alt="Settings Appearance" />
        <p align="center"><sub><strong>Settings Workspace</strong> — Independent sections &amp; theme previews</sub></p>
      </td>
    </tr>
  </table>
</details>

## What's New in v1.1.0

**The Academic Lifecycle Update** transforms CampusOS from a single-semester organizer into a full multi-semester degree workspace. It introduces multi-semester management, the configurable Academic Rules Engine, GPA/CGPA & attempt history, Internal Marks Centre, Attendance Predictor, Unified Calendar, Academic Risk Alerts, Historical Analytics, verified SQLite/JSON backups, and a refreshed UI with the new CampusOS icon and playful dashboard messages.

See [RELEASE_NOTES.md](RELEASE_NOTES.md) and [CHANGELOG.md](CHANGELOG.md) for the complete list of changes.

## Installation, Upgrade & Privacy

1. **Download:** Grab [`CampusOS_1.1.0_Setup.exe`](https://github.com/samdroz/CampusOS/releases/download/v1.1.0/CampusOS_1.1.0_Setup.exe) and its [`.sha256` checksum](https://github.com/samdroz/CampusOS/releases/download/v1.1.0/CampusOS_1.1.0_Setup.exe.sha256).
2. **Verify (Recommended):** Because the installer is not commercially EV-code-signed, Windows SmartScreen may ask for confirmation. Verify the downloaded file hash before running:
   ```powershell
   Get-FileHash .\CampusOS_1.1.0_Setup.exe -Algorithm SHA256
   ```
3. **Install or Upgrade:** Close any running CampusOS window and run the installer. No Python, Node.js, or external database installation is required. Upgrading from v1.0.1 preserves your existing database, automatically creates a pre-migration backup, and migrates your records into an initial active semester.
4. **Local Storage & Backups:** All records live on your device in `%APPDATA%\CampusOS\campusos.db`. You can export JSON backups or create verified SQLite snapshots anytime via **Profile menu → Backup & Recovery**.

## Technology Stack & Documentation

| Component | Stack |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons |
| **Backend & Storage** | FastAPI, Python 3.11, Pydantic v2, SQLAlchemy ORM, SQLite |
| **Desktop Packaging** | Native C# Launcher (`CampusOS.exe`), PyInstaller (`campusos-backend.exe`), NSIS Installer |
| **Testing** | 91 Pytest backend tests, 59 Vitest frontend tests, 6 Playwright E2E tests |

> **Note:** CampusOS ships on Windows using the native C# launcher (which opens Microsoft Edge in application mode, falling back to your default browser). `frontend/src-tauri/` is an auxiliary experiment and is not the production release target.

- [User Guide](docs/USER_GUIDE.md) — Walkthrough of semesters, rules, marks, attendance, calendar, and backups
- [Architecture](docs/ARCHITECTURE.md) — Runtime components, migrations, and local-only security model
- [Development Setup](docs/DEVELOPMENT.md) — Local environment setup and automated test commands
- [Building & Packaging](docs/BUILDING.md) — Reproducing the Windows installer and CI workflow
- [Troubleshooting](docs/TROUBLESHOOTING.md) — SmartScreen, port selection, logs, and recovery

## License

CampusOS is open-source software licensed under the [MIT License](LICENSE).
