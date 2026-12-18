# UniScheduler timetable generator

A small FastAPI service that builds a clash-free weekly timetable for one section with a genetic algorithm. The Coordinator's **Auto-generate** button calls it. The web app checks every result again before saving it, and the database checks it once more.

## API

| Method | Path | |
|---|---|---|
| `GET` | `/health` | `{"status": "ok"}`; also used to wake the service |
| `POST` | `/generate` | builds a timetable (see `app/models.py`) |

`POST /generate` takes the section's course assignments, the rooms, the classes other sections already have (`busy`), the teachers' unavailable periods and options (`seed`, `time_limit` up to 60 s). It answers with:

- `status`: `ok`, or `conflicts` when some hard rule could not be met
- `slots`: the classes, `{course_assignment_id, day, start_slot, end_slot, room_id, slot_type}`
- `hard_violations`, `soft_penalty`, `problems`, `warnings`, `stats`

An impossible request (no lab room, a room too small for a group, a teacher with no free period, more than 43 periods) gets `422` with a `detail` message.

## Rules

Hard rules, never broken in an `ok` result:

- Monday–Friday, periods S1–S9; nothing in the Friday Jumma break (S5–S6)
- A lab is one 3-period session in a lab room; 1 and 2 credit-hour theory is one session; 3 credit hours is a 2-period and a 1-period session on different days
- No clash for the students (classes of two different groups of a section may run together), the teacher or the room, including other sections' classes
- Rooms big enough for a group

Soft preferences, kept as far as possible: the teachers' unavailable periods, no Friday afternoons or last periods, few gaps, no very long days, spread over the week, one home room per section.

## Run locally

```bash
cd ga-service
python -m venv .venv
.venv/Scripts/activate          # Windows; on macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Then set `VITE_GA_API_URL=http://localhost:8000` in the web app's `.env`.

| Variable | Default | |
|---|---|---|
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | sites that may call the service, comma-separated, or `*` |
| `ALLOWED_ORIGIN_REGEX` | none | extra allowed sites as a regular expression (e.g. preview deployments) |

## Tests

```bash
pytest -q
```

`tests/conftest.py` has an independent rule checker; the tests run it on every generated timetable.

## Deploy

`render.yaml` at the repository root deploys this folder to Render. See `docs/DEPLOYMENT.md`.
