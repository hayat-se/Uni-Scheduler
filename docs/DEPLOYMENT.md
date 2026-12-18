# Deploying UniScheduler

UniScheduler has three parts:

| Part | Where | What it is |
|---|---|---|
| Web app | Vercel | React + Vite single-page app (`src/`) |
| Database, auth, email function | Supabase | Postgres with RLS, RPCs and triggers (`supabase/migrations/`), Edge Function `send-notification-email` |
| Timetable generator | Vercel (or Render) | FastAPI genetic-algorithm service (`ga-service/`) |

Do the steps in this order.

## 1. Supabase database

Run the migrations in the SQL editor (or with `supabase db push`), **in this order**:

1. `20261007000001_schema.sql`
2. `20261007000002_functions.sql`
3. `20261007000003_rls.sql`
4. `20261217000001_hod_approval.sql`
5. `20261218000001_groups_generation_integrity.sql`
6. `20261218000002_leave_makeup_attendance.sql`
7. `20261218000003_notifications_email.sql`

Each later migration can be re-run safely. `supabase/seed.sql` adds sample data for a test project only.

**Accounts.** To try the app quickly, run `supabase/test-accounts.sql`: it creates an approved Admin, HOD, Coordinator and four Teachers in a test department with sample data (the sign-in emails and the password are at the top of the file, which stays out of git). For real use, create the first admin: Authentication → Users → Add user (auto-confirm), put that email in `supabase/create-admin.sql` and run it. Do not commit your edited copy.

**Auth settings** (Dashboard → Authentication → URL Configuration): set **Site URL** to the Vercel address and add it to **Redirect URLs**.

## 2. Email notifications (optional)

Every notification is created in the database. A Database Webhook sends each new one to the Edge Function, which emails a copy through [Resend](https://resend.com). Users can turn the emails off from the notification bell.

1. Create a Resend account and an API key. Verify your sending domain. Until you do, Resend sends only to your own address from `onboarding@resend.dev`.
2. Deploy the function and set its secrets (Supabase CLI, logged in and linked to the project):

   ```bash
   supabase functions deploy send-notification-email --no-verify-jwt
   supabase secrets set RESEND_API_KEY=re_xxx \
     EMAIL_FROM="UniScheduler <noreply@your-domain>" \
     APP_URL=https://your-app.vercel.app \
     WEBHOOK_SECRET=<a long random string>
   ```

   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to the function by Supabase.
3. Dashboard → Database → Webhooks → **Create a new hook**:
   - Table `public.notifications`, event **Insert**
   - Type **HTTP Request**, method `POST`, URL `https://<project-ref>.supabase.co/functions/v1/send-notification-email`
   - HTTP header `x-webhook-secret: <the same WEBHOOK_SECRET>`

The function emails each notification once (it records `notifications.emailed_at`). It skips users who turned email off and inactive accounts.

## 3. Timetable generator (Vercel or Render)

**On Vercel (what the live app uses):** the generator is its own Vercel project, deployed from the `ga-service/` folder (`index.py` and `vercel.json` there make it a Vercel Python function):

```bash
cd ga-service
vercel link --project uni-scheduler-ga
vercel env add ALLOWED_ORIGINS production   # e.g. https://your-app.vercel.app,http://localhost:5173
vercel deploy --prod
```

Then set `VITE_GA_API_URL` in the web app's project to the generator's address and redeploy the web app. Deploy the web app from a folder without `render.yaml`: the Vercel CLI reads that file and tries to deploy the generator in the web app's place.

**On Render:**

1. Render → **New → Blueprint** → choose this repository. Render reads `render.yaml` and creates the `uni-scheduler-ga` web service from `ga-service/`.
2. Set the `ALLOWED_ORIGINS` environment variable to the web app's address, for example `https://your-app.vercel.app`. Separate several addresses with commas. To allow Vercel preview deployments as well, set `ALLOWED_ORIGIN_REGEX`, for example `https://your-app-.*\.vercel\.app`.
3. Check `https://<service>.onrender.com/health` returns `{"status":"ok"}`.

The free plan puts the service to sleep after about 15 idle minutes. The app wakes it before generating; the first run after a sleep can take up to a minute.

## 4. Web app (Vercel)

1. Vercel → **Add New → Project** → import this repository. `vercel.json` sets the Vite build and sends every route to `index.html`.
2. Add the environment variables. The quickest way: open `.env.vercel` (made from your local `.env`, not in git), copy all of it, and paste it into the **Key** field under Settings → Environment Variables; Vercel fills in every variable. Otherwise add them one by one from `.env.example`:

   | Variable | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
   | `VITE_SUPABASE_ANON_KEY` | the project's anon (public) key |
   | `VITE_GA_API_URL` | the generator's URL, e.g. `https://uni-scheduler-ga.vercel.app` (or `https://uni-scheduler-ga.onrender.com` on Render) |
   | `VITE_INSTITUTION_NAME` | name printed on timetable PDFs |
   | `VITE_INSTITUTION_TAGLINE` | optional second line on PDFs |

3. Deploy. Then put the Vercel address into Supabase Auth (step 1), the generator's `ALLOWED_ORIGINS` (step 3) and the function's `APP_URL` (step 2).

## Checks before a release

```bash
npm run lint
npm test            # Vitest unit tests (src/lib/__tests__)
npm run build
cd ga-service && pytest -q
```

GitHub Actions runs the same checks on every push to `main` and on pull requests (`.github/workflows/ci.yml`).
