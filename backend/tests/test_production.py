"""Phase 6, item 4: production settings (app/main.py create_app, app/core/config.py)."""

import pathlib
import re

from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import create_app

BACKEND = pathlib.Path(__file__).resolve().parent.parent


def _prod(**extra):
    base = {"APP_ENV": "production", "FRONTEND_URL": "https://focus-buddy.example.org", "ALLOWED_HOSTS": ""}
    return settings.model_copy(update={**base, **extra})


def test_no_api_docs_in_production():
    c = TestClient(create_app(_prod()))
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert c.get(path).status_code == 404, path
    assert c.get("/").status_code == 200


def test_api_docs_in_development():
    c = TestClient(create_app(settings.model_copy(update={"APP_ENV": "development"})))
    assert c.get("/openapi.json").status_code == 200


def test_allowed_hosts_refuse_other_host_headers():
    c = TestClient(create_app(_prod(ALLOWED_HOSTS="api.example.org")), base_url="https://api.example.org")
    assert c.get("/").status_code == 200
    assert c.get("/", headers={"host": "evil.example.com"}).status_code == 400
    # Not set: no host check (the default, so local work is unchanged).
    c = TestClient(create_app(_prod()), base_url="https://anything.example")
    assert c.get("/").status_code == 200


def test_cors_allows_only_the_web_app():
    c = TestClient(create_app(_prod()))
    pre = {"access-control-request-method": "GET", "access-control-request-headers": "authorization"}
    ok = c.options("/auth/me", headers={"origin": "https://focus-buddy.example.org", **pre})
    assert ok.headers.get("access-control-allow-origin") == "https://focus-buddy.example.org"
    bad = c.options("/auth/me", headers={"origin": "https://evil.example.com", **pre})
    assert "access-control-allow-origin" not in bad.headers


def test_production_warnings_name_the_risky_settings():
    assert settings.model_copy(update={"APP_ENV": "development"}).production_warnings() == []
    w = _prod(FRONTEND_URL="http://localhost:3000,https://focus-buddy.example.org",
              VAPID_PUBLIC_KEY="pub", VAPID_PRIVATE_KEY="priv", VAPID_SUBJECT="").production_warnings()
    assert any("local or non-https" in x and "http://localhost:3000" in x for x in w)
    assert any("ALLOWED_HOSTS is empty" in x for x in w)
    assert any("VAPID_SUBJECT are all needed" in x for x in w)
    clean = _prod(ALLOWED_HOSTS="api.example.org", VAPID_PUBLIC_KEY="pub", VAPID_PRIVATE_KEY="priv",
                  VAPID_SUBJECT="mailto:alerts@example.org").production_warnings()
    assert clean == []


def test_error_details_are_generic_outside_development(monkeypatch):
    from app.core import errors

    monkeypatch.setattr(settings, "APP_ENV", "production")
    assert errors.unavailable_detail("AI is unavailable", RuntimeError("key=secret")) == "AI is unavailable"


def test_the_image_runs_in_production_and_migrates_before_it_starts():
    docker = (BACKEND / "Dockerfile").read_text(encoding="utf-8")
    assert re.search(r"^ENV APP_ENV=production$", docker, re.M)
    cmd = re.search(r"^CMD (.+)$", docker, re.M).group(1)
    assert cmd.index("alembic upgrade head") < cmd.index("uvicorn app.main:app")
    assert "&&" in cmd  # the API does not start if a migration fails
    assert "--reload" not in cmd
    # Only the app and its migrations go into the image: no test helpers or scripts.
    copies = re.findall(r"^COPY (\S+)", docker, re.M)
    assert set(copies) == {"requirements.txt", "app/", "alembic.ini", "alembic/"}


def test_env_example_names_every_setting():
    example = (BACKEND / ".env.example").read_text(encoding="utf-8")
    names = set(re.findall(r"^([A-Z_]+)=", example, re.M))
    for field in ("DATABASE_URL", "REDIS_URL", "CLERK_SECRET_KEY", "CLERK_JWKS_URL", "APP_ENV", "GEMINI_API_KEY",
                  "FRONTEND_URL", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT", "ALLOWED_HOSTS"):
        assert field in names, field
