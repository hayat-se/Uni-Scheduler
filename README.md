# UniScheduler

University timetable management system, piloted with the Department of Software Engineering, Bahria University Islamabad.

Coordinators build each section's weekly timetable on an interactive grid, or let the **Auto-generate** service (a genetic algorithm) draft a clash-free one. Every class is checked against the scheduling rules as it is placed: teacher, room and section clashes, lab and credit-hour rules, and the Friday Jumma break. Groups of a section (prerequisite or special courses) can have classes at the same time. Unless the HOD gives the Coordinator autonomy, timetable changes wait for HOD approval. Published timetables are locked.

After publishing, the app runs the semester: teachers ask for leave, the Coordinator records attendance and arranges makeup classes with suggested free times, and missed hours are tracked against warning, alert and critical levels. Every event raises an in-app notification, with an optional email copy.

**Stack:** React 18 + Vite, Tailwind CSS, Supabase (PostgreSQL, Auth, Row-Level Security, Realtime, Edge Functions), a FastAPI timetable generator (`ga-service/`), Resend for email. Hosting: Vercel (web app and generator).

**Live app:** https://uni-scheduler-gray.vercel.app · **Project report:** [docs/UniScheduler-Project-Report.pdf](docs/UniScheduler-Project-Report.pdf)

## Screenshots

| | |
|---|---|
| ![Coordinator timetable builder](docs/screenshots/coordinator-timetable-builder.png) | ![Auto-generate](docs/screenshots/coordinator-auto-generate.png) |
| Coordinator timetable builder: clash badges, statistics and a change waiting for HOD approval | Auto-generate: a clash-free draft from the genetic algorithm |
| ![HOD reviewing change requests](docs/screenshots/hod-pending-changes.png) | ![Teacher timetable](docs/screenshots/teacher-timetable.png) |
| HOD reviewing timetable change requests | A teacher's weekly timetable across sections |

All 34 screens are in [docs/screenshots/](docs/screenshots/) and in the [project report](docs/UniScheduler-Project-Report.pdf), which also has the UML class diagrams ([docs/diagrams/](docs/diagrams/)).

**Demo videos:** [Teacher portal](docs/videos/demo-1-teacher-portal.mp4) · [Auto-generate and HOD approval](docs/videos/demo-2-generate-and-approve.mp4)

## Portals

| Role | Can do | Approved by |
|---|---|---|
| Admin | Departments, users, HOD approvals, activity log | (created manually) |
| HOD | Coordinator approvals, course assignment (whole section or a group), timetable change approvals, teacher profiles with missed hours, Coordinator autonomy setting | Admin |
| Coordinator | Teacher approvals, semesters, sections, groups, courses, rooms, timetable editor and Auto-generate, publishing, leave requests, attendance, makeup classes, missed-hours levels, availability requests | HOD |
| Teacher | Own timetable, availability, leave requests, makeup classes (request, accept or decline) | Coordinator |

## Setup

Requirements: Node.js 18+, npm and a Supabase project. Python 3.12 for the generator.

1. **Install:** `npm install`
2. **Environment:** copy `.env.example` to `.env` and fill in the Supabase URL and anon key. `VITE_GA_API_URL` points to the generator.
3. **Database:** run every file in `supabase/migrations/` in the Supabase SQL Editor, in file-name order (or `supabase db push`).
4. **Auth settings:** in Supabase → Authentication → Providers → Email, turn **Confirm email** off. Accounts are activated by the approval chain, not by email.
5. **Accounts:**
   - Quick test: run `supabase/test-accounts.sql`. It creates one approved account per role, a test department and sample data. The accounts and password are listed at the top of that file, which stays out of git.
   - Real use: Supabase → Authentication → Users → Add user (auto-confirm), put that email in `supabase/create-admin.sql` and run it. Then follow the first-use order below.
6. **Generator (for Auto-generate):** see [ga-service/README.md](ga-service/README.md). Locally: `uvicorn app.main:app --port 8000` in `ga-service/`, with `VITE_GA_API_URL=http://localhost:8000`.
7. **Run:** `npm run dev`

**First-use order:** Admin creates departments → HOD registers, Admin approves → Coordinator registers, HOD approves → Teachers register, Coordinator approves → Coordinator adds semesters, sections, groups, courses and rooms → HOD assigns courses → Coordinator builds or generates the timetable and publishes it.

## Deploy

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers Supabase, email notifications, the generator on Vercel (`ga-service/vercel.json`) or Render (`render.yaml`) and the web app on Vercel (`vercel.json`), with the environment variables for each.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build into `dist/` |
| `npm run lint` | ESLint (no warnings allowed) |
| `npm test` | Vitest unit tests (`src/lib/__tests__/`) |
| `npm run preview` | Serve the production build |
| `pytest -q` (in `ga-service/`) | Generator tests |

GitHub Actions runs lint, the unit tests, the build and the generator tests on every push to `main` and on pull requests.

## Project layout

```
src/
  App.jsx                 Routes for the four portals (pages load on demand)
  lib/                    Supabase client, timetable, generator, makeup, hours and date helpers, PDF export
  lib/__tests__/          Vitest unit tests
  contexts/AuthContext    Session, profile and role helpers
  components/             Timetable grid, Auto-generate dialog, notification bell, route guards
  layouts/                Sidebar shell for each portal
  pages/{auth,admin,hod,coordinator,teacher}/
ga-service/               FastAPI genetic-algorithm timetable generator, with pytest tests
supabase/
  migrations/             Schema, functions, triggers and RLS: the source of truth
  functions/              Edge Function send-notification-email
  seed.sql, create-admin.sql
docs/
  UniScheduler-Project-Report.pdf  Project report: design, class diagrams, screenshots, testing
  PROJECT_REPORT.md       Architecture, database, workflows, status
  DEPLOYMENT.md           Deploying to Supabase and Vercel (or Render for the generator)
  REQUIREMENTS.md         Requirements with implementation status
  diagrams/               Architecture and UML class diagrams (Graphviz .dot and .svg)
  screenshots/            Screens of every portal
  videos/                 Demo recordings
  BPM-CEP-Report/         BPM course report (Word, PDF, BPMN diagrams, screenshots)
.github/workflows/ci.yml  Continuous integration
.kiro/specs/              Phase 3 spec and task list
```
