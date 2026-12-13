"""ADHD Focus Coach FastAPI application."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from app.api.auth_routes import router as auth_router
from app.api.child_routes import router as child_router
from app.api.task_routes import router as task_router
from app.api.feedback_routes import router as feedback_router
from app.api.market_routes import router as market_router
from app.api.buddy_routes import router as buddy_router
from app.api.alert_routes import router as alert_router
from app.api.memory_routes import router as memory_router
from app.api.insight_routes import router as insight_router
from app.api.notification_routes import router as notification_router
from app.api.push_routes import router as push_router
from app.api.progress_routes import router as progress_router
from app.api.device_routes import router as device_router
from app.api.telemetry_routes import router as telemetry_router
from app.core.config import Settings, settings
from app.services.safety_recheck import background_recheck


log = logging.getLogger("app")


@asynccontextmanager
async def lifespan(_: FastAPI):
    for problem in settings.production_warnings():
        log.warning("Production setting: %s", problem)
    with background_recheck():
        yield


def create_app(s: Settings = settings) -> FastAPI:
    """
    The API. In production (APP_ENV other than development) there are no /docs, /redoc or
    /openapi.json, error details stay generic (app/core/errors.py), and ALLOWED_HOSTS, when
    set, refuses other Host headers. CORS allows only FRONTEND_URL's origins.
    """
    docs = s.is_dev
    app = FastAPI(
        lifespan=lifespan,
        title="ADHD Focus Coach API",
        version="1.1",
        description="Authoritative API route layer for ADHD Focus Coach modular monolith.",
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )
    if s.allowed_hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=s.allowed_hosts)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router)
    app.include_router(child_router)
    app.include_router(task_router)
    app.include_router(feedback_router)  # Enabled: post-task feedback endpoints
    app.include_router(market_router)
    app.include_router(buddy_router)
    app.include_router(alert_router)
    app.include_router(memory_router)
    app.include_router(insight_router)
    app.include_router(notification_router)
    app.include_router(push_router)
    app.include_router(progress_router)  # Enabled: progress summaries and streaks
    # Keep this disabled until the device module is ready for integration.
    # app.include_router(device_router)
    app.include_router(telemetry_router)

    @app.get("/")
    def root():
        return {"message": "ADHD Focus Coach API is running"}

    return app


app = create_app()
