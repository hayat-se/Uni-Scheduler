# UniScheduler: Project Report

**University timetable management system**

| | |
|---|---|
| **Pilot client** | Bahria University, Department of Software Engineering |
| **Version** | V1 (in development) |
| **Report date** | 13 December 2026 |
| **Current stage** | Phases 1–2 complete, Phase 3 (timetable core) mostly complete |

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

---

## 1. Executive Summary

UniScheduler is a web application that replaces manual, spreadsheet-based university timetabling. A department's Coordinator builds the weekly timetable for each student section on an interactive grid. Each time a class is placed, the system checks the university's scheduling rules and catches clashes: the same teacher, room or section booked twice at the same time. Once the timetable is clean, the Coordinator publishes it, and the teachers and Head of Department are notified in the app.

The system has four separate portals (Admin, Head of Department, Coordinator, Teacher). Accounts go through a chain of approvals, and access is enforced in the database itself through PostgreSQL Row-Level Security, not only in the user interface.

**Where it stands today:**

- **Working:** authentication and the approval chain; the Admin and HOD portals; the Coordinator's master data (semesters, sections, courses, rooms, teachers); the full manual timetable editor with rule validation, conflict highlighting, a conflict heatmap, a teacher-availability warning, an audit trail, publish/unpublish and in-app notifications; the Teacher portal (dashboard, personal timetable, weekly availability); PDF export of timetables.
- **Partial:** the HOD's review of timetable changes. The screen exists, but every change is currently auto-approved, so nothing ever reaches the review queue.
- **Not started:** automatic timetable generation (Genetic Algorithm), leave and makeup classes, email notifications, automated tests and deployment.

The codebase is about 8,400 lines of React across 23 pages, backed by a 20-table Supabase schema and roughly 1,000 lines of SQL migrations.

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
7. *(Planned)* Generate a complete, clash-free timetable automatically in under 30 seconds.
8. *(Planned)* Handle teacher leave, makeup classes and missed-hours monitoring.
9. *(Planned)* Export timetables to PDF in the university's format.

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
- **Coordinator**: approves Teachers, manages semesters, sections, courses and rooms, and builds, validates and publishes timetables.
- **Teacher**: views their own timetable and sets weekly availability; *(planned)* requests leave and responds to makeup classes.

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
        DB[("PostgreSQL<br/>20 tables")]
        RLS["Row-Level Security<br/>policies"]
        TRG["Triggers & functions<br/>handle_new_user · guard_user_update<br/>sync_department_heads · reject_user"]
        RT["Realtime<br/>(notifications)"]
    end

    GA["Planned: Python FastAPI<br/>Genetic Algorithm"]

    UI --> AUTH --> SA
    UI --> VAL --> DB
    UI -->|queries| RLS --> DB
    DB --- TRG
    DB --> RT -->|live bell updates| UI
    UI -.-> GA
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
| *Planned* | Python FastAPI, Genetic Algorithm on Render.com | Automatic timetable generation |
| *Planned* | Resend.com | Email notifications |
| *Planned* | jsPDF | PDF export |
| *Planned* | Vercel | Frontend hosting |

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

The database has **20 tables**, defined in [`supabase/migrations/20261007000001_schema.sql`](supabase/migrations/20261007000001_schema.sql).

### 8.1 Tables by area

| Area | Tables | Used by the app today? |
|---|---|---|
| **Organisation** | `departments`, `users`, `department_settings` | Yes |
| **Academic data** | `semesters`, `sections`, `courses`, `rooms`, `special_groups` | Yes (except `special_groups`) |
| **Teaching** | `course_assignments`, `teacher_availability` | Yes |
| **Timetable** | `timetable_slots`, `timetable_changes` | Yes |
| **Notifications** | `notifications` | Yes |
| **Attendance** | `class_attendance`, `missed_hours_config` | Read only (HOD teacher profiles) |
| **Leave and makeup** | `leave_requests`, `makeup_classes`, `makeup_requests` | No (planned) |
| **System** | `audit_log`, `availability_refresh_requests` | No (planned) |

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

All 20 tables have RLS enabled ([`20261007000003_rls.sql`](supabase/migrations/20261007000003_rls.sql)). Two helper functions, `get_user_role()` and `get_user_department()`, return nothing for an account that is not yet active, so a pending account matches no policy.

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
- **Course assignment:** assign a teacher to a course for a section and semester
- **Teacher profiles:** assigned courses, availability grid, attendance and scheduled slots
- **Timetable (read-only):** published timetables by semester and section; opens directly from a notification link (`?section=<id>`)
- **Change review:** approve or reject pending timetable changes, with a note
- **Settings:** turn Coordinator autonomy on or off

### 10.4 Coordinator portal
- **Dashboard:** department overview
- **Approvals:** approve, reject or deactivate Teachers
- **Master data:** semesters, sections, courses, rooms and the teacher list
- **Timetable editor:** see [Section 11](#11-the-timetable-engine)

### 10.5 Teacher portal
- **Dashboard:** courses, classes and teaching hours per week, today's (or the next) classes, and a reminder if availability has not been set for the semester
- **My Timetable:** published classes across all sections for a chosen semester, a course list with scheduled hours, and PDF export
- **Availability:** a weekly grid per semester to mark unavailable slots (a whole day can be switched at once); the Coordinator is warned when scheduling a class in one of them

### 10.6 Notifications
- A bell in each portal with an unread count, updated live through Supabase Realtime
- Clicking a notification opens the related page
- Currently sent for one event: **timetable published** (to the section's teachers and the HOD)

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
| 2 | HOD portal | ✅ Complete, except the change-approval workflow |
| 3 | Timetable core: grid, editing, validation, heatmap, audit, publishing | 🟡 Core and availability warning complete; extras pending |
| 4 | Automatic generation (FastAPI + Genetic Algorithm) | ⬜ Not started |
| 5 | Leave, makeup classes, hours monitoring | ⬜ Not started (tables exist) |
| 6 | Teacher portal | 🟡 Dashboard, timetable and availability done; leave and makeup wait for phase 5 |
| 7 | Notifications: email and the full set of 27 events | 🟡 In-app publish notification only |
| 8 | PDF export | 🟡 Generic A4 export done; institutional template pending |
| 9 | Testing and polish | ⬜ Not started |
| 10 | Deployment (Vercel and Render) | ⬜ Not started |

### 13.2 Requirement coverage

Taken from [`REQUIREMENTS.md`](REQUIREMENTS.md) and checked against the code:

| Area | Done | Partial | Planned |
|---|---|---|---|
| Authentication | 8 | 0 | 0 |
| Admin portal | 5 | 0 | 0 |
| HOD portal | 7 | 1 | 0 |
| Coordinator master data | 7 | 0 | 0 |
| Timetable core | 15 | 2 | 5 |
| Notifications | 2 | 0 | 2 |
| Teacher portal | 2 | 0 | 3 |
| Leave and makeup | 0 | 0 | 6 |
| **Total** | **46** | **3** | **16** |

About 70% of the V1 requirements are implemented. What remains is mostly auto-generation, the HOD approval workflow, and the leave and makeup module.

### 13.3 Phase 3 items still open

- Special and prerequisite groups (parallel classes for subgroups of a section)
- Copying one section's timetable to another
- PDF export in the exact institutional template
- A statistics panel (hours, room utilisation, teacher load, unscheduled assignments)
- Undo and redo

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
| 17 Dec 2026 | Project folder cleaned; Teacher portal (dashboard, timetable, availability); semester-scoped and faster clash checks; availability warning; PDF export; notification and text fixes |

---

## 15. Code Review Findings

I read the code to confirm the status above, and found the following issues. Items marked *Fixed* were resolved on 17 Dec 2026.

### 15.1 Correctness

| # | Issue | Where | Effect |
|---|---|---|---|
| 1 | *Fixed.* **Clash checks ignored the semester.** They now look only at sections of the selected semester. The teacher and room clash queries filter only by day and time, across every section in the department. Saved slots never get a `semester_id`, so they cannot be filtered by semester either. | `coordinator/TimetablePage.jsx`: `validateTeacherConflict`, `validateRoomConflict`, slot insert | Once a second semester exists, last semester's classes will block this semester's timetable with false clashes. |
| 2 | **Clashes are only checked in the browser.** The database has no rule that prevents two overlapping slots for the same teacher or room. | `timetable_slots` table | Two Coordinators saving at the same moment, or a direct API call, can create a real clash. This weakens requirement NFR-9. |
| 3 | **The HOD review workflow is not connected.** Every change is logged as `approved`, and the Coordinator page never reads the autonomy setting. Approving or rejecting in the HOD screen only changes the record's status; it does not apply or undo the change. | `logTimetableChange` (status hard-coded); `HODSettingsPage`; `hod/TimetablePage.jsx` | The autonomy toggle has no effect, and the HOD's review queue is always empty. |
| 4 | *Fixed* (the page now exists). **Teacher notifications led nowhere.** Publish notifications link teachers to `/teacher/timetable`, which does not exist. | `sendPublishNotifications` | Teachers land on the "Coming soon" page. |
| 5 | **A 3 CH course can be left half-scheduled.** The first session of a 3 CH course is accepted on its own, and nothing checks for the second before publishing. Unscheduled course assignments are not reported either. | `validateTheory3CHRules`, publish flow | A section can be published with missing class hours. |

### 15.2 Performance

- *Fixed.* Validation now loads the semester's slots once and checks every slot in memory, so a full re-validation takes two requests instead of hundreds. Previously: **Full re-validation made many network requests.** After every load or edit, `validateAllSlots()` validates every slot one at a time, and each validation makes about 4 to 7 database requests. A 40-slot section therefore makes 200 or more sequential requests. This puts NFR-1 (load a 50-slot timetable in under 2 s) at risk. Fetching the department's slots once and checking overlaps in memory would remove almost all of these requests.

### 15.3 Maintainability

- `coordinator/TimetablePage.jsx` is 2,647 lines in one component: data loading, seven validators, four modals, publishing, notifications and the grid. Moving the validators into a `src/lib/timetableRules.js` module would make them testable and reusable by the planned auto-generator.
- *Fixed.* The grid constants (`DAYS`, `SLOTS`, the Friday rule) now live in `src/lib/timetable.js`.
- **There are no automated tests.** The scheduling rules are pure logic and would be straightforward to unit-test.

### 15.4 Documentation and housekeeping

- The outdated `Guides/` folder, the loose feature and fix notes, and the superseded SQL scripts in `supabase/history/` were removed (they remain in git history). Setup now lives in the root `README.md`.
- `supabase/create-admin.sql` has an uncommitted change (the admin email). Keep real email addresses out of commits.

### 15.5 Build and lint

- `npm run build` and `npm run lint` both pass. The build warns that the main JavaScript bundle is over 500 kB; splitting routes with `React.lazy` would fix this.

---

## 16. Recommendations and Next Steps

**Short term (fix before adding features):**

1. ~~Restrict clash checks to the selected semester.~~ Done.
2. Add database-level protection against teacher and room double-booking: an exclusion constraint, or a validation trigger.
3. ~~Load the slots once and validate in memory.~~ Done.
4. Either connect the autonomy setting (create `pending` changes when autonomy is off, and apply them on approval), or hide the toggle until that work is done.
5. ~~Fix the teacher notification link.~~ Done.

**Medium term (finish V1):**

6. ~~**Teacher portal**: personal timetable and availability editor.~~ Done.
7. **Pre-publish completeness check**: every assignment fully scheduled and every 3 CH course has both sessions.
8. **PDF export**: a generic A4 export is done; match the institutional template once a sample is available.
9. **Leave and makeup module**: the tables exist but are locked to admins; add policies and screens.

**Longer term:**

10. **Auto-generation service** (FastAPI and a Genetic Algorithm) that reuses the same rule definitions as the editor.
11. **Email notifications** through Resend, and the full set of 27 notification events.
12. **Tests**: unit tests for the rules, plus end-to-end tests for the approval chain and the publish flow.
13. **Deployment** to Vercel (frontend), with the algorithm service on Render.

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
