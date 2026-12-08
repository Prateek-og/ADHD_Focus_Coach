"""
Gemini AIProvider implementation (selected with AI_PROVIDER=gemini).

The file keeps its historical name; "openai" is a legacy alias for this
provider in AI_PROVIDER. See docs/ai-provider-decision.md before enabling it:
Gemini's API terms restrict apps directed at or likely accessed by under-18s.
"""

import json
from typing import Any

from app.ai.provider import AIProvider
from app.core.config import settings


class GeminiProvider(AIProvider):
    def __init__(self):
        if not settings.gemini_api_key:
            raise ValueError("AI_PROVIDER=gemini but GEMINI_API_KEY is not configured")

        # Imported lazily so Ollama-only setups never load the Google SDK.
        from google import genai

        self.client = genai.Client(api_key=settings.gemini_api_key)
        self.model = settings.GEMINI_MODEL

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

        content = response.text

        if not content:
            raise ValueError("Gemini returned an empty response")

        result = json.loads(content)

        if not isinstance(result, dict):
            raise ValueError("Expected a JSON object from Gemini")

        return result


# Backwards-compatible name.
OpenAIProvider = GeminiProvider
