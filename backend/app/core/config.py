from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    DATABASE_URL: str
    REDIS_URL: str
    CLERK_SECRET_KEY: str
    CLERK_JWKS_URL: str
    # "development" adds the underlying error to AI/safety 503 responses.
    APP_ENV: str = "development"

    # AI_PROVIDER: "ollama" (local, default) or "gemini".
    # "openai" is accepted as a legacy alias for "gemini": the code behind it
    # has always called Gemini, never OpenAI.
    AI_PROVIDER: str = "ollama"
    OLLAMA_MODEL: str = "qwen2.5:7b"
    OLLAMA_BASE_URL: str = "http://127.0.0.1:11434"
    GEMINI_MODEL: str = "gemini-3.1-flash-lite"
    GEMINI_API_KEY: str = ""
    # Legacy: older .env files put the Gemini key here.
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"  # unused; kept so old .env files still load
    AI_BREAKDOWN_DAILY_LIMIT: int = 10
    AI_RESPONSE_CACHE_TTL_SECONDS: int = 2592000
    AI_PROMPT_VERSION: str = "v2"
    # Comma-separated list of browser origins allowed by CORS.
    # Next.js dev server runs on port 3000 and is opened at either host name.
    FRONTEND_URL: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def ai_provider(self) -> str:
        """Normalised provider name: "ollama" or "gemini"."""
        name = self.AI_PROVIDER.strip().lower()
        if name in ("gemini", "openai"):
            return "gemini"
        if name == "ollama":
            return "ollama"
        raise ValueError(f"Unsupported AI_PROVIDER: {self.AI_PROVIDER!r} (use 'ollama' or 'gemini')")

    @property
    def gemini_api_key(self) -> str:
        return self.GEMINI_API_KEY or self.OPENAI_API_KEY

    @property
    def ai_model(self) -> str:
        return self.OLLAMA_MODEL if self.ai_provider == "ollama" else self.GEMINI_MODEL

    @property
    def is_dev(self) -> bool:
        return self.APP_ENV.strip().lower() in ("development", "dev", "local")

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.FRONTEND_URL.split(",") if o.strip()]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
