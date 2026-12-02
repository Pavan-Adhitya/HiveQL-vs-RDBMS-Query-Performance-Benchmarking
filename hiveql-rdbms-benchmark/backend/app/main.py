from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router as api_v1_router
from app.core.config import logger, settings
from app.db.database import ensure_metadata_schema


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting %s", settings.APP_NAME)
    ready, err = ensure_metadata_schema()
    if ready:
        logger.info("PostgreSQL metadata schema verified.")
    else:
        logger.warning("Startup warning: %s", err)
    yield
    logger.info("Shutting down %s", settings.APP_NAME)


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="REST API for comparing Apache HiveQL (HDFS) vs PostgreSQL RDBMS query performance.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"^https://.*\.run\.app$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {exc}"},
    )


app.include_router(api_v1_router)


@app.get("/")
def root() -> dict[str, str]:
    return {"service": settings.APP_NAME, "docs": "/docs", "health": "/api/v1/health"}
