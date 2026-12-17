# UniScheduler

University timetable management system, piloted with the Department of Software Engineering, Bahria University Islamabad.

Coordinators build each section's weekly timetable on an interactive grid. Every class is checked against the scheduling rules as it is placed (teacher, room and section clashes, lab and credit-hour rules, the Friday Jumma break). Published timetables are locked, and the section's teachers and the HOD are notified in the app.

**Stack:** React 18 + Vite, Tailwind CSS, Supabase (PostgreSQL, Auth, Row-Level Security, Realtime).

## Portals

| Role | Can do | Approved by |
|---|---|---|
| Admin | Departments, users, HOD approvals | (created manually) |
| HOD | Coordinator approvals, course assignment, teacher profiles, published timetables, settings | Admin |
| Coordinator | Teacher approvals, semesters, sections, courses, rooms, timetable editor, publishing | HOD |
| Teacher | Own timetable, weekly availability | Coordinator |

## Setup

Requirements: Node.js 18+, npm and a Supabase project.

1. **Install:** `npm install`
2. **Environment:** create `.env` in the project root:
   ```
   VITE_SUPABASE_URL=<your-supabase-url>
   VITE_SUPABASE_ANON_KEY=<your-anon-key>
   ```
3. **Database:** run these in order in the Supabase SQL Editor (or `supabase db push` with the CLI):
   ```
   supabase/migrations/*.sql   (in file-name order)
   supabase/seed.sql           (optional sample departments, rooms and courses)
   ```
4. **Auth settings:** in Supabase → Authentication → Providers → Email, turn **Confirm email** off. Accounts are activated by the approval chain, not by email.
5. **First admin:** Supabase → Authentication → Users → Add user (auto-confirm), put that email in `supabase/create-admin.sql` and run it.
6. **Run:** `npm run dev`

**First-use order:** Admin creates departments → HOD registers, Admin approves → Coordinator registers, HOD approves → Teachers register, Coordinator approves → Coordinator adds semesters, sections, courses and rooms → HOD assigns courses → Coordinator builds and publishes the timetable.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build into `dist/` |
| `npm run lint` | ESLint (no warnings allowed) |
| `npm run preview` | Serve the production build |

## Project layout

```
src/
  App.jsx                 Routes for the four portals
  lib/                    Supabase client, timetable helpers, PDF export
  contexts/AuthContext    Session, profile and role helpers
  components/             Route guards, notification bell, spinner
  layouts/                Sidebar shell for each portal
  pages/{auth,admin,hod,coordinator,teacher}/
supabase/
  migrations/             Schema, functions and RLS: the source of truth
  seed.sql, create-admin.sql
docs/
  REQUIREMENTS.md         Requirements with implementation status
  PROJECT_REPORT.md       Architecture, database, workflows, known issues
  BPM-CEP-Report/         BPM course report (Word, PDF, BPMN diagrams, screenshots)
.kiro/specs/              Phase 3 spec and task list
```
