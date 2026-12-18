# UniScheduler: Project Report

**University timetable management system**

| | |
|---|---|
| **Pilot client** | Bahria University, Department of Software Engineering |
| **Version** | V1 (feature-complete and deployed) |
| **Report date** | 18 December 2026 |
| **Current stage** | All ten phases built; web app and generator live on Vercel |
| **Live app** | https://uni-scheduler-gray.vercel.app |
| **Source code** | https://github.com/hayat-se/Uni-Scheduler |
| **PDF report** | [UniScheduler-Project-Report.pdf](UniScheduler-Project-Report.pdf) (with class diagrams and screenshots) |

---

## Contents

1. [Executive Summary](#1-executive-summary)
2. [The Problem](#2-the-problem)
3. [Objectives](#3-objectives)
4. [Users and Roles](#4-users-and-roles)
5. [System Architecture](#5-system-architecture)
6. [Technology Stack](#6-technology-stack)
7. [Project Structure](#7-project-structure)
8. [Database Design](#8-database-design)
9. [Security Model](#9-security-model)
10. [Features by Portal](#10-features-by-portal)
11. [The Timetable Engine](#11-the-timetable-engine)
12. [Key Workflows](#12-key-workflows)
13. [Progress and Status](#13-progress-and-status)
14. [Development Timeline](#14-development-timeline)
15. [Code Review Findings](#15-code-review-findings)
16. [Recommendations and Next Steps](#16-recommendations-and-next-steps)
17. [Setup and Running](#17-setup-and-running)
18. [Documentation Map](#18-documentation-map)
- [Appendix A. Diagrams](#appendix-a-diagrams) (architecture and seven UML class diagrams)
- [Appendix B. Screenshots](#appendix-b-screenshots)

---

## 1. Executive Summary

UniScheduler is a web application that replaces manual, spreadsheet-based university timetabling. A department's Coordinator builds the weekly timetable for each student section on an interactive grid. Each time a class is placed, the system checks the university's scheduling rules and catches clashes: the same teacher, room or section booked twice at the same time. Once the timetable is clean, the Coordinator publishes it, and the teachers and Head of Department are notified in the app.

The system has four separate portals (Admin, Head of Department, Coordinator, Teacher). Accounts go through a chain of approvals, and access is enforced in the database itself through PostgreSQL Row-Level Security, not only in the user interface.

**Where it stands today:**

- **Working:** authentication and the approval chain; the Admin and HOD portals; the Coordinator's master data, including groups for prerequisite and special courses; the full timetable editor with rule validation, conflict highlighting, a heatmap, availability warnings, undo and redo, copying between sections, statistics, an audit trail, HOD approval of changes and publishing; **Auto-generate** with a genetic-algorithm service; leave requests, attendance, makeup classes and missed-hours monitoring; the Teacher portal; notifications for all 27 events with optional email; PDF export with an institutional layout; automated tests and CI.
- **Left:** deploying (configuration is ready), matching the university's official PDF template, and testing on real phones.

The codebase is about 14,500 lines of React and JavaScript across 33 pages, a 680-line Python generator service, and about 3,400 lines of SQL migrations for a 21-table Supabase schema, with unit, generator and database tests.

---

## 2. The Problem

Timetables in the department are built by hand. That is slow and error-prone:

- **Clashes are found late.** A teacher double-booked across two sections, or two classes in the same room, is often found only after the timetable is circulated.
- **The rules are easy to break by hand.** Labs need three consecutive slots in a lab room, a 3-credit-hour theory course is split over two days, and Friday prayers (Jumma) block the middle of the day.
- **There is no single source of truth.** Changes travel by message and spreadsheet, and there is no record of who changed what or when.
- **Responsibilities are spread out.** The HOD assigns courses to teachers, the Coordinator builds the timetable and teachers need to see it, but there is no shared system that connects them.

---

## 3. Objectives

1. Give each role its own portal with exactly the permissions it needs.
2. Let the Coordinator build timetables on a visual weekly grid.
3. Validate every class against the hard scheduling rules before it is saved.
4. Show clashes immediately: highlighted cells, conflict counts and a heatmap.
5. Keep a full audit trail of every timetable change.
6. Publish timetables and notify the people affected.
7. Generate a complete, clash-free timetable automatically in under 30 seconds.
8. Handle teacher leave, makeup classes and missed-hours monitoring.
9. Export timetables to PDF in the university's format.

---

## 4. Users and Roles

| Role | Scope | How the account is created | Who activates it |
|---|---|---|---|
| **Admin** | Whole system | Created by hand in Supabase (`supabase/create-admin.sql`) | n/a |
| **HOD** (Head of Department) | Own department | Self-registration | Admin |
| **Coordinator** | Own department | Self-registration | The department's HOD |
| **Teacher** | Own data | Self-registration | The department's Coordinator |

New accounts are **inactive** until approved, and they see a "Pending Approval" page that names the person who will approve them. Admin accounts cannot be created through the app.

**What each role does:**

- **Admin**: manages departments and all users, and approves HODs.
- **HOD**: approves Coordinators, assigns courses to teachers per section, views teacher profiles, views published timetables, toggles Coordinator autonomy and reviews timetable changes.
- **Coordinator**: approves Teachers, manages semesters, sections, groups, courses and rooms, builds (or auto-generates), validates and publishes timetables, and runs the semester: leave requests, attendance, makeup classes and missed-hours levels.
- **Teacher**: views their own timetable, sets weekly availability, requests leave, and asks for or answers makeup classes.

---

## 5. System Architecture

UniScheduler is a single-page React application that talks directly to Supabase. There is no custom backend server yet. Business rules live in two places: the React pages (scheduling validation) and the database (security policies, triggers and functions).

```mermaid
flowchart LR
    subgraph Browser["Browser: React SPA (Vite)"]
        UI["Role portals<br/>Admin · HOD · Coordinator · Teacher"]
        AUTH["AuthContext<br/>session + profile"]
        VAL["Timetable validation<br/>(client-side)"]
    end

    subgraph Supabase
        SA["Supabase Auth<br/>(JWT sessions)"]
        DB[("PostgreSQL<br/>21 tables")]
        RLS["Row-Level Security<br/>policies"]
        TRG["Triggers & functions<br/>handle_new_user · guard_user_update<br/>sync_department_heads · reject_user"]
        RT["Realtime<br/>(notifications)"]
    end

    GA["Python FastAPI<br/>Genetic Algorithm (Vercel)"]
    EF["Edge Function<br/>send-notification-email"]
    RS["Resend<br/>(email)"]

    UI --> AUTH --> SA
    UI --> VAL --> DB
    UI -->|queries| RLS --> DB
    DB --- TRG
    DB --> RT -->|live bell updates| UI
    UI -->|Auto-generate| GA
    DB -->|webhook on new notification| EF --> RS
```

**Request flow:** the browser signs in with Supabase Auth and receives a JWT. Every database query carries that token, and PostgreSQL's RLS policies decide row by row what the user may read or change, based on their role and department.

---

## 6. Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| UI framework | React 18 | Components and state |
| Build tool | Vite 5 | Dev server and production build |
| Routing | React Router 6 | Role-protected routes and nested layouts |
| Styling | Tailwind CSS 3 | Utility-first styling |
| Icons | Lucide React | Icon set |
| Feedback | react-hot-toast | Success and error toasts |
| Dates | date-fns | Date formatting |
| Backend | Supabase | PostgreSQL, Auth, RLS, Realtime |
| Linting | ESLint 8 + React plugins | Code quality |
| Generator | Python 3.12, FastAPI, genetic algorithm (`ga-service/`) | Automatic timetable generation |
| Email | Supabase Edge Function + Resend | Email copies of notifications |
| PDF | jsPDF | Timetable PDF export |
| Testing | Vitest, pytest, GitHub Actions | Unit tests and continuous integration |
| Hosting | Vercel (web app and generator) | Deployment |

---

## 7. Project Structure

```
Uni Scheduler/
├── src/
│   ├── App.jsx                  Route table for all four portals
│   ├── main.jsx                 Entry point
│   ├── index.css                Tailwind and shared component classes
│   ├── lib/
│   │   ├── supabase.js          Supabase client
│   │   ├── timetable.js         Shared days, slots, colours and the Friday rule
│   │   ├── teacherData.js       Teacher portal data loading
│   │   └── pdfExport.js         A4 landscape timetable PDF (jsPDF, loaded on demand)
│   ├── contexts/AuthContext.jsx Session, profile and role helpers
│   ├── components/
│   │   ├── ProtectedRoute.jsx   Role gate and "account pending" screen
│   │   ├── PublicRoute.jsx      Sends signed-in users to their portal
│   │   ├── NotificationBell.jsx Realtime notification dropdown
│   │   ├── TimetableGrid.jsx    Read-only timetable grid
│   │   └── LoadingSpinner.jsx
│   ├── layouts/                 Sidebar shell for each portal
│   └── pages/
│       ├── auth/                Role select, login, register, pending
│       ├── admin/               Dashboard, departments, users, approvals
│       ├── hod/                 Dashboard, timetable, courses, teachers, approvals, settings
│       ├── coordinator/         Dashboard, timetable, approvals, semesters,
│       │                        sections, courses, rooms, teachers
│       └── teacher/             Dashboard, my timetable, availability
├── supabase/
│   ├── migrations/              Schema, functions and RLS (the source of truth)
│   ├── seed.sql                 Sample departments, rooms and courses
│   ├── create-admin.sql         Promotes a dashboard-created user to admin
│   └── config.toml              Supabase CLI configuration
├── docs/
│   ├── REQUIREMENTS.md          Full requirements with implementation status
│   └── PROJECT_REPORT.md        This report
├── .kiro/specs/                 Phase 3 requirements, design and task list
└── README.md                    Overview and setup
```

**Size of the main pages (lines of code):**

| Page | Lines |
|---|---|
| `coordinator/TimetablePage.jsx` | 2,647 |
| `hod/TimetablePage.jsx` | 602 |
| `hod/CourseAssignmentPage.jsx` | 447 |
| `admin/UsersPage.jsx` | 425 |
| Remaining 19 pages | 150–350 each |

---

## 8. Database Design

The database has **21 tables**: 20 defined in [`supabase/migrations/20261007000001_schema.sql`](supabase/migrations/20261007000001_schema.sql), and `missed_hours_alerts`, added by `20261218000002_leave_makeup_attendance.sql`.

### 8.1 Tables by area

| Area | Tables | Used by the app today? |
|---|---|---|
| **Organisation** | `departments`, `users`, `department_settings` | Yes |
| **Academic data** | `semesters`, `sections`, `courses`, `rooms`, `special_groups` | Yes |
| **Teaching** | `course_assignments`, `teacher_availability` | Yes |
| **Timetable** | `timetable_slots`, `timetable_changes` | Yes |
| **Notifications** | `notifications` | Yes |
| **Attendance** | `class_attendance`, `missed_hours_config`, `missed_hours_alerts` | Yes |
| **Leave and makeup** | `leave_requests`, `makeup_classes`, `makeup_requests` | Yes |
| **System** | `audit_log`, `availability_refresh_requests` | Yes |

### 8.2 Core relationships

```mermaid
erDiagram
    departments ||--o{ users : "has staff"
    departments ||--o{ semesters : has
    departments ||--o{ courses : offers
    departments ||--o{ rooms : owns
    semesters ||--o{ sections : contains
    courses ||--o{ course_assignments : "taught as"
    users ||--o{ course_assignments : "teaches"
    sections ||--o{ course_assignments : "receives"
    course_assignments ||--o{ timetable_slots : "scheduled as"
    rooms ||--o{ timetable_slots : hosts
    timetable_slots ||--o{ timetable_changes : "audited by"
    users ||--o{ notifications : receives
```

- A **course assignment** is the central link: *this teacher* teaches *this course* to *this section* in *this semester*. The HOD creates it.
- A **timetable slot** places one course assignment on a day, from `start_slot` to `end_slot`, in a room.
- **`timetable_changes`** is both the audit trail and the HOD's review queue (`status`: pending, approved or rejected).

### 8.3 Built-in data rules

- `start_slot` and `end_slot` lie between 1 and 9, and `end_slot ≥ start_slot`.
- `day` is Monday to Friday.
- Course credit hours are 1, 2 or 3; course type is `theory` or `lab`; room type is `classroom` or `lab`.
- A slot or assignment belongs to either a section or a special group, never both.
- Course short codes and room numbers are unique within a department.

---

## 9. Security Model

Security is enforced **in the database**, so the rules hold even if someone calls the API directly and bypasses the UI.

### 9.1 Row-Level Security

All 21 tables have RLS enabled ([`20261007000003_rls.sql`](supabase/migrations/20261007000003_rls.sql)). Two helper functions, `get_user_role()` and `get_user_department()`, return nothing for an account that is not yet active, so a pending account matches no policy.

| Data | Who can read | Who can change |
|---|---|---|
| Departments | Everyone (active only, when signed out) | Admin |
| Users | Self, own department, Admin | Admin; HOD (activate Coordinators); Coordinator (activate Teachers); self (name and title) |
| Semesters, sections, courses, rooms | Own department | Coordinator, Admin |
| Course assignments | Own department | HOD, Admin |
| Timetable slots | Coordinator and HOD: all, including drafts. Teachers: **published only** | Coordinator, Admin |
| Timetable changes | Coordinator, HOD | Coordinator inserts; HOD reviews |
| Teacher availability | Self; Coordinator and HOD of the department | The teacher only |
| Notifications | Recipient only | Staff send within their department; recipient marks read or deletes |
| Leave, makeup, audit log | Admin only, until those features are built | Admin only |

### 9.2 Database triggers and functions

([`20261007000002_functions.sql`](supabase/migrations/20261007000002_functions.sql))

| Function | What it does |
|---|---|
| `handle_new_user()` | Creates the profile row at sign-up, on the server. Accounts always start inactive, registering as admin is refused, and an active department is required. |
| `guard_user_update()` | Column-level control: only an Admin can change role, department or email; users cannot activate themselves; a HOD or Coordinator may change only `is_active`, and only on the role directly below them in their own department. |
| `sync_department_heads()` | Keeps `departments.hod_id` and `coordinator_id` in step automatically when a HOD or Coordinator is approved, deactivated or moved. |
| `reject_user()` | Fully deletes a pending registration so the email can be used again. Refused for active accounts and for accounts that have course assignments. |

---

## 10. Features by Portal

### 10.1 Authentication (all users)
- Role selection landing page, then login or registration
- Registration with full name, title prefix (Mr., Ms., Mrs., Dr., Prof., Engr.), email, password and department
- "Pending approval" screen that names the approver
- Sessions persist across reloads; users are redirected to their own portal automatically

### 10.2 Admin portal
- **Dashboard:** counts of departments, users, active users and pending users
- **Departments:** create, edit and deactivate, with search; shows the assigned HOD and Coordinator
- **Users:** search, filter by role and status, activate, deactivate and edit
- **Approvals:** approve, reject or deactivate HOD registrations

### 10.3 HOD portal
- **Dashboard:** department overview and recent timetable changes
- **Approvals:** approve, reject or deactivate Coordinators
- **Course assignment:** assign a teacher to a course for a section and semester, taught to the whole section or to one of its groups
- **Teacher profiles:** assigned courses, availability grid, hours to make up (missed and cancelled classes, by class length) against the department's alert levels
- **Timetable (read-only):** published timetables by semester and section; opens directly from a notification link (`?section=<id>`)
- **Change review:** with Coordinator autonomy off, every class the Coordinator adds, changes or removes (and "clear all") arrives as a request. The HOD approves it, which applies it after a fresh clash check, or rejects it with a note. The Coordinator is notified either way
- **Settings:** turn Coordinator autonomy on or off (off by default: changes need HOD approval)

### 10.4 Coordinator portal
- **Dashboard:** department overview
- **Approvals:** approve, reject or deactivate Teachers
- **Master data:** semesters, sections, groups (prerequisite or special courses, 10–25 students, within one section), courses, rooms and the teacher list; from the teacher list the Coordinator can ask all teachers to update their availability by a deadline
- **Timetable editor:** see [Section 11](#11-the-timetable-engine), including **Auto-generate**: the genetic-algorithm service drafts a clash-free timetable for the section (Quick 10 s or Thorough 30 s), the Coordinator previews it, and it is checked again before it replaces the section's classes (or goes to the HOD for approval)
- **Leave requests:** approve or reject teachers' planned and emergency leave, with a note; copy a cancellation notice for Microsoft Teams
- **Attendance:** mark each day's classes conducted, missed or cancelled
- **Makeup classes:** arrange a makeup for a missed class from suggested free times (Recommended mode: the teacher accepts or declines within 48 hours) or at a chosen time (Manual mode); record whether it was held; copy a Teams announcement
- **Missed hours:** set the warning, alert and critical levels for the semester and see each teacher's hours to make up

### 10.5 Teacher portal
- **Dashboard:** courses, classes and teaching hours per week, today's (or the next) classes, and a reminder if availability has not been set for the semester
- **My Timetable:** published classes across all sections for a chosen semester, a course list with scheduled hours, and PDF export
- **Availability:** a weekly grid per semester to mark unavailable slots (a whole day can be switched at once); the Coordinator is warned when scheduling a class in one of them
- **Leave:** request planned or emergency leave for chosen classes on a date, and withdraw a pending request
- **Makeup classes:** hours to make up and the alert level, proposed makeup times to accept or decline, requests for a makeup with up to three preferred times, and upcoming makeups

### 10.6 Notifications
- A bell in each portal with an unread count, updated live through Supabase Realtime
- Clicking a notification opens the related page
- Raised by database triggers for all 27 events: account approvals, course assignments, timetable publishing and change requests, leave, makeup classes, missed-hours levels and availability requests
- An email copy of each notification through a Supabase Edge Function and Resend; each user turns email on or off from the bell

---

## 11. The Timetable Engine

### 11.1 Weekly time grid

| Slot | Time | Notes |
|---|---|---|
| S1 | 8:30–9:25 | |
| S2 | 9:30–10:25 | |
| S3 | 10:30–11:25 | |
| S4 | 11:30–12:25 | |
| S5 | 12:30–1:25 | **Blocked on Friday (Jumma)** |
| S6 | 1:30–2:25 | **Blocked on Friday (Jumma)** |
| S7 | 2:30–3:25 | |
| S8 | 3:30–4:25 | |
| S9 | 4:30–5:25 | |

Each slot is 55 minutes long, with a 5-minute changeover.

### 11.2 Hard scheduling rules

Every create and edit runs through `validateSlot()`, which applies seven checks. If any check fails, the save is blocked and every reason is shown.

| # | Rule | Constraint |
|---|---|---|
| 1 | **Jumma break** | Nothing may overlap Friday S5–S6 |
| 2 | **Lab (1 CH)** | Exactly 3 consecutive slots, in a room of type `lab` |
| 3 | **Theory 2 CH** | Exactly 2 consecutive slots on one day |
| 4 | **Theory 3 CH** | Two sessions on two different days: one of 1 slot and one of 2 slots |
| 5 | **Teacher clash** | A teacher cannot teach two classes at the same time, in any section |
| 6 | **Room clash** | A room cannot be booked twice at the same time |
| 7 | **Section clash** | A section cannot have two classes at the same time |

### 11.3 Editor features

| Feature | Description |
|---|---|
| Interactive grid | Days × slots, with multi-slot classes merged into one cell and a consistent colour per course |
| Create a class | Click an empty cell, pick a course assignment and room; the duration is pre-filled from credit hours |
| Edit or delete | Click a class to change course, room, day or time, or to delete it (with confirmation) |
| Conflict highlighting | Classes with problems get a red border, a count badge and a tooltip listing the issues |
| Conflict heatmap | Toggle that colours each cell green (0), yellow (1–2) or red (3+) by number of conflicts |
| Audit trail | Every create, update, delete, publish, unpublish and bulk delete is recorded with old and new values, user and time |
| Change history | Modal showing the last 50 changes for the section |
| Publish | Warns if conflicts remain, publishes every slot in the section and notifies teachers and the HOD |
| Publish lock | A published timetable cannot be edited until it is unpublished |
| Clear All | Deletes every slot in a section after confirmation, logged as a bulk delete |
| Undo and redo | Steps back and forward through the last 20 changes (buttons, Ctrl+Z, Ctrl+Y); each step is checked against the rules and logged |
| Copy to another section | Copies a section's classes into another section of the semester, with that section's own teachers; a class that would clash is left out and the reason is shown |
| Statistics panel | Scheduled hours, conflicts, unscheduled courses, average teacher load and room utilisation for the semester |
| Availability marks | The course dropdown marks a teacher who has said they cannot teach at the chosen time |

---

## 12. Key Workflows

### 12.1 Account approval chain

```mermaid
sequenceDiagram
    actor U as New user
    participant App
    participant DB as Supabase
    actor A as Approver

    U->>App: Register (role, department)
    App->>DB: auth.signUp with metadata
    DB->>DB: handle_new_user() creates an inactive profile
    App-->>U: "Pending approval by ..."
    A->>App: Opens Approvals page
    alt Approve
        App->>DB: is_active = true
        DB->>DB: guard_user_update() checks permission
        DB->>DB: sync_department_heads() links HOD/Coordinator
        U->>App: Log in: lands in own portal
    else Reject
        App->>DB: rpc reject_user()
        DB->>DB: Deletes the account (email can be reused)
    end
```

Admin approves **HOD** → HOD approves **Coordinator** → Coordinator approves **Teacher**.

### 12.2 Timetable lifecycle

```mermaid
flowchart LR
    A["Coordinator creates<br/>semesters, sections,<br/>courses, rooms"] --> B["HOD assigns courses<br/>to teachers per section"]
    B --> C["Coordinator places<br/>classes on the grid"]
    C --> D{"validateSlot():<br/>7 rules"}
    D -->|fails| C
    D -->|passes| E["Slot saved (draft)<br/>+ audit record"]
    E --> F{"Publish?"}
    F -->|conflicts| G["Warning dialog"] --> F
    F -->|yes| H["All section slots published<br/>Teachers + HOD notified"]
    H -->|unpublish to edit| C
```

---

## 13. Progress and Status

### 13.1 Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation: database, RLS, auth, Admin portal | ✅ Complete |
| 2 | HOD portal | ✅ Complete |
| 3 | Timetable core: grid, editing, validation, heatmap, audit, publishing | ✅ Complete, including groups and Auto-generate |
| 4 | Automatic generation (FastAPI + Genetic Algorithm) | ✅ Complete (`ga-service/`) |
| 5 | Leave, makeup classes, hours monitoring | ✅ Complete |
| 6 | Teacher portal | ✅ Complete |
| 7 | Notifications: email and the full set of 27 events | ✅ Complete (email needs the database webhook set up) |
| 8 | PDF export | 🟡 Institutional layout done; the official template was not available |
| 9 | Testing and polish | ✅ Unit, generator, database and browser tests; CI; touch-size controls; pages loaded on demand |
| 10 | Deployment | ✅ Live on Vercel: web app and generator (`vercel.json`, `ga-service/vercel.json`, `docs/DEPLOYMENT.md`); `render.yaml` kept as an alternative for the generator |

### 13.2 Requirement coverage

Taken from [`REQUIREMENTS.md`](REQUIREMENTS.md) and checked against the code:

| Area | Done | Partial | Planned |
|---|---|---|---|
| Authentication | 8 | 0 | 0 |
| Admin portal | 5 | 0 | 0 |
| HOD portal | 8 | 0 | 0 |
| Coordinator master data | 7 | 0 | 0 |
| Timetable core | 21 | 1 | 0 |
| Notifications | 4 | 0 | 0 |
| Teacher portal | 5 | 0 | 0 |
| Leave and makeup | 6 | 0 | 0 |
| **Total** | **64** | **1** | **0** |

64 of the 65 V1 requirements are implemented. The one partial item is the PDF's exact institutional template, which was not available.

### 13.3 Still open

- PDF export in the university's exact template (needs the official template)
- Testing on real iOS and Android devices, and measuring the timing targets (Phase 3 tasks 30–31)
- Email copies of notifications need a Resend key, the Edge Function and the database webhook on each Supabase project (`docs/DEPLOYMENT.md`)
- A pre-publish completeness check: publishing warns about clashes, but not yet about courses with hours still unscheduled

---

## 14. Development Timeline

| Date | Milestone |
|---|---|
| 28 Apr 2026 | Phase 1 finished: foundation, database, auth, Admin portal |
| 29 Apr 2026 | Phase 2: HOD portal |
| 30 Apr 2026 | Phase 3 started: Coordinator timetable page |
| 1 May 2026 | Timetable grid; create, edit and delete; teacher clash, Jumma and lab rules |
| 2 May 2026 | Full validation, conflict highlighting, change history |
| 3–4 May 2026 | Clear All, HOD timetable view fixes, department link fixes |
| 30 Sep 2026 | Requirements document rewritten with implementation status |
| 7 Oct 2026 | Database rebuilt as clean Supabase migrations with rewritten access rules; registration, notification, history, reject and publish-lock fixes |
| 17 Dec 2026 | Project folder cleaned; Teacher portal (dashboard, timetable, availability); semester-scoped and faster clash checks; availability warning; PDF export; notification and text fixes; HOD approval workflow |
| 18 Dec 2026 | Copying a timetable to another section; statistics panel; undo and redo; unavailable teachers marked in the course dropdown; groups; Auto-generate (genetic algorithm service); leave, makeup classes, attendance and missed hours; e-mail notifications; database clash trigger; unit, generator, database and browser tests; CI; deployment on Vercel; project report with class diagrams and screenshots |

---

## 15. Code Review Findings

I read the code to confirm the status above, and found the following issues. Items marked *Fixed* were resolved on 17 Dec 2026.

### 15.1 Correctness

| # | Issue | Where | Effect |
|---|---|---|---|
| 1 | *Fixed.* **Clash checks ignored the semester.** They now look only at sections of the selected semester. The teacher and room clash queries filter only by day and time, across every section in the department. Saved slots never get a `semester_id`, so they cannot be filtered by semester either. | `coordinator/TimetablePage.jsx`: `validateTeacherConflict`, `validateRoomConflict`, slot insert | Once a second semester exists, last semester's classes will block this semester's timetable with false clashes. |
| 2 | *Fixed.* The `validate_timetable_slot` trigger now rejects a class that clashes with a teacher, room or section in the same semester. Previously: **Clashes are only checked in the browser.** The database has no rule that prevents two overlapping slots for the same teacher or room. | `timetable_slots` table | Two Coordinators saving at the same moment, or a direct API call, can create a real clash. This weakens requirement NFR-9. |
| 3 | *Fixed.* Changes now become pending requests when autonomy is off, and the HOD's decision applies or discards them in the database. Previously: **The HOD review workflow was not connected.** Every change is logged as `approved`, and the Coordinator page never reads the autonomy setting. Approving or rejecting in the HOD screen only changes the record's status; it does not apply or undo the change. | `logTimetableChange` (status hard-coded); `HODSettingsPage`; `hod/TimetablePage.jsx` | The autonomy toggle has no effect, and the HOD's review queue is always empty. |
| 4 | *Fixed* (the page now exists). **Teacher notifications led nowhere.** Publish notifications link teachers to `/teacher/timetable`, which does not exist. | `sendPublishNotifications` | Teachers land on the "Coming soon" page. |
| 5 | *Partly fixed* (the statistics panel now lists courses with hours still missing). **A 3 CH course can be left half-scheduled.** The first session of a 3 CH course is accepted on its own, and nothing checks for the second before publishing. | `validateTheory3CHRules`, publish flow | A section can still be published with missing class hours: publishing does not warn about them. |

### 15.2 Performance

- *Fixed.* Validation now loads the semester's slots once and checks every slot in memory, so a full re-validation takes two requests instead of hundreds. Previously: **Full re-validation made many network requests.** After every load or edit, `validateAllSlots()` validates every slot one at a time, and each validation makes about 4 to 7 database requests. A 40-slot section therefore makes 200 or more sequential requests. This puts NFR-1 (load a 50-slot timetable in under 2 s) at risk. Fetching the department's slots once and checking overlaps in memory would remove almost all of these requests.

### 15.3 Maintainability

- `coordinator/TimetablePage.jsx` is 3,293 lines in one component: data loading, seven validators, the modals, publishing, approval requests, undo and redo, notifications and the grid. The statistics and copy logic were written as separate modules (`src/lib/timetableStats.js`, `src/lib/timetableCopy.js`). Moving the validators into a `src/lib/timetableRules.js` module would make them testable and reusable by the planned auto-generator.
- *Fixed.* The grid constants (`DAYS`, `SLOTS`, the Friday rule) now live in `src/lib/timetable.js`.
- *Fixed.* Vitest unit tests (`src/lib/__tests__/`) and generator tests (`ga-service/tests/`) now run in GitHub Actions on every push. Previously: **There are no automated tests.**

### 15.4 Documentation and housekeeping

- The outdated `Guides/` folder, the loose feature and fix notes, and the superseded SQL scripts in `supabase/history/` were removed (they remain in git history). Setup now lives in the root `README.md`.
- `supabase/create-admin.sql` has an uncommitted change (the admin email). Keep real email addresses out of commits.

### 15.5 Build and lint

- `npm run build` and `npm run lint` both pass. *Fixed:* pages now load on demand with `React.lazy`, which removed the warning about a main bundle over 500 kB.

---

## 16. Recommendations and Next Steps

**Short term (fix before adding features):**

1. ~~Restrict clash checks to the selected semester.~~ Done.
2. ~~Add database-level protection against teacher and room double-booking.~~ Done (validation trigger).
3. ~~Load the slots once and validate in memory.~~ Done.
4. ~~Connect the autonomy setting to an approval workflow.~~ Done.
5. ~~Fix the teacher notification link.~~ Done.

**Medium term (finish V1):**

6. ~~**Teacher portal**: personal timetable and availability editor.~~ Done.
7. **Pre-publish completeness check**: every assignment fully scheduled and every 3 CH course has both sessions.
8. **PDF export**: a generic A4 export is done; match the institutional template once a sample is available.
9. ~~**Leave and makeup module**.~~ Done, with attendance and missed-hours tracking.

**Longer term:**

10. ~~**Auto-generation service** (FastAPI and a Genetic Algorithm).~~ Done (`ga-service/`).
11. ~~**Email notifications** through Resend, and the full set of 27 notification events.~~ Done.
12. ~~**Tests**.~~ Done: unit, generator, database and browser tests, and CI.
13. ~~**Deployment**.~~ Done: web app and generator on Vercel.

**Next:** a student portal, the official PDF template, exam scheduling, multi-campus support, and integration with the university's ERP and LMS.

---

## 17. Setup and Running

**Requirements:** Node.js 18 or later, npm, and a Supabase project.

```bash
# 1. Install dependencies
npm install

# 2. Create .env in the project root
VITE_SUPABASE_URL=<your-supabase-url>
VITE_SUPABASE_ANON_KEY=<your-anon-key>

# 3. Set up the database: run in order in the Supabase SQL Editor
#    (or use `supabase db push` with the Supabase CLI)
supabase/migrations/20261007000001_schema.sql
supabase/migrations/20261007000002_functions.sql
supabase/migrations/20261007000003_rls.sql
supabase/migrations/20261217000001_hod_approval.sql
supabase/seed.sql            # optional sample data

# 4. Create the first admin
#    Dashboard → Authentication → Add user (Auto Confirm),
#    then put that email in supabase/create-admin.sql and run it.

# 5. Run
npm run dev        # development server
npm run build      # production build into dist/
npm run lint       # ESLint
npm run preview    # serve the production build
```

**First-use order:** the Admin creates departments → a HOD registers and the Admin approves them → a Coordinator registers and the HOD approves them → Teachers register and the Coordinator approves them → the Coordinator adds semesters, sections, courses and rooms → the HOD assigns courses → the Coordinator builds and publishes the timetable.

---

## 18. Documentation Map

| Document | Contents |
|---|---|
| [`README.md`](../README.md) | Overview, setup and project layout |
| [`REQUIREMENTS.md`](REQUIREMENTS.md) | Full requirements with ✅/🟡/⬜ status. **The most accurate status reference.** |
| [`.kiro/specs/phase-3-timetable-core/`](../.kiro/specs/phase-3-timetable-core/) | Phase 3 requirements, design and task breakdown |
| [`supabase/migrations/`](../supabase/migrations/) | **Source of truth** for the database |
| `UniScheduler-SRS-v1-0.docx` | Full Software Requirements Specification (not in the repository) |
| [`UniScheduler-Project-Report.pdf`](UniScheduler-Project-Report.pdf) | The project report as a PDF: design, class diagrams, screenshots, testing |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Deploying the database, generator, e-mail and web app |
| [`diagrams/`](diagrams/), [`screenshots/`](screenshots/), [`videos/`](videos/) | UML and architecture diagrams, screens of every portal, demo recordings |

---

## Appendix A. Diagrams

Drawn with Graphviz from the code: the database migrations, `ga-service/` and `src/`. Each image has its `.dot` source next to it in [`diagrams/`](diagrams/). In the domain diagrams (1 to 4) each class is a database table: the attributes are its main columns and the operations are the database functions and triggers that act on it.

Notation: filled diamond = composition, hollow diamond = aggregation, arrow = navigable association, dashed arrow = dependency, hollow triangle = inheritance, dashed box = a class shown in full in another diagram.

### A.1 System architecture

The web app, Supabase, the generator service and e-mail.

![System architecture](diagrams/architecture.svg)

### A.2 Class diagram 1: organisation

Users, departments and the academic structure. A course assignment links a course and a teacher to a section, or to one of its special groups.

![Class diagram 1: organisation](diagrams/class-1-organisation.svg)

### A.3 Class diagram 2: timetable

Timetable classes and change control. Every change is a TimetableChange; when autonomy is off it stays pending until the HOD reviews it.

![Class diagram 2: timetable](diagrams/class-2-timetable.svg)

### A.4 Class diagram 3: availability and notifications

Teacher availability, notifications, e-mail and the audit log.

![Class diagram 3: availability and notifications](diagrams/class-3-availability-notifications.svg)

### A.5 Class diagram 4: leave and makeup

Leave requests, makeup requests and classes, attendance and missed-hours alerts.

![Class diagram 4: leave and makeup](diagrams/class-4-leave-makeup.svg)

### A.6 Class diagram 5: generator API

The generator's request and response models (Pydantic), served by the FastAPI app.

![Class diagram 5: generator API](diagrams/class-5-generator-api.svg)

### A.7 Class diagram 6: genetic algorithm

A Problem holds the class sessions to place, and scores, crosses, mutates and improves candidate timetables.

![Class diagram 6: genetic algorithm](diagrams/class-6-generator-engine.svg)

### A.8 Class diagram 7: front end

Main front-end components: the router, sign-in context, portal layouts, timetable pages and shared modules.

![Class diagram 7: front end](diagrams/class-7-frontend.svg)

---

## Appendix B. Screenshots

The running application with sample data for the Department of Software Engineering (Fall 2026). Full-size images are in [`screenshots/`](screenshots/). Two screen recordings are in [`videos/`](videos/): the [Teacher portal](videos/demo-1-teacher-portal.mp4), and [Auto-generate with HOD approval](videos/demo-2-generate-and-approve.mp4).

### B.1 Sign-in

<table>
<tr>
<td width="50%" valign="top"><img src="screenshots/sign-in-role-select.png" alt="Home page: choose a role to sign in or register"><br>Home page: choose a role to sign in or register</td>
<td width="50%" valign="top"><img src="screenshots/sign-in-coordinator.png" alt="Coordinator sign-in"><br>Coordinator sign-in</td>
</tr>
</table>

### B.2 Admin portal

<table>
<tr>
<td width="50%" valign="top"><img src="screenshots/admin-dashboard.png" alt="Admin dashboard"><br>Admin dashboard</td>
<td width="50%" valign="top"><img src="screenshots/admin-departments.png" alt="Departments with their HOD and coordinator"><br>Departments with their HOD and coordinator</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/admin-users.png" alt="Users, roles and account status"><br>Users, roles and account status</td>
<td width="50%" valign="top"><img src="screenshots/admin-hod-approvals.png" alt="HOD registrations waiting for approval"><br>HOD registrations waiting for approval</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/admin-activity-log.png" alt="Activity log"><br>Activity log</td>
<td width="50%"></td>
</tr>
</table>

### B.3 Coordinator portal

<table>
<tr>
<td width="50%" valign="top"><img src="screenshots/coordinator-timetable-builder.png" alt="Timetable builder: statistics, clash badges and a change waiting for HOD approval"><br>Timetable builder: statistics, clash badges and a change waiting for HOD approval</td>
<td width="50%" valign="top"><img src="screenshots/coordinator-auto-generate.png" alt="Auto-generate: a clash-free draft from the genetic algorithm"><br>Auto-generate: a clash-free draft from the genetic algorithm</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/coordinator-change-history.png" alt="Change history with before and after values"><br>Change history with before and after values</td>
<td width="50%" valign="top"><img src="screenshots/coordinator-heatmap.png" alt="Clash heatmap of the week"><br>Clash heatmap of the week</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/coordinator-dashboard.png" alt="Coordinator dashboard"><br>Coordinator dashboard</td>
<td width="50%" valign="top"><img src="screenshots/coordinator-groups.png" alt="Special and prerequisite groups"><br>Special and prerequisite groups</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/coordinator-teachers.png" alt="Teachers, with a request to update availability"><br>Teachers, with a request to update availability</td>
<td width="50%" valign="top"><img src="screenshots/coordinator-courses.png" alt="Courses with credit hours and type"><br>Courses with credit hours and type</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/coordinator-rooms.png" alt="Classrooms and labs"><br>Classrooms and labs</td>
<td width="50%" valign="top"><img src="screenshots/coordinator-teacher-approvals.png" alt="Teacher registrations waiting for approval"><br>Teacher registrations waiting for approval</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/coordinator-leave-requests.png" alt="Leave requests waiting for a decision"><br>Leave requests waiting for a decision</td>
<td width="50%" valign="top"><img src="screenshots/coordinator-makeup-classes.png" alt="Makeup classes: requests, missed classes and proposals"><br>Makeup classes: requests, missed classes and proposals</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/coordinator-attendance.png" alt="Attendance: held, missed or cancelled"><br>Attendance: held, missed or cancelled</td>
<td width="50%" valign="top"><img src="screenshots/coordinator-missed-hours.png" alt="Missed hours with warning, alert and critical levels"><br>Missed hours with warning, alert and critical levels</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/notifications.png" alt="Notifications, with the e-mail switch"><br>Notifications, with the e-mail switch</td>
<td width="50%"></td>
</tr>
</table>

### B.4 HOD portal

<table>
<tr>
<td width="50%" valign="top"><img src="screenshots/hod-dashboard.png" alt="HOD dashboard with pending changes"><br>HOD dashboard with pending changes</td>
<td width="50%" valign="top"><img src="screenshots/hod-pending-changes.png" alt="Reviewing timetable change requests"><br>Reviewing timetable change requests</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/hod-course-assignment.png" alt="Course assignment"><br>Course assignment</td>
<td width="50%" valign="top"><img src="screenshots/hod-teacher-profiles.png" alt="Teacher profile: courses, hours to make up, availability"><br>Teacher profile: courses, hours to make up, availability</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/hod-timetable.png" alt="Published section timetable"><br>Published section timetable</td>
<td width="50%" valign="top"><img src="screenshots/hod-settings.png" alt="Department settings: coordinator autonomy"><br>Department settings: coordinator autonomy</td>
</tr>
</table>

### B.5 Teacher portal

<table>
<tr>
<td width="50%" valign="top"><img src="screenshots/teacher-dashboard.png" alt="Teacher dashboard with a makeup proposal and a missed-hours warning"><br>Teacher dashboard with a makeup proposal and a missed-hours warning</td>
<td width="50%" valign="top"><img src="screenshots/teacher-timetable.png" alt="Personal weekly timetable across sections"><br>Personal weekly timetable across sections</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/teacher-availability.png" alt="Availability: slots the teacher cannot teach"><br>Availability: slots the teacher cannot teach</td>
<td width="50%" valign="top"><img src="screenshots/teacher-leave.png" alt="Leave request form and history"><br>Leave request form and history</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/teacher-makeup.png" alt="Makeup classes: accept or decline a proposal"><br>Makeup classes: accept or decline a proposal</td>
<td width="50%" valign="top"><img src="screenshots/teacher-mobile.png" alt="Teacher dashboard on a phone"><br>Teacher dashboard on a phone</td>
</tr>
</table>
