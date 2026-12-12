"""
Gemini AIProvider implementation (AI_PROVIDER=gemini, the default).

Registered in app/ai/registry.py. The owner chose Gemini knowing its API terms
restrict services directed at or likely accessed by under-18s; see
docs/ai-provider-decision.md.
"""

import json
from typing import Any

from app.ai.provider import AIProvider
from app.core.config import settings


class GeminiProvider(AIProvider):
    def __init__(self):
        if not settings.gemini_api_key:
            raise ValueError("AI_PROVIDER=gemini but GEMINI_API_KEY is not configured")

        # Imported lazily so tests never load the Google SDK.
        from google import genai

        from google.genai import types

        self.client = genai.Client(
            api_key=settings.gemini_api_key,
            # Milliseconds. One attempt: AIService does its own retry.
            http_options=types.HttpOptions(
                timeout=settings.AI_TIMEOUT_SECONDS * 1000,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        )
        self.model = settings.GEMINI_MODEL
        # (input tokens, output tokens) of the last call, for the AI budget table.
        self.last_usage: tuple[int, int] | None = None

    def generate_json(
        self,
        system_prompt: str,
        user_prompt: str
    ) -> dict[str, Any]:
        from google.genai import types

        response = self.client.models.generate_content(
            model=self.model,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                response_mime_type="application/json",
                temperature=0.7,
            ),
        )

        usage = getattr(response, "usage_metadata", None)
        if usage is not None:
            # Thinking tokens are billed as output.
            self.last_usage = (
                usage.prompt_token_count or 0,
                (usage.candidates_token_count or 0) + (getattr(usage, "thoughts_token_count", 0) or 0),
            )

        content = response.text

        if not content:
            raise ValueError("Gemini returned an empty response")

        result = json.loads(content)

        if not isinstance(result, dict):
            raise ValueError("Expected a JSON object from Gemini")

        return result
