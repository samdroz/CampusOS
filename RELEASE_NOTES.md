# CampusOS v1.2.2 — Sidebar Redesign and Global UI Refinement

## Release Overview
CampusOS **v1.2.2** is a focused UI/UX refinement release featuring the redesigned Sidebar v2, restructured 4-category navigation, application-wide 600ms Fade + Slide Up page transitions, and harmonized light/dark design tokens—remaining 100% offline with zero telemetry and full backward compatibility for existing user data.

> **Upgrading from v1.2.1 or earlier:** Your existing `%APPDATA%\CampusOS\campusos.db` academic data and preferences are preserved automatically.

---

## What's New in v1.2.2

### Redesigned Sidebar (v2)
- **4 Primary Categories + Settings:** Cleanly organized into `Today`, `Classes`, `Work`, and `Progress`, with `Settings` anchored below the divider alongside your profile row.
- **Live Badges & Up Next Card:** Real-time remaining classes count, due work items (3-day window, capped at `99+`), attendance percentage badge (displaying genuine `0%` when applicable and using unrounded values for threshold checks), and a single `Up Next` card supporting upcoming, ongoing, cancelled, and holiday states.
- **Quick Add Menu:** Keyboard-accessible `Quick add` menu (`Task`, `Exam`, `Note`, `Event`) with today's date prefilled.
- **Persistent Collapse & Responsive Drawer:** 280px expanded / 72px collapsed sidebar (`Ctrl/Cmd + B` or permanently visible `>= 44px` toggle) plus an accessible drawer below 640px.

### Navigation Restructuring & Global Transitions
- **Prominent Calendar & Unified Settings:** `Calendar` is now prominently inside `Work`, `Semesters` and `Attendance Register` are inside `Classes`, and `Academic Rules` is inside `Settings`, with full legacy route compatibility.
- **600ms Fade + Slide Up Transitions:** Smooth `600ms` (`10px`, `cubic-bezier(0.22, 1, 0.36, 1)`) page transitions across all main views and subpages, respecting `prefers-reduced-motion` and CampusOS motion preferences.
