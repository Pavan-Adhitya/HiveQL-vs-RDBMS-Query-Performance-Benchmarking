from datetime import datetime, timezone
from typing import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import logger, runtime_connections


class Base(DeclarativeBase):
    pass


_engine: Engine | None = None
_engine_url: str | None = None
_SessionLocal: sessionmaker[Session] | None = None


def get_engine() -> Engine:
    global _engine, _engine_url, _SessionLocal
    target_url = runtime_connections.get_pg_sqlalchemy_url()
    if _engine is None or _engine_url != target_url:
        if _engine is not None:
            _engine.dispose()
        _engine = create_engine(
            target_url,
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=10,
            connect_args={"connect_timeout": 5},
        )
        _engine_url = target_url
        _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    get_engine()
    assert _SessionLocal is not None
    return _SessionLocal


def get_db() -> Generator[Session, None, None]:
    factory = get_session_factory()
    db = factory()
    try:
        yield db
    finally:
        db.close()


def ensure_metadata_schema() -> tuple[bool, str | None]:
    """Creates PostgreSQL metadata tables if PostgreSQL is reachable. Never falls back to SQLite."""
    try:
        engine = get_engine()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        from app.db import models  # noqa: F401

        Base.metadata.create_all(bind=engine)
        return True, None
    except Exception as exc:
        msg = f"PostgreSQL metadata database unreachable: {exc}"
        logger.warning(msg)
        return False, msg


def utc_now() -> datetime:
    return datetime.now(timezone.utc)
