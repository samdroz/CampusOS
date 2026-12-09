import os
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from fastapi.testclient import TestClient

from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.services.migration_service import ensure_database_migrated

TEST_DB_FILE = "./test_campusos.db"
TEST_DATABASE_URL = f"sqlite:///{TEST_DB_FILE}"

test_engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
)

# Enable foreign keys for test database
@event.listens_for(test_engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()

TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    for path_to_clean in (TEST_DB_FILE, f"{TEST_DB_FILE}.migrate.lock"):
        if os.path.exists(path_to_clean):
            try:
                os.remove(path_to_clean)
            except OSError:
                pass
    ensure_database_migrated(test_engine)
    yield
    test_engine.dispose()
    for path_to_clean in (TEST_DB_FILE, f"{TEST_DB_FILE}.migrate.lock"):
        if os.path.exists(path_to_clean):
            try:
                os.remove(path_to_clean)
            except OSError:
                pass

@pytest.fixture()
def db_session():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()

@pytest.fixture()
def client():
    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app, headers={"X-CampusOS-Request": "1", "Origin": "http://127.0.0.1:18420"}) as c:
        yield c
    app.dependency_overrides.clear()
