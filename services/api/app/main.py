import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from app import __version__
from app.core.config import get_settings
from app.core.db import dispose_engine
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.ratelimit import RateLimitMiddleware
from app.core.redis import close_redis
from app.core.storage import ensure_bucket
from app.modules.account.router import router as account_router
from app.modules.assistant.admin import router as assistant_admin_router
from app.modules.assistant.router import router as assistant_router
from app.modules.clinical.router import doctor_router as clinical_doctor_router
from app.modules.clinical.router import lab_router
from app.modules.clinical.router import patient_router as clinical_patient_router
from app.modules.copilot.router import router as copilot_router
from app.modules.documents.router import router as documents_router
from app.modules.health.router import router as health_router
from app.modules.identity.router import router as identity_router
from app.modules.knowledge.router import admin_router as knowledge_admin_router
from app.modules.knowledge.router import router as knowledge_router
from app.modules.messaging.router import router as messaging_router
from app.modules.patients.router import router as patients_router
from app.modules.pharmacy.router import router as pharmacy_router
from app.modules.practitioners.router import admin_router as doctors_admin_router
from app.modules.practitioners.router import router as practitioners_router
from app.modules.scheduling.router import router as scheduling_router
from app.modules.tracking.router import router as tracking_router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_logging()
    try:
        await asyncio.to_thread(ensure_bucket)
    except Exception:
        # The API still starts; /health reports storage as down until MinIO is reachable.
        logger.warning("Could not reach object storage at startup", exc_info=True)
    yield
    await close_redis()
    await dispose_engine()


def _operation_id(route: APIRoute) -> str:
    # Clean names in the generated TypeScript client, e.g. "get_health".
    return route.name


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=__version__,
        lifespan=lifespan,
        generate_unique_id_function=_operation_id,
        docs_url=None if settings.is_production else "/docs",
        # The API description is for developers; the app's types are generated at build time.
        openapi_url=None if settings.is_production else "/openapi.json",
        redoc_url=None,
    )
    # Added before CORS so CORS wraps it: a 429 still carries the CORS headers the app needs
    # to read it.
    app.add_middleware(RateLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_error_handlers(app)
    app.include_router(health_router)
    app.include_router(identity_router)
    app.include_router(account_router)
    app.include_router(patients_router)
    app.include_router(practitioners_router)
    app.include_router(documents_router)
    app.include_router(doctors_admin_router)
    app.include_router(scheduling_router)
    app.include_router(tracking_router)
    app.include_router(clinical_doctor_router)
    app.include_router(clinical_patient_router)
    app.include_router(copilot_router)
    app.include_router(messaging_router)
    app.include_router(lab_router)
    app.include_router(pharmacy_router)
    app.include_router(knowledge_router)
    app.include_router(knowledge_admin_router)
    app.include_router(assistant_router)
    app.include_router(assistant_admin_router)
    return app


app = create_app()
