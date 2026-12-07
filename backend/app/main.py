from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from .config import settings
from .database import get_db
from .rate_limit import limiter
from .api import auth, goals, tasks, time_entries, llm, habits, analytics, plans, balance
import logging

logging.basicConfig(level=logging.INFO)

allowed_origins = [origin.strip() for origin in settings.CORS_ORIGINS.split(",") if origin.strip()]
app = FastAPI(
    title="Chronos API",
    version="1.0.0",
    openapi_url=None if settings.APP_ENV == "production" else "/openapi.json",
)

@app.middleware("http")
async def protect_cookie_requests(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        if request.headers.get("sec-fetch-site") == "cross-site" or (origin is not None and origin not in allowed_origins):
            return JSONResponse(
                {"detail": "Запрос с другого сайта отклонён."},
                status_code=403,
                headers={"Cache-Control": "no-store"},
            )
    response = await call_next(request)
    if not request.url.path.startswith("/static/avatars/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.include_router(auth.router)
app.include_router(goals.router)
app.include_router(tasks.router)
app.include_router(time_entries.router)
app.include_router(llm.router)
app.include_router(habits.router)
app.include_router(analytics.router)
app.include_router(plans.router)
app.include_router(balance.router)

auth.AVATARS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static/avatars", StaticFiles(directory=auth.AVATARS_DIR), name="avatars")

@app.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1 FROM tasks LIMIT 1"))
    except SQLAlchemyError:
        return JSONResponse({"status": "unavailable"}, status_code=503)
    return {"status": "healthy"}
