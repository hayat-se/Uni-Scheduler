"""HTTP API of the timetable generator.

GET  /health    -> {"status": "ok"}; the app pings it first to wake the service up
POST /generate  -> a timetable for one section (see models.GenerateRequest)

The service keeps no data and has no database access: the app sends what is
needed and saves the result itself, through Supabase, after checking it.
ALLOWED_ORIGINS (comma-separated, or *) lists the sites that may call it;
ALLOWED_ORIGIN_REGEX can allow preview deployments as well.
"""
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .ga import InfeasibleError, generate
from .models import GenerateRequest, GenerateResponse

VERSION = '1.0.0'

app = FastAPI(title='UniScheduler timetable generator', version=VERSION)

origins = [o.strip() for o in os.getenv(
    'ALLOWED_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',') if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=os.getenv('ALLOWED_ORIGIN_REGEX') or None,
    allow_methods=['GET', 'POST', 'OPTIONS'],
    allow_headers=['Content-Type'],
    max_age=3600,
)


@app.get('/')
@app.get('/health')
def health():
    return {'status': 'ok', 'service': 'uni-scheduler-ga', 'version': VERSION}


# A plain function: FastAPI runs it in a worker thread, so one long run does not
# block health checks.
@app.post('/generate', response_model=GenerateResponse)
def generate_timetable(request: GenerateRequest):
    try:
        return generate(request)
    except InfeasibleError as exc:
        return JSONResponse(status_code=422, content={'detail': str(exc)})
