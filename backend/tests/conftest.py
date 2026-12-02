import pytest_asyncio
import pytest
from pydantic import SecretStr
from unittest.mock import AsyncMock
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db import get_db
from app.main import app
from app.models import Base
from app.seed import seed
from app.config import get_settings
from uuid import uuid4


def pytest_addoption(parser):
    parser.addoption(
        "--postgres",
        action="store_true",
        help="Run each test in an isolated schema in the configured PostgreSQL database",
    )


@pytest.fixture(autouse=True)
def no_external_model_requests(monkeypatch):
    monkeypatch.setattr(get_settings(), "assistant_provider", "deepseek")
    monkeypatch.setattr(get_settings(), "deepseek_api_key", SecretStr(""))
    monkeypatch.setattr(get_settings(), "openai_api_key", SecretStr(""))


@pytest.fixture
def model_stub(monkeypatch):
    monkeypatch.setattr(get_settings(), "deepseek_api_key", SecretStr("test-only-key"))
    reply = AsyncMock(
        return_value=("Customer portal response from the test provider", [])
    )
    monkeypatch.setattr("app.assistant.model_reply", reply)
    return reply


@pytest_asyncio.fixture
async def database(tmp_path, request):
    postgres = request.config.getoption("--postgres")
    schema = f"test_orbit_{uuid4().hex}" if postgres else None
    if postgres:
        url = get_settings().database_url
        if not url.startswith("postgresql"):
            pytest.fail("--postgres requires DATABASE_URL to point at PostgreSQL")
        engine = create_async_engine(
            url, execution_options={"schema_translate_map": {None: schema}}
        )
        async with engine.begin() as connection:
            await connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    else:
        engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")

    def pragmas(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    if not postgres:
        event.listen(engine.sync_engine, "connect", pragmas)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    async with sessions() as db:
        await seed(db)
        await db.commit()
    yield sessions
    if postgres:
        async with engine.begin() as connection:
            await connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
    await engine.dispose()


@pytest_asyncio.fixture
async def client(database):
    async def override_db():
        async with database() as db:
            try:
                yield db
                await db.commit()
            except Exception:
                await db.rollback()
                raise

    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client
    app.dependency_overrides.clear()


async def auth(client, name="alex"):
    response = await client.post(
        "/api/auth/login",
        json={"email": f"{name}@orbit.demo", "password": "orbit-demo"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}
