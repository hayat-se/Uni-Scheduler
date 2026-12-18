# UniScheduler — Project Requirements

**Project:** UniScheduler: university timetable management system
**Pilot client:** Bahria University, Department of Software Engineering
**Version:** V1
**Last updated:** 2026-12-18

---

## 1. Purpose and Scope

UniScheduler replaces manual timetable scheduling with a web system. It lets departments:

- Build weekly timetables by hand or generate them automatically
- Catch teacher, room and section clashes, and scheduling-rule violations, in real time
- Give each role its own portal (Admin, HOD, Coordinator, Teacher)
- Send notifications when a timetable is published or changed
- Handle teacher leave, makeup classes and missed-hours monitoring (planned)
- Export timetables to PDF

### Status legend

The tables below mark each requirement with its current state in the codebase:

| Mark | Meaning |
|---|---|
| ✅ | Implemented |
| 🟡 | Partially implemented |
| ⬜ | Planned, not yet implemented |

---

## 2. User Roles and Access

There are four roles, and accounts are approved in a chain: each role is activated by the role above it.

| Role | Scope | Registers via | Approved by |
|---|---|---|---|
| **Admin** | System-wide | Created manually in the database | n/a |
| **HOD** (Head of Department) | Own department | Self-registration | Admin |
| **Coordinator** | Own department | Self-registration | HOD of the department |
| **Teacher** | Personal | Self-registration | Coordinator of the department |

### 2.1 Role capabilities

**Admin**
- Create, edit and deactivate departments
- Activate, deactivate and edit user accounts
- Approve or reject HOD registrations
- View system-wide statistics

**HOD**
- Approve or reject Coordinator registrations for the department
- Assign courses to teachers per section and semester
- View teacher profiles: assignments, availability, attendance and missed hours
- View published department timetables (read-only)
- Review and approve or reject pending timetable changes
- Turn Coordinator autonomy on or off (department setting)

**Coordinator**
- Approve or reject Teacher registrations for the department
- Manage semesters, sections, courses, rooms and teachers
- Create, edit and delete timetable slots
- Auto-generate timetables (planned)
- Publish and unpublish timetables
- Process leave requests and arrange makeup classes (planned)
- Monitor teacher hours against configurable thresholds (planned)

**Teacher** (portal planned)
- View their own timetable
- Set their weekly availability
- Submit leave requests (Planned or Emergency)
- Accept or decline makeup class recommendations, or request makeup slots
- View missed-hours warnings

---

## 3. Functional Requirements

### 3.1 Authentication and Onboarding

| ID | Requirement | Status |
|---|---|---|
| AUTH-1 | A landing page where the user picks their role before logging in or registering | ✅ |
| AUTH-2 | Log in with email and password (Supabase Auth) | ✅ |
| AUTH-3 | Self-registration for HOD, Coordinator and Teacher, with full name, title prefix (Mr., Ms., Mrs., Dr., Prof., Engr.), email, password and department | ✅ |
| AUTH-4 | New accounts start inactive and see a "Pending Approval" page naming who will approve them | ✅ |
| AUTH-5 | Accounts are approved in the chain Admin → HOD → Coordinator → Teacher | ✅ |
| AUTH-6 | Role-protected routes, with an automatic redirect to the user's own portal | ✅ |
| AUTH-7 | Sessions persist across browser reloads | ✅ |
| AUTH-8 | Admin registration is blocked in the UI | ✅ |

### 3.2 Admin Portal

| ID | Requirement | Status |
|---|---|---|
| ADM-1 | Dashboard with counts of departments, users, active users and pending users | ✅ |
| ADM-2 | Department CRUD (name, short code), with search, showing the assigned HOD and Coordinator | ✅ |
| ADM-3 | User list with search and filters by role and status; activate, deactivate and edit users | ✅ |
| ADM-4 | Approve, reject or deactivate HODs | ✅ |
| ADM-5 | Approving a HOD or Coordinator also sets `departments.hod_id` / `coordinator_id`, and deactivating one clears it | ✅ |

### 3.3 HOD Portal

| ID | Requirement | Status |
|---|---|---|
| HOD-1 | Dashboard with department overview | ✅ |
| HOD-2 | Approve, reject or deactivate Coordinators in the department | ✅ |
| HOD-3 | Course assignment: map a teacher to a course for a section in a semester; list and delete assignments | ✅ |
| HOD-4 | Teacher profiles: assigned courses, availability grid, attendance and scheduled slots | ✅ |
| HOD-5 | Settings: turn Coordinator autonomy on or off and view the assigned Coordinator | ✅ |
| HOD-6 | Read-only view of published timetables by semester and section | ✅ |
| HOD-7 | Open a timetable from a notification link (`?section=<id>`), with the semester and section selected automatically | ✅ |
| HOD-8 | Review pending timetable changes (approve or reject, with notes) | ✅ Approving applies the change after a fresh clash check |

### 3.4 Coordinator Portal: Master Data

| ID | Requirement | Status |
|---|---|---|
| CRD-1 | Dashboard with department overview | ✅ |
| CRD-2 | Approve, reject or deactivate Teachers in the department | ✅ |
| CRD-3 | Semester CRUD | ✅ |
| CRD-4 | Section CRUD per semester (for example BSE 4A, BSE 4B) | ✅ |
| CRD-5 | Course CRUD (code, short code, credit hours, type theory/lab) | ✅ |
| CRD-6 | Room CRUD (room number, type classroom/lab, capacity) | ✅ |
| CRD-7 | Teacher list with availability and course assignments | ✅ |

### 3.5 Timetable Core (Coordinator)

#### 3.5.1 Time-slot structure

- **Monday to Thursday:** 9 slots, 8:30 AM to 5:25 PM
- **Friday:** slots 1–4 in the morning, slots 5–6 blocked for Jumma break (12:30–2:30 PM), then afternoon slots
- **Slot length:** 55 minutes, followed by a 5-minute transition

| Slot | Time |
|---|---|
| S1 | 8:30–9:25 |
| S2 | 9:30–10:25 |
| S3 | 10:30–11:25 |
| S4 | 11:30–12:25 |
| S5 | 12:30–1:25 (Jumma on Friday) |
| S6 | 1:30–2:25 (Jumma on Friday) |
| S7 | 2:30–3:25 |
| S8 | 3:30–4:25 |
| S9 | 4:30–5:25 |

#### 3.5.2 Scheduling rules (hard constraints)

| Rule | Constraint |
|---|---|
| **Lab (1 CH)** | Exactly 3 consecutive slots on one day, in a room of type `lab` |
| **Theory 2 CH** | Exactly 2 consecutive slots on one day |
| **Theory 3 CH** | Split across two different days: one 1-slot session and one 2-slot session |
| **Jumma break** | No class may overlap Friday slots 5–6 |
| **Teacher conflict** | A teacher cannot be in two places at once, checked across all sections in the department |
| **Room conflict** | A room cannot be double-booked, checked across all sections in the department |
| **Section conflict** | A section cannot have two overlapping classes |

**Soft constraints:**
- Warn when a slot falls in a teacher's unavailable time; the Coordinator can still proceed
- The auto-generator should avoid Friday afternoon slots where it can

#### 3.5.3 Timetable features

| ID | Requirement | Status |
|---|---|---|
| TT-1 | Semester and section dropdowns, defaulting to the most recent semester, with empty states | ✅ |
| TT-2 | Weekly grid (days × slots) with the Jumma cell merged, multi-slot classes merged into one cell, and a consistent colour per course | ✅ |
| TT-3 | Each cell shows the course short code, the teacher's name with title prefix, and the room | ✅ |
| TT-4 | Click an empty cell to create a slot: pick the course assignment and room; duration is pre-filled from credit hours | ✅ |
| TT-5 | Click an occupied cell to edit the slot (course, room, day, start and end) or delete it with confirmation | ✅ |
| TT-6 | Every slot is validated against all hard constraints (§3.5.2) before it is saved; if validation fails, the save is blocked and the reasons are shown | ✅ |
| TT-7 | Real-time conflict highlighting: red border, a badge with the conflict count, and a tooltip with details | ✅ |
| TT-8 | Conflict heatmap toggle: green for 0, yellow for 1–2 and red for 3+ conflicts per cell | ✅ |
| TT-9 | Audit trail: every create, update and delete is logged to `timetable_changes` with old and new values, user and timestamp | ✅ |
| TT-10 | Change-history modal showing the last 50 changes for the section | ✅ |
| TT-11 | Publish timetable: warns if conflicts exist, sets `is_published = true` on all slots, and logs the event | ✅ |
| TT-12 | Publishing notifies the assigned teachers and the HOD in the app | ✅ |
| TT-13 | Unpublish timetable, logged to the audit trail | ✅ |
| TT-14 | "Clear All": delete every slot in a section after confirmation, logged as `bulk_delete` | ✅ |
| TT-15 | HOD approval workflow: when autonomy is off, changes become `pending` until the HOD reviews them | ✅ Enforced in the database (migration `20261217000001_hod_approval.sql`); the Coordinator can withdraw a request, and both sides are notified |
| TT-16 | Auto-generate a timetable with a Genetic Algorithm (Python FastAPI service), finishing in under 30 seconds | ✅ `ga-service/` (FastAPI): Quick (10 s) or Thorough (30 s) run; the result is checked again in the browser and in the database before saving |
| TT-17 | Special groups and prerequisite groups: parallel slots for different subgroups of a section, shown with a group badge | ✅ Groups belong to one section; group classes of different groups may run in parallel and show the group name |
| TT-18 | Teacher availability warning while creating or editing a slot | ✅ Soft warning; the class can still be saved. The course dropdown also marks a teacher who is unavailable at the chosen time |
| TT-19 | Copy a section's timetable to another section, validating it and leaving it unpublished | ✅ "Copy to…": the target section's own teachers take the classes, a taken room is swapped for a free one, and a class that would break a rule is left out with the reason. With HOD approval on, the copies go to the HOD as requests |
| TT-20 | Export to PDF: A4 landscape, header with section, semester and date, in the institutional format | 🟡 Institutional layout (institution name, details, course table, signature lines, page numbers) from the Coordinator, HOD and Teacher views; the university's official template was not available to match exactly |
| TT-21 | Statistics panel: scheduled hours, conflicts, room utilisation, teacher load and unscheduled assignments | ✅ On the Coordinator timetable; room use and teacher load cover the whole semester |
| TT-22 | Undo and redo for the last 20 operations | ✅ Buttons and Ctrl+Z / Ctrl+Y, for changes saved directly; each step is re-checked and logged. Off while HOD approval is on (a request is withdrawn instead) |

### 3.6 Notifications

| ID | Requirement | Status |
|---|---|---|
| NOT-1 | Notification bell in each portal with an unread count and a dropdown list | ✅ |
| NOT-2 | Notifications carry a link that opens the related page (for example the published timetable) | ✅ |
| NOT-3 | Email notifications through Resend.com | ✅ Edge Function `send-notification-email` with Resend, called by a database webhook; each user can turn email off from the bell |
| NOT-4 | Full set of notification triggers (27 events, per the SRS) | ✅ Every event is raised by a database trigger or RPC |

### 3.7 Teacher Portal

| ID | Requirement | Status |
|---|---|---|
| TCH-1 | Personal timetable view: published classes across all sections, course list with scheduled hours, PDF export | ✅ |
| TCH-2 | Weekly availability management per semester (dashboard reminds teachers who have not set it) | ✅ |
| TCH-3 | Leave requests (Planned or Emergency) | ✅ |
| TCH-4 | Respond to makeup class recommendations and request makeup slots | ✅ |
| TCH-5 | Missed-hours warnings | ✅ Dashboard banner and Makeup page |

### 3.8 Leave, Makeup and Hours Monitoring

| ID | Requirement | Status |
|---|---|---|
| LVE-1 | Coordinator processes leave requests | ✅ |
| LVE-2 | Makeup classes in Recommended mode (the system suggests slots) or Manual mode | ✅ Recommended mode suggests free times and waits up to 48 hours for the teacher; Manual mode schedules at once |
| LVE-3 | Teams announcement generator for makeup classes | ✅ Teams text for makeup classes and cancellations |
| LVE-4 | Track conducted and missed classes (`class_attendance`) | ✅ |
| LVE-5 | Configurable missed-hours alert thresholds (`missed_hours_config`) | ✅ Per semester; warning, alert and critical levels |
| LVE-6 | Coordinator can send teachers a request to refresh their availability | ✅ With a deadline; teachers are notified and see a banner |

---

## 4. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-1 | Performance | Load and show a timetable of up to 50 slots in under 2 s |
| NFR-2 | Performance | Validate a slot in under 1 s; the grid responds to input in under 100 ms |
| NFR-3 | Performance | Heatmap updates in under 2 s; auto-generation finishes in under 30 s |
| NFR-4 | Performance | Pages load in under 3 s on standard broadband |
| NFR-5 | Scalability | Handle 50+ concurrent users, and up to 100 sections and 500 course assignments per department |
| NFR-6 | Security | Row-Level Security on every table, enforcing role-based access in the database as well as the UI |
| NFR-7 | Security | JWT sessions and bcrypt password hashing (Supabase Auth); HTTPS only |
| NFR-8 | Security | Only Coordinators can create or edit timetables; the HOD and Teachers have read-only access to published timetables |
| NFR-9 | Reliability | Data stays consistent when several Coordinators edit different sections at the same time |
| NFR-10 | Availability | 99.5% uptime, in line with the Supabase SLA |
| NFR-11 | Usability | Visible feedback (toasts, loading states, empty states) within 200 ms of any action |
| NFR-12 | Usability | Responsive layout: the grid scrolls horizontally below 768 px, and modals go full-screen on mobile |
| NFR-13 | Accessibility | Keyboard navigation for timetable operations |
| NFR-14 | Maintainability | Follow the existing React component patterns and Tailwind styling conventions |
| NFR-15 | Auditability | Every timetable change can be traced to a user and a timestamp |

---

## 5. Data Requirements

Supabase PostgreSQL with 20 tables, all protected by Row-Level Security:

| Table | Purpose |
|---|---|
| `departments` | Departments, with `hod_id` and `coordinator_id` links |
| `users` | Profile for every user (role, department, title prefix, `is_active`) |
| `rooms` | Classrooms and labs |
| `courses` | Courses (credit hours, type) |
| `semesters` | Academic semesters |
| `sections` | Student sections per semester |
| `special_groups` | Special and prerequisite subgroups |
| `teacher_availability` | Teacher availability grid (day × slot) |
| `course_assignments` | Teacher ↔ course ↔ section mapping |
| `timetable_slots` | Scheduled classes (day, start/end slot, room, assignment, `is_published`) |
| `timetable_changes` | Audit trail and approval queue (`change_type`, `old_values`, `new_values`, `status`) |
| `class_attendance` | Classes conducted and missed |
| `missed_hours_config` | Missed-hours thresholds |
| `leave_requests` | Teacher leave requests |
| `makeup_classes` | Scheduled makeup classes |
| `makeup_requests` | Makeup slot requests from teachers |
| `department_settings` | Per-department settings, including Coordinator autonomy |
| `notifications` | In-app notifications |
| `audit_log` | System-wide audit log |
| `availability_refresh_requests` | Tracking of availability refresh requests |

**Data invariants:**
- `1 ≤ start_slot ≤ end_slot ≤ 9`
- `day` is one of monday to friday
- Within a section, either all slots are published or none are

---

## 6. Technical Requirements

### 6.1 Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 5, React Router 6 |
| Styling | Tailwind CSS 3, Lucide React icons |
| UI feedback | react-hot-toast |
| Dates | date-fns |
| Backend / DB | Supabase (PostgreSQL, Auth, RLS, Realtime, Edge Functions) |
| Algorithm engine (planned) | Python FastAPI with a Genetic Algorithm, hosted on Render.com |
| Email (planned) | Resend.com |
| PDF (planned) | jsPDF |
| Hosting (planned) | Vercel (frontend), Render.com (algorithm API) |

### 6.2 Development environment

- Node.js v18 or later, and npm
- A Supabase project with the schema, RLS policies and seed data applied (see the setup section of `README.md`)
- A `.env` file containing:
  ```
  VITE_SUPABASE_URL=<your-supabase-url>
  VITE_SUPABASE_ANON_KEY=<your-anon-key>
  ```
- Scripts: `npm run dev`, `npm run build`, `npm run lint`, `npm run preview`

### 6.3 Browser support

Current versions of Chrome, Edge, Firefox and Safari, on desktop, tablet and mobile.

---

## 7. Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation: database, RLS, auth, Admin portal | ✅ Complete |
| 2 | HOD portal | ✅ Complete |
| 3 | Timetable core: grid, manual editing, validation, heatmap, audit, publishing | ✅ Complete, including groups and the Auto-generate hook |
| 4 | Algorithm engine (FastAPI and Genetic Algorithm) | ✅ Complete (`ga-service/`) |
| 5 | Coordinator extras: leave, makeup, hours monitoring | ✅ Complete |
| 6 | Teacher portal | ✅ Complete |
| 7 | Notifications: email and the full set of triggers | ✅ Complete (email needs the webhook set up, see DEPLOYMENT.md) |
| 8 | PDF export | 🟡 Institutional layout done; the official template was not available |
| 9 | Testing and polish | ✅ Vitest unit tests, generator tests, database test scripts, CI, touch-size controls, pages loaded on demand |
| 10 | Deployment (Vercel and Render) | 🟡 Ready: `vercel.json`, `render.yaml`, `docs/DEPLOYMENT.md` |

---

## 8. References

- `.kiro/specs/phase-3-timetable-core/requirements.md`: detailed Phase 3 acceptance criteria
- `.kiro/specs/phase-3-timetable-core/design.md`, `tasks.md`: Phase 3 design and task list
- `README.md`: project overview, setup and layout
- `docs/PROJECT_REPORT.md`: detailed project report (architecture, database, workflows, known issues)
- `UniScheduler-SRS-v1-0.docx`: the full Software Requirements Specification (not in this repository)
