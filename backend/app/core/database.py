from contextlib import contextmanager
from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
)


SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
)


def get_db() -> Generator[Session, None, None]:
    """Provide one database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
 


@contextmanager
def background_session() -> Generator[Session, None, None]:
    """
    A session for work done after the response (FastAPI BackgroundTasks):
    the request's own session is closed by then. Tests swap this for the
    test session.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
