# CampusOS v1.2.0 — A More Personal Academic Workspace

## Release Overview
CampusOS **v1.2.0 (A More Personal Academic Workspace)** delivers a comprehensive visual and functional upgrade built on the Warm Paper (Light) and Deep Slate (Dark) design system—100% offline, local-first, with zero telemetry, zero external APIs, and zero AI dependencies.

> **Upgrading from v1.0.1 or v1.1.0:** Your existing `%APPDATA%\CampusOS\campusos.db` academic data is preserved automatically. CampusOS creates a verified pre-migration SQLite backup before upgrading the schema to version 9.

---

## Key Highlights

### Redesigned 5-Category Workspace & Themes
- Consolidated navigation into **Today**, **Classes**, **Work**, **Progress**, and **Setup**, with responsive desktop, tablet, and mobile layouts.
- Warm Paper Light theme (`#F6F1E7`, `#2F3A8F`) and Deep Slate Dark theme (`#14151C`, `#8E9BFF`) with **System** sync and locally bundled **Space Grotesk** and **Inter** fonts.
- Token-driven **motion system** with **System default**, **Full motion**, and **Reduced motion** settings under **Settings → Appearance**.

### Profile Customisation
- Choose from **20 built-in avatars**, upload and crop your own **custom profile photograph** locally, or customise your **initials** badge color.

### Fully Customisable Period Schedules
- Add, remove, rename, reorder, duplicate, and insert class periods and breaks with a **Quick Schedule Builder** (`30m`–`90m` presets), **Auto-align timings**, and optional sequential shifting.
- Configure **semester-specific schedules**, **day-specific overrides** (such as shorter Saturday schedules), and **non-teaching days**, with conflict checks and reassignment before modifying periods used by existing classes.

### Fully Customisable Internal Assessment System
- Define custom assessment components (e.g., three internal exams without assignments, quizzes with varying max marks, or lab + viva structures) at **Semester Default**, **Subject Category**, or **Individual Subject** scope.
- Includes 8 editable starter templates, custom saved templates, **Manual Final Marks mode**, and calculation strategies (`Sum`, `Normalised Average`, `Weighted Average`, `Best N`, `Highest Score`, `Manual`) integrated with the **Marks Predictor** and **Backup/Restore**.
- Removing components with recorded marks offers archiving (preserving scores) or explicit confirmation.

### Desktop Usability & Record Editing Fixes
- Complete editing workflows for **calendar events**, **examinations** (from `Work > Exams`, `ExamDetail`, and `Classes > Calendar` linked entries without resetting syllabus topics), **assignments**, and **timetable slots**.
- Desktop-friendly `DatePicker` (viewport-aware React portal with `DD/MM/YYYY` manual input) and `TimePicker` controls, plus custom right-click context menus in the calendar.
