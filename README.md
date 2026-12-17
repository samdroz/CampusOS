<div align="center">
  <img src="assets/branding/campusos-logo.png" alt="CampusOS Logo" width="84" />
  <h1>CampusOS</h1>
  <p><strong>Your entire academic life. On your device. Under your control.</strong></p>
  <p>
    A local-first Windows desktop workspace for managing your entire degree—semesters, customisable timetables, attendance, configurable internal assessments, GPA/CGPA, and verified backups—completely offline.
  </p>

  <p>
    <a href="https://github.com/samdroz/CampusOS/releases/tag/v1.2.3"><img src="https://img.shields.io/badge/release-v1.2.3-5b5ff0?style=flat-square" alt="Release v1.2.3" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0f172a?style=flat-square" alt="Windows 10 and 11" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2E7D5B?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/samdroz/CampusOS/actions/workflows/release.yml"><img src="https://github.com/samdroz/CampusOS/actions/workflows/release.yml/badge.svg" alt="Build and Release CI" /></a>
  </p>

  <p>
    <a href="https://github.com/samdroz/CampusOS/releases/download/v1.2.3/CampusOS_1.2.3_Setup.exe"><strong>Download CampusOS v1.2.3 for Windows</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/samdroz/CampusOS/releases/tag/v1.2.3">Release Notes (v1.2.3)</a>
    &nbsp;·&nbsp;
    <a href="https://github.com/samdroz/CampusOS/releases/download/v1.2.3/CampusOS_1.2.3_Setup.exe.sha256">SHA-256 Checksum</a>
  </p>
  <p><sub>Windows 10 &amp; 11 (64-bit) · Free &amp; Open Source · No Account Required · 100% Offline</sub></p>
</div>

<br />

<p align="center">
  <img src="docs/screenshots/dashboard-light.png" alt="CampusOS v1.2.2 Today Dashboard (Light Theme)" width="100%" />
</p>

## Why CampusOS

CampusOS replaces scattered spreadsheets, notes, and single-term trackers with one cohesive desktop application that stays on your computer.

- **Redesigned 4-Category Workspace & Collapsible Sidebar:** Navigate effortlessly across **Today**, **Classes**, **Work**, and **Progress** (with **Settings** anchored below the divider), featuring a 280px/72px collapsible sidebar (`Ctrl+B`), keyboard-accessible **Quick add** menu, live dynamic academic badges, single **Up Next** class countdown card, responsive mobile drawer, `Ctrl+K` Command Palette, and 600ms fade-and-rise page transitions.
- **Fully Customisable Period Schedules:** Add, remove, rename, reorder, duplicate, or generate periods and breaks with a Quick Schedule Builder, semester-specific schedules, day-specific overrides (e.g., shorter Saturdays), non-teaching days, and protected timetable slot reassignment.
- **Customisable Internal Assessment System:** Define custom assessment components (e.g., 3 internal exams without assignments, labs with practical + viva, or quizzes with different max marks) at Semester Default, Subject Category, or Individual Subject scope—with Sum, Normalised Average, Weighted Average, Best N, Highest Score, and Manual Final Marks modes.
- **Multi-Semester Lifecycle & Academic Rules:** Manage active, planned, and archived semesters; configure institution-independent grading scales, fractional credits, repeated-attempt policies, and what-if GPA/CGPA simulations.
- **Attendance Tracking & Predictor:** Monitor course attendance against custom thresholds, see safe-absence budgets and recovery classes, and run isolated what-if simulations.
- **Unified Academic Calendar & Record Editing:** View timetable classes, assignments, exams, internal assessments, and custom events with continuous multi-day bars, desktop-friendly `DatePicker`/`TimePicker` controls, custom context menus, and direct source-record editing.
- **Personalised Profile & Themes:** Warm Paper (Light) and Deep Slate (Dark) themes, System theme sync, built-in profile avatars, custom photo uploads, customisable initials, and a Reduced Motion accessibility setting.
- **Verified Backups & Portability:** Create SHA-256 verified SQLite and JSON snapshots, automatic startup backups with retention rules, and single-semester export/import.

## Interface Previews

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/dashboard-dark.png" alt="Today Dashboard Dark Theme" />
      <p align="center"><sub><strong>Today Dashboard (Dark)</strong> — Live day strip, attendance buffer &amp; milestones</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/timetable-light.png" alt="Weekly Timetable" />
      <p align="center"><sub><strong>Timetable</strong> — Customisable periods, breaks &amp; day-specific schedules</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/progress-marks-light.png" alt="Dynamic Internal Marks Table" />
      <p align="center"><sub><strong>Progress &amp; Internal Marks</strong> — Dynamic columns &amp; grouped subject tables</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/calendar-light.png" alt="Unified Academic Calendar" />
      <p align="center"><sub><strong>Unified Calendar</strong> — Multi-day bars, agenda &amp; custom context menus</sub></p>
    </td>
  </tr>
</table>

<details>
  <summary><strong>More screenshots</strong> (Period Schedule Editor, Assessment Config, Work &amp; Exams, Academic Rules, Profile Customisation, Appearance)</summary>
  <br />
  <table>
    <tr>
      <td width="50%">
        <img src="docs/screenshots/period-schedule-light.png" alt="Period Schedule Editor" />
        <p align="center"><sub><strong>Period Schedule Editor</strong> — Quick builder, day overrides &amp; auto-alignment</sub></p>
      </td>
      <td width="50%">
        <img src="docs/screenshots/assessment-config-light.png" alt="Assessment Configuration Editor" />
        <p align="center"><sub><strong>Assessment Configuration</strong> — Custom components, templates &amp; calculation rules</sub></p>
      </td>
    </tr>
    <tr>
      <td width="50%">
        <img src="docs/screenshots/work-exams-light.png" alt="Work and Examinations" />
        <p align="center"><sub><strong>Work &amp; Examinations</strong> — Assignments, exam countdowns &amp; syllabus checklists</sub></p>
      </td>
      <td width="50%">
        <img src="docs/screenshots/academic-rules-dark.png" alt="Academic Rules" />
        <p align="center"><sub><strong>Academic Rules</strong> — Basic &amp; Advanced grading configurations</sub></p>
      </td>
    </tr>
    <tr>
      <td width="50%">
        <img src="docs/screenshots/profile-customisation-dark.png" alt="Profile Customisation" />
        <p align="center"><sub><strong>Profile Customisation</strong> — Built-in avatars, custom uploads &amp; initials</sub></p>
      </td>
      <td width="50%">
        <img src="docs/screenshots/settings-appearance-dark.png" alt="Settings Appearance" />
        <p align="center"><sub><strong>Settings &amp; Appearance</strong> — Theme previews &amp; motion preferences</sub></p>
      </td>
    </tr>
  </table>
</details>

## What's New in v1.2.0

**A More Personal Academic Workspace** introduces a complete Warm Paper & Deep Slate visual redesign with simplified 5-category navigation, built-in and customisable profile avatars, desktop-friendly DatePicker/TimePicker controls with custom context menus, **fully customisable semester/day-specific period schedules**, a **fully customisable internal assessment system**, and a token-driven **motion system** with Reduced Motion support.

See [RELEASE_NOTES.md](RELEASE_NOTES.md) and [CHANGELOG.md](CHANGELOG.md) for the complete list of changes.

## Installation, Upgrade & Privacy

1. **Download:** Grab [`CampusOS_1.2.3_Setup.exe`](https://github.com/samdroz/CampusOS/releases/download/v1.2.3/CampusOS_1.2.3_Setup.exe) and its [`.sha256` checksum](https://github.com/samdroz/CampusOS/releases/download/v1.2.3/CampusOS_1.2.3_Setup.exe.sha256) from the [v1.2.3 release](https://github.com/samdroz/CampusOS/releases/tag/v1.2.3).
2. **Verify (Recommended):** Because the installer is not commercially code-signed, Windows SmartScreen may ask for confirmation. Verify the downloaded file hash before running (`17ad87cdb80ce8d805046229e6543a1b3faf8c5cfd83ea9134bd13b81e106c19`):
   ```powershell
   Get-FileHash .\CampusOS_1.2.3_Setup.exe -Algorithm SHA256
   ```
3. **Install or Upgrade:** Run the installer. Existing installations from v1.0.1 and v1.1.0 automatically preserve `%APPDATA%\CampusOS\campusos.db`, create a verified pre-migration SQLite backup, and upgrade your schema safely.
4. **Offline & Private:** No telemetry, no cloud sync, no AI/LLMs, and no accounts. All data stays on your device in `%APPDATA%\CampusOS\campusos.db`.

## Documentation

- [User Guide](docs/USER_GUIDE.md) — Daily workflows, GPA/CGPA, attendance, and backups
- [Architecture](docs/ARCHITECTURE.md) — FastAPI, SQLite, React 19, and native Windows launcher
- [Development Guide](docs/DEVELOPMENT.md) — Local setup, tests, and linting
- [Building & Packaging](docs/BUILDING.md) — Reproducible PyInstaller + NSIS build steps
- [Troubleshooting](docs/TROUBLESHOOTING.md) — Startup, database, and SmartScreen notes

## License

Released under the [MIT License](LICENSE).
