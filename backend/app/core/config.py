from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    DATABASE_URL: str
    REDIS_URL: str
    CLERK_SECRET_KEY: str
    CLERK_JWKS_URL: str
    # "development" adds the underlying error to AI/safety 503 responses.
    APP_ENV: str = "development"

    # AI_PROVIDER picks an entry in app/ai/registry.py. Gemini is the only
    # provider (see docs/ai-provider-decision.md). "openai" is a legacy alias.
    AI_PROVIDER: str = "gemini"
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_API_KEY: str = ""
    # Legacy: older .env files put the Gemini key here.
    OPENAI_API_KEY: str = ""
    # Longest wait for one AI call (generation or safety check). When it runs
    # out, the fixed fallback lines are used. Gemini refuses less than 10.
    AI_TIMEOUT_SECONDS: int = Field(default=12, ge=10)
    AI_BREAKDOWN_DAILY_LIMIT: int = 10
    # Per child and India day (app/services/ai_budget.py). Over the limit the
    # fixed fallback lines are used, never an error.
    AI_STUCK_DAILY_LIMIT: int = 15
    AI_BUDDY_LINES_DAILY_LIMIT: int = 8
    AI_MEMORY_DAILY_LIMIT: int = 5
    AI_INSIGHT_DAILY_LIMIT: int = 1
    AI_RESPONSE_CACHE_TTL_SECONDS: int = 2592000
    # Part of the AI cache keys. v3: age band and privacy scrub in the prompts.
    AI_PROMPT_VERSION: str = "v4"
    # How often open safety checks are tried again (Gemini was down). 0 = off.
    SAFETY_RECHECK_SECONDS: int = 60
    # Comma-separated list of browser origins allowed by CORS.
    # Next.js dev server runs on port 3000 and is opened at either host name.
    FRONTEND_URL: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Web push for urgent-note alerts (Phase 6). Both keys from
    # `python scripts/make_vapid_keys.py`; without them push is off. VAPID_SUBJECT is
    # how push services can reach the sender: "mailto:..." or an https URL (required in production).
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_SUBJECT: str = ""

    # Production: the API's own host names (comma-separated, e.g. "focus-buddy-api.onrender.com").
    # When set, requests with another Host header get 400. Empty: no host check.
    ALLOWED_HOSTS: str = ""

    @property
    def ai_provider(self) -> str:
        """Normalised provider name, validated against app/ai/registry.py."""
        from app.ai.registry import provider_name
        return provider_name(self)

    @property
    def gemini_api_key(self) -> str:
        return self.GEMINI_API_KEY or self.OPENAI_API_KEY

    @property
    def ai_model(self) -> str:
        from app.ai.registry import provider_spec
        return provider_spec(self).model(self)

    @property
    def is_dev(self) -> bool:
        return self.APP_ENV.strip().lower() in ("development", "dev", "local")

    @property
    def push_enabled(self) -> bool:
        return bool(self.VAPID_PUBLIC_KEY.strip() and self.VAPID_PRIVATE_KEY.strip() and self.vapid_subject)

    @property
    def vapid_subject(self) -> str:
        subject = self.VAPID_SUBJECT.strip()
        if subject:
            return subject
        # Development only (push services want mailto: or an https address without a port).
        # Production must set VAPID_SUBJECT, or push stays off.
        return "https://localhost" if self.is_dev else ""

    @property
    def allowed_hosts(self) -> list[str]:
        return [h.strip().lower() for h in self.ALLOWED_HOSTS.split(",") if h.strip()]

    def production_warnings(self) -> list[str]:
        """Settings that are fine locally but risky in production (logged at start-up)."""
        if self.is_dev:
            return []
        out = []
        local = [o for o in self.cors_origins if not o.startswith("https://") or "localhost" in o or "127.0.0.1" in o]
        if "*" in self.cors_origins:
            out.append("FRONTEND_URL contains '*': set the web app's https origin(s)")
        elif local:
            out.append(f"FRONTEND_URL has local or non-https origins: {', '.join(local)}")
        if not self.allowed_hosts:
            out.append("ALLOWED_HOSTS is empty: any Host header is accepted")
        if (self.VAPID_PUBLIC_KEY or self.VAPID_PRIVATE_KEY) and not self.push_enabled:
            out.append("web push is off: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are all needed")
        elif not self.push_enabled:
            out.append("web push is off (no VAPID keys): urgent alerts reach caregivers in the app only")
        return out

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.FRONTEND_URL.split(",") if o.strip()]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
