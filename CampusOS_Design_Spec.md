# CampusOS Design and Build Spec

Audience: an AI coding agent (or developer) building every page of CampusOS.
Goal: extend the approved "Today" dashboard design to the whole app with the same look, structure and tone.

Read this file fully before writing code. Treat the rules marked MUST as hard requirements.

---

## 1. Product context

CampusOS is an academic productivity app for one college student (the primary user is an Indian B.E. engineering student). It tracks classes, attendance, assignments, exams, notes, internal marks and performance across semesters.

The previous version had 15 sidebar items, dense cards and many empty boxes. Users found it crowded. The redesign fixes three things:

1. Fewer places to look. 15 nav items collapse into 5.
2. One idea per card. Every card answers one question.
3. A campus personality. The UI borrows from timetables, bell schedules, notice boards and attendance registers, so it feels familiar to a student.

The approved reference screen is the **Today** dashboard (section 9.1). Every other page MUST feel like it belongs to the same family.

---

## 2. Design principles

1. **Visual hierarchy first.** Each page has exactly one hero (largest element), a second tier of 2 to 4 equal cards, and an optional quiet third tier. Never place five equally loud blocks side by side.
2. **Answer a question per card.** Card title is a label, the content is the answer. Example: "Attendance buffer" answers "How many classes can I skip?"
3. **Show less by default.** Hide detail behind tabs, drawers and "View all". Never show an empty box when one calm sentence works.
4. **Campus metaphors.** Use day strips, period slots, pinned notices, milestone paths and register-style rows. Avoid generic SaaS dashboards.
5. **Calm colour.** Warm paper background, one strong accent (indigo), one warm highlight (saffron). Colour carries meaning (see section 4.2).
6. **Friendly voice.** Short, direct, student-to-student. No corporate filler.
7. **Same page anatomy everywhere.** Users MUST be able to predict where the title, tabs, primary action and content sit on every page.

---

## 3. Information architecture

### 3.1 Navigation (5 groups)

| Nav item | Sub-label shown under it | Contains (old pages) |
|---|---|---|
| Today | Your day at a glance | Dashboard |
| Classes | Timetable, subjects, calendar | Timetable, Subjects, Calendar |
| Work | Assignments, exams, notes | Assignments, Examinations, Notes |
| Progress | Marks, attendance, analytics | Internal Marks, Attendance, Performance, Analytics |
| Setup | Semesters, academic rules | Semesters, Academic Rules |

Routes (suggested):

```
/today
/classes            (tabs: /classes/timetable, /classes/calendar, /classes/subjects)
/classes/subjects/:id
/work               (tabs: /work/assignments, /work/exams, /work/notes)
/work/exams/:id
/work/notes/:id
/progress           (tabs: /progress/attendance, /progress/marks, /progress/trends)
/setup              (tabs: /setup/semesters, /setup/rules, /setup/appearance)
```

`/progress/trends` merges the old Performance and Analytics pages as two sections on one page.

### 3.2 Global elements (present on every page)

- **Sidebar** (desktop): logo, 5 nav items, user chip at the bottom (avatar initial, name, registration number).
- **Semester chip** in the page header, shows the active semester, opens a switcher menu.
- **Quick Add button** (`+ Add`, primary). Opens a menu: Assignment, Attendance, Note, Exam, Class slot. Each opens a right-side drawer form.
- **Search** opens a command palette (`Ctrl+K` / `Cmd+K`). Searches subjects, assignments, exams, notes, pages.
- **Notifications bell** with a dot when unread alerts exist.
- **Theme toggle** lives in Setup > Appearance (and optionally the sidebar footer).

---

## 4. Design tokens

### 4.1 Define as CSS variables (light theme is default)

```css
:root {
  /* surfaces */
  --bg:            #F6F1E7; /* warm paper, app background */
  --surface:       #FFFFFF; /* cards */
  --surface-soft:  #F1EBDD; /* slots, inset blocks */
  --surface-hover: #ECE5D6;
  --border:        #E8E0CF;
  --border-strong: #CFC5AE; /* dashed breaks, outlined buttons */

  /* text */
  --ink:           #1C1B22;
  --ink-2:         #4A4952; /* body secondary */
  --muted:         #5B5A63; /* labels, helper text (contrast 6:1 on --bg) */

  /* brand */
  --primary:       #2F3A8F; /* indigo: actions, active nav, "now" */
  --primary-tint:  #D9DCF5;
  --primary-bg:    #E6EBFA;
  --saffron:       #E8A33D; /* logo mark, accent fills only */
  --saffron-bg:    #FBE7C2; /* "next up", due soon */
  --saffron-ink:   #3B2A07; /* text on saffron-bg */

  /* status */
  --good:          #2E7D5B; --good-bg: #E4F1EA;
  --warn:          #B45309; --warn-bg: #FFF1DB;
  --risk:          #B42318; --risk-bg: #FDE7E4;
  --pin:           #C2410C; /* pushpin dot on notices */
  --note-yellow:   #FFF6DD; /* notice card tints */
  --note-blue:     #E6EBFA;
  --note-green:    #E4F1EA;

  /* shape */
  --r-card: 22px;
  --r-inner: 14px;
  --r-pill: 999px;

  /* spacing scale (px): 4 8 12 16 20 24 28 36 40 */
  --shadow-pop: 0 12px 32px rgba(28,27,34,.14); /* menus, drawers only */
}
```

### 4.2 Dark theme (build it, toggleable)

```css
[data-theme="dark"] {
  --bg: #14151C; --surface: #1D1F2A; --surface-soft: #262938; --surface-hover: #2D3144;
  --border: #2B2E3D; --border-strong: #454A63;
  --ink: #F2EFE8; --ink-2: #CFCDD6; --muted: #A5A4AE;
  --primary: #8E9BFF; --primary-tint: #2B3170; --primary-bg: #232850;
  --saffron: #F2B552; --saffron-bg: #3A2D12; --saffron-ink: #FBE7C2;
  --good: #5CC49A; --good-bg: #17302A;
  --warn: #F2B552; --warn-bg: #3A2D12;
  --risk: #FF8A7A; --risk-bg: #3D1C19;
  --note-yellow: #3A2D12; --note-blue: #232850; --note-green: #17302A;
}
```

In dark mode, text on `--primary` buttons becomes `#0F1226`. Verify every pair meets contrast rules (section 11).

### 4.3 Meaning of colour (apply consistently)

| Colour | Means |
|---|---|
| Indigo (`--primary`) | Current, active, primary action, "now" |
| Saffron tint | Coming soon, needs attention soon, "next" |
| Green | Safe, done, on track |
| Amber (`--warn`) | Getting close to a threshold |
| Red (`--risk`) | Below threshold, overdue, at risk |
| Neutral soft | Past, completed, inactive |

Never rely on colour alone. Pair every status with a text label or icon.

### 4.4 Typography

- Headings: **Space Grotesk** (500, 700). Body and UI: **Inter** (400, 500, 600). Load from Google Fonts, with `sans-serif` fallback.
- Scale:

| Role | Size / line | Weight / font |
|---|---|---|
| Page title (h1) | 40 / 1.1 | 700 Space Grotesk |
| Hero heading (h2) | 24 / 1.25 | 700 Space Grotesk |
| Big number | 44 / 1 | 700 Space Grotesk |
| Card label | 13, uppercase, tracking .06em | 600 Inter, `--muted` |
| Body | 14 to 15 / 1.5 | 400 Inter |
| Small / helper | 12 to 13 | 400 to 500 Inter |

Minimum text size is 12px. Body text 14px or larger.

### 4.5 Shape, spacing and elevation

- Cards: radius 22, padding 24 (hero card 28), 1px `--border`, no shadow.
- Inner blocks (slots, list rows, inputs): radius 14.
- Buttons and chips: fully rounded.
- Gap between cards: 20. Gap between sections: 24. Page padding: 36 top, 40 sides.
- Shadow only on floating layers (menus, drawers, command palette).
- Icons: 20px, stroke 1.8, rounded caps, `currentColor`. Use one icon set (Lucide is a good match). No emoji as icons.

---

## 5. App shell and layout

### 5.1 Desktop (1200px and wider)

```
+-----------+--------------------------------------------------+
| Sidebar   | Page header (title, semester chip, search, + Add)|
| 232px     |--------------------------------------------------|
| paper     | Tabs (if the page has them)                       |
| border-r  |--------------------------------------------------|
|           | Hero block (tier 1)                               |
|           | Card row (tier 2, 2 to 4 columns)                 |
|           | Quiet section (tier 3)                            |
+-----------+--------------------------------------------------+
```

- Content column max-width 1208px (including side padding), left aligned.
- Sidebar items: 44px minimum height, 14px radius. Active item: `--primary` background, white text. Hover (inactive): `--surface-hover`.
- Each nav item has a one-line muted sub-label (12px).

### 5.2 Page header anatomy

- Left: small muted line (date or breadcrumb), then h1.
- Right: Search button, `+ Add` primary button.
- Today is the only page with a greeting. Other pages use their name as h1 ("Classes", "Work", "Progress", "Setup").
- Tabs sit under the header: pill-style segmented control, active tab uses `--primary` background.

### 5.3 Responsive

| Width | Behaviour |
|---|---|
| >= 1200 | Full layout above |
| 900 to 1199 | Sidebar collapses to icons only (72px), labels appear on hover/focus |
| < 900 | Sidebar replaced by a bottom tab bar with the 5 items (icon + label). Card rows become one column. Day strip wraps or scrolls horizontally. Page padding 20 |
| < 600 | Drawers become full-screen sheets. Tables become stacked cards |

Wide tables and the weekly timetable scroll inside their own container. The page body never scrolls sideways.

---

## 6. Component library

Build these once as reusable components. Use them on every page.

1. **Card** `(title label, body, optional footer link)`. One idea per card.
2. **Hero card**: larger padding (28), h2 headline plus one supporting line, then the main visual.
3. **Slot** (period block): flex item, `--surface-soft`, radius 14, padding 12, min-height 92. Variants:
   - `done`: soft background, muted text.
   - `break`: white with dashed `--border-strong`, narrower (flex .55).
   - `now`: `--primary` background, white text, wider (flex 1.5), shows a "Now" tag.
   - `next`: `--saffron-bg` with `--saffron-ink` text.
4. **Day strip**: horizontal row of slots for one day. Used on Today, Timetable (compact), and subject pages.
5. **Meter bar**: 12px track, coloured fill, vertical tick showing the target (for example 75%). Always paired with a sentence explaining the meaning.
6. **Milestone list**: vertical list with dot markers (done = green, current = indigo with ring, upcoming = hollow). Used for semester journey and exam prep.
7. **Notice card** (sticky): tinted background (`--note-*`), small `--pin` dot at the top, bold title, muted source line. Used for Notes and announcements.
8. **List row**: 44px min height, radius 14, left checkbox or status dot, title, subject chip, right-aligned due chip.
9. **Chip**: pill, 13px. Variants: neutral, primary, saffron, good, warn, risk. Subject chips use the subject's assigned colour dot plus the subject short name.
10. **Segmented tabs**: pill group, 44px tall, keyboard navigable.
11. **Buttons**: primary (indigo fill, white text), secondary (white, 1px `--border-strong`), ghost (text only). All 44px minimum height, 14px/600 text.
12. **Inputs**: 44px height, radius 14, 1px `--border-strong`, visible label above, focus ring 3px `--primary-tint` plus `--primary` border.
13. **Drawer**: right side, 440px wide on desktop, shadow `--shadow-pop`, header with title and close button. Used for every add/edit form.
14. **Empty state**: one icon (optional), one friendly sentence, one action button. Max 2 lines of text. Never draw an empty bordered box with a big icon.
15. **Stat**: big number (44px display font) plus a one-line sentence under it.
16. **Calendar cell** and **Week column** (see Classes page).
17. **Command palette**: centered modal, search input, grouped results.
18. **Toast**: bottom centre, auto-dismiss 4s, with Undo for destructive actions.
19. **Skeleton**: soft pulsing blocks matching the final layout, used while loading.

Each component MUST support light and dark themes through tokens only (no hard-coded hex in component styles).

---

## 7. Interaction and motion

- Transitions 150 to 200ms, ease-out. Hover lifts nothing; it changes background colour.
- Drawers slide in from the right. Menus fade and rise 4px.
- Respect `prefers-reduced-motion`: remove slides and pulses.
- Keyboard: every control reachable by Tab, visible focus ring, `Esc` closes drawers and menus, `Ctrl/Cmd+K` opens search, `N` opens Quick Add (when no input is focused).
- Destructive actions (delete semester, delete subject) require a confirm dialog that names what will be lost.
- Optimistic updates for checkboxes and attendance marks, with Undo toast.

---

## 8. Voice and microcopy

Short, plain, friendly. Examples:

| Situation | Copy |
|---|---|
| No deadlines | "Nothing due. Enjoy the quiet." |
| No classes today | "No classes today. Good day to catch up." |
| Attendance safe | "You can miss 3 more classes and stay above 75%." |
| Attendance at risk | "Attend the next 4 classes to get back above 75%." |
| No attendance logged | "No classes marked yet. Mark today's first class to start your buffer." |
| Empty notes | "Pin your first note." |
| Exam far away | "42 days to go. Plenty of time to plan." |

Rules: active voice, no filler adverbs, no jargon, no exclamation marks except real celebrations, no em dashes. Greet by first name only on Today.

---

## 9. Page specifications

Each page uses the anatomy in section 5.2. Every page needs: loading state (skeleton), empty state, error state (one sentence plus Retry), and a mobile layout.

### 9.1 Today (REFERENCE, already designed)

Purpose: tell the student what matters right now.

Structure:
1. Header: date and semester line, h1 "Good morning/afternoon/evening, {firstName}", Search and `+ Add`.
2. **Hero**: headline "Next up: {subject}, {room}" with a right-aligned line "Starts {time} - {n} classes left today". Below it, the **day strip** with every period of the day: done, break (tea/lunch), now, next.
3. **Card row (3 columns)**:
   - Attendance buffer: big percentage, meter bar with target tick, sentence with skippable classes.
   - Due soon: up to 3 list rows (title, due chip). Footer sentence or "View all".
   - Semester journey: milestone list (Internal 1, Internal 2, Model exam, End semester) with dates or "[Add date]".
4. **Notice board**: three notice cards (pinned notes, circulars, quick notes).

Additions required beyond the mockup:
- Past classes in the day strip show two small buttons on hover/focus: **Present** and **Absent**. Marking updates the attendance buffer instantly. Unmarked past classes show a saffron "Mark" dot.
- **Risk banner** (replaces the old Academic Health card). Render ONLY when a rule is breached (attendance below target, internal mark below threshold). Place it above the hero, `--warn-bg` or `--risk-bg`, one sentence, one action link ("See details" to Progress). When all is healthy, show nothing.
- If there are no classes today, the hero says "No classes today" and the strip is replaced by the next class day preview.
- Greeting changes by time: morning (before 12:00), afternoon (12:00 to 16:59), evening (17:00 onward).

### 9.2 Classes

Header h1 "Classes". Tabs: **Timetable** | **Calendar** | **Subjects**.

**Timetable tab**
- Hero: weekly grid. Columns Monday to Saturday (hide Saturday if no slots), rows are periods with start times on the left, including break rows (tea, lunch) styled as dashed slots.
- Today's column has a `--primary-tint` header. The current slot uses the `now` style.
- Each slot shows subject short name, room, and faculty initials. Slot colour comes from the subject colour (soft tint, dark text).
- Click an empty slot to open the "Class slot" drawer (subject, day, start, end, room, type: theory/lab). Click a filled slot to edit or remove.
- Mobile: a day picker (Mon..Sat pills) and a vertical day strip for the chosen day.
- Quiet tier: "Period timings" editor link (defines bell schedule for the whole app).

**Calendar tab**
- Hero: month grid. Each day shows up to 3 dots: indigo = class day with changes or events, saffron = assignment due, red = exam. A day with no events is plain.
- Right column (320px) shows the agenda for the selected day: classes, deadlines, exams as list rows. Today is selected by default.
- Month navigation arrows plus a "Today" button. Mobile: agenda appears below the grid.

**Subjects tab**
- Grid of subject cards (3 per row desktop, 1 mobile). Each card: colour dot, course code, subject name (2 lines max), faculty, credits chip, two stats: attendance % (with status colour) and internal marks (obtained/max).
- `+ Add` on this tab defaults to "Subject".
- Click a card to open **Subject detail** (`/classes/subjects/:id`):
  - Hero: subject name, code, faculty, credits, attendance meter with buffer sentence.
  - Tabs inside: Overview | Attendance | Marks | Assignments | Notes. Each tab reuses components from the matching global page, filtered to this subject.

### 9.3 Work

Header h1 "Work". Tabs: **Assignments** | **Exams** | **Notes**.

**Assignments tab**
- Hero: a compact summary line ("3 due this week, 1 overdue") plus filter chips by subject and a status toggle (Open / Done / All).
- Sections of list rows grouped under quiet headers: Overdue (risk), This week, Later, Done (collapsed by default).
- Row: checkbox, title, subject chip, due chip (colour by urgency: overdue red, within 2 days saffron, later neutral). Click opens the edit drawer (title, subject, due date, priority, notes, attachments link).
- Empty: "Nothing due. Enjoy the quiet." with `+ Assignment`.

**Exams tab**
- Hero: **exam countdown**. Next exam name, big day count (44px), date, time, room, and a milestone list of prep steps (topics checklist progress, for example "6 of 10 units revised").
- Row of cards: other upcoming exams (compact: subject, date, days left chip).
- Quiet tier: past exams as simple rows with the result when entered.
- Exam detail (`/work/exams/:id`): date/time/venue, syllabus topics as a checklist with progress meter, linked notes, linked assignments.
- Empty: "No exams scheduled" with `Schedule exam`.

**Notes tab**
- Visual style: notice board. Masonry grid of notice cards with pin dots and tinted colours (yellow, blue, green). Pinned notes first.
- Toolbar: search, tag chips (subject names), colour filter, `+ Note`.
- Click a note opens a right drawer editor: title, body (rich text with headings, checklists, links), subject, tag, colour, pin toggle. Autosave with a small "Saved" label.
- Empty: "Pin your first note."

### 9.4 Progress

Header h1 "Progress". Tabs: **Attendance** | **Marks** | **Trends**.

**Attendance tab**
- Hero: overall attendance. Big percentage, meter with target tick (target comes from Academic Rules), sentence about the buffer or the recovery plan.
- Card row: one card per subject (attendance % big, small meter, "Attended X of Y", status chip: Safe / Close / At risk, buffer sentence).
- Quiet tier: **Register view**, a table-like list of recent sessions (date, subject, Present/Absent/Cancelled). Each row editable inline. `+ Add` defaults to "Attendance".
- Include a **What-if** helper card: choose a subject, enter "if I miss N classes", show the resulting percentage. Pure client calculation.
- Empty ("No classes marked yet") links to Today to mark the first class.

**Marks tab**
- Hero: current semester internal marks summary: total obtained/maximum and a simple bar per subject.
- Table (desktop) or stacked cards (mobile): Subject | Internal 1 | Internal 2 | Assignment | Lab | Total | Status. Status chip uses the passing threshold from Academic Rules (only when thresholds are configured; otherwise show no chip).
- Click a cell to edit inline. Empty cells show "Add".
- Semester switcher at the top lets the user view earlier semesters (read-only unless unlocked).

**Trends tab** (merges old Performance and Analytics)
- Section 1, **Performance**: line chart of GPA per semester, plus a stat card for current CGPA. Subject-wise bar chart for the active semester.
- Section 2, **Insights** (old Analytics): three to five plain-language insight cards, for example "Operating Systems is your strongest subject" or "Attendance dropped 6% since last month". Each card has one sentence and an optional link to the relevant tab.
- Charts: simple, 1 to 2 series, labelled axes, colours from the token set, text alternative (a summary sentence above the chart). No pie charts, no decoration.
- Empty: "Add marks or attendance to see trends."

### 9.5 Setup

Header h1 "Setup". Tabs: **Semesters** | **Rules** | **Appearance**.

**Semesters tab**
- Hero: the active semester card (name, date range, course count, "Active" chip).
- List of other semesters as rows with actions: Make active, Edit, Archive. Add semester via drawer (name, start, end, number).
- Switching the active semester updates the semester chip in the header, and every page filters by it.

**Rules tab** (Academic Rules)
- Group fields into cards, each with a one-line explanation:
  1. Attendance: target percentage (default 75), "close to risk" margin.
  2. Internal marks: pass threshold, max marks per component.
  3. External marks: pass threshold, max marks.
  4. Grading scale: editable grade-point table.
  5. Risk alerts: toggles for attendance, internal marks, deadlines.
- A **Basic / Advanced** switch. Basic shows only the attendance target and risk toggles. Advanced reveals thresholds and grading scale.
- Save bar sticks to the bottom when changes exist (Save, Discard).

**Appearance tab**
- Theme: Light, Dark, System (three large selectable cards with a mini preview).
- Optional: compact density toggle, week starts on Monday/Sunday.

---

## 10. Data model (reference)

Use these entities so every page shares one source of truth.

```
Semester      { id, name, number, startDate, endDate, isActive, isArchived }
Subject       { id, semesterId, code, name, shortName, faculty, credits, type[theory|lab], color }
PeriodTiming  { id, label, startTime, endTime, kind[class|break] }
ClassSlot     { id, subjectId, weekday, periodId, room }
Attendance    { id, subjectId, date, periodId, status[present|absent|cancelled] }
Assignment    { id, subjectId, title, dueDate, priority, status[open|done], notes }
Exam          { id, subjectId, title, type[internal|model|external], date, time, room, topics[{text, done}] }
Note          { id, subjectId?, title, body, color, pinned, tags[], updatedAt }
MarkEntry     { id, subjectId, component[internal1|internal2|assignment|lab|external], obtained, max }
AcademicRules { attendanceTarget, attendanceWarnMargin, internalPass?, externalPass?, gradeScale[], alerts{attendance, marks, deadlines}, mode[basic|advanced] }
```

Derived values (compute, do not store):
- Attendance % = present / (present + absent), cancelled classes excluded.
- Buffer (classes you can miss) = floor(present / target - total) where target is a fraction (for example 0.75). If negative, show the recovery count: smallest n such that (present + n) / (total + n) >= target.
- Risk state: Safe (above target + margin), Close (within margin), At risk (below target).

---

## 11. Accessibility (MUST)

- Text contrast 4.5:1 (3:1 for text 24px and larger). Check every token pair in both themes.
- Use real `<button>`, `<a>`, `<input>` with `<label>`. No clickable divs.
- Icon-only buttons need `aria-label`. Decorative SVGs get `aria-hidden="true"`.
- Touch targets 44px minimum.
- Visible focus ring on every interactive element.
- Charts include a text summary. Status never relies on colour alone.
- Tabs follow the ARIA tabs pattern with arrow-key navigation. Drawers trap focus and return it on close.
- Support 200% zoom without horizontal scrolling of the page.

---

## 12. Build guidance

- Stack: any modern component framework (React plus Tailwind or CSS modules is a good fit). Keep tokens in CSS variables so theming is a single attribute switch.
- Build order: tokens and theme, app shell, shared components (section 6), Today, then Classes, Work, Progress, Setup.
- Use real data models and seeded sample data in development. Remove sample data before shipping and show proper empty states.
- Store data locally first (IndexedDB or localStorage) unless a backend is specified. Keep data access behind a small service layer so a backend can replace it later.
- No external network calls except the font stylesheet.
- Keep each page a thin composition of shared components. If a pattern appears twice, make it a component.

---

## 13. Do and do not

Do:
- Keep one hero per page and let it dominate.
- Reuse slot, notice card, meter and milestone patterns on new pages.
- Write one-sentence explanations under every number.
- Keep empty states to one sentence and one action.

Do not:
- Add more than 4 cards in a row or more than 3 tiers on a page.
- Show "N/A" or zeros as a primary visual. Replace them with a helpful sentence.
- Add gradients, glow effects, heavy shadows or left-border accent cards.
- Use emoji as icons.
- Introduce new colours outside the token set.
- Show the Academic Health card when nothing is wrong.

---

## 14. Acceptance checklist

A page is done when all of these hold:

- [ ] Uses the shared shell, header anatomy and tabs pattern.
- [ ] Has one clear hero, then a second tier, then an optional quiet tier.
- [ ] Every card answers one question and has a one-sentence explanation.
- [ ] Loading, empty, error and populated states all exist.
- [ ] Works at 1440, 1024, 768 and 390 widths without sideways page scroll.
- [ ] Light and dark themes both pass contrast checks.
- [ ] Fully keyboard operable with visible focus.
- [ ] Copy follows section 8.
- [ ] Only token colours, fonts and radii appear in the styles.
