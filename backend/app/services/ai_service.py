from __future__ import annotations

import json
from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from openai import APIConnectionError, APIError, APITimeoutError, OpenAI, RateLimitError

from app.config import Settings


@dataclass(frozen=True)
class AIProviderResult:
    """Result returned by a server-side AI provider call."""

    content: str
    model: str
    provider: str


@dataclass(frozen=True)
class AssistantAIResult:
    """Result returned by OpenAI Responses API execution with tool calling."""

    content: str
    response_id: str | None
    model: str
    provider: str
    executed_tools: list[dict[str, Any]] = field(default_factory=list)


class AIProviderError(Exception):
    """Controlled error raised when an AI provider call fails."""

    def __init__(self, message: str, error_type: str = "provider_error") -> None:
        super().__init__(message)
        self.message = message
        self.error_type = error_type


class AIProvider(ABC):
    """Abstract server-side AI provider interface."""

    provider_name: str
    model_name: str

    @property
    @abstractmethod
    def is_configured(self) -> bool:
        """Whether credentials and provider settings are configured."""

    @abstractmethod
    def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
        temperature: float = 0.2,
    ) -> AIProviderResult:
        """Execute model generation on the server."""

    def run_responses_with_tools(
        self,
        *,
        instructions: str,
        user_input: str,
        tools: list[dict[str, Any]],
        tool_executor: Callable[[str, dict[str, Any]], dict[str, Any]],
        text_format: dict[str, Any] | None = None,
        previous_response_id: str | None = None,
        temperature: float = 0.2,
        max_rounds: int = 4,
    ) -> AssistantAIResult:
        """Execute OpenAI Responses API turn with optional server-side function calls."""
        raise AIProviderError(
            "AI provider does not support Responses API tool execution.",
            error_type="unsupported",
        )


class UnconfiguredAIProvider(AIProvider):
    """Placeholder provider used when no AI API key is configured."""

    def __init__(self, provider_name: str = "unconfigured", model_name: str = "") -> None:
        self.provider_name = provider_name
        self.model_name = model_name

    @property
    def is_configured(self) -> bool:
        return False

    def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
        temperature: float = 0.2,
    ) -> AIProviderResult:
        raise AIProviderError(
            "AI provider is not configured. Set OPENAI_API_KEY on the backend.",
            error_type="provider_unconfigured",
        )

    def run_responses_with_tools(
        self,
        *,
        instructions: str,
        user_input: str,
        tools: list[dict[str, Any]],
        tool_executor: Callable[[str, dict[str, Any]], dict[str, Any]],
        text_format: dict[str, Any] | None = None,
        previous_response_id: str | None = None,
        temperature: float = 0.2,
        max_rounds: int = 4,
    ) -> AssistantAIResult:
        raise AIProviderError(
            "AI provider is not configured. Set OPENAI_API_KEY on the backend.",
            error_type="provider_unconfigured",
        )


class OpenAICompatibleProvider(AIProvider):
    """OpenAI-compatible provider powered by the official OpenAI Python SDK."""

    def __init__(
        self,
        api_key: str,
        model: str,
        base_url: str | None = None,
        timeout_seconds: float = 25.0,
        provider_name: str = "openai",
    ) -> None:
        self._api_key = api_key
        self.model_name = model
        self.provider_name = provider_name
        self.timeout_seconds = timeout_seconds
        self._client = OpenAI(
            api_key=api_key,
            base_url=base_url or None,
            timeout=timeout_seconds,
            max_retries=1,
        )

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key and self._api_key.strip())

    def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
        temperature: float = 0.2,
    ) -> AIProviderResult:
        if not self.is_configured:
            raise AIProviderError(
                "OPENAI_API_KEY is missing.", error_type="provider_unconfigured"
            )
        kwargs: dict[str, object] = {
            "model": self.model_name,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
        }
        if expect_json:
            kwargs["response_format"] = {"type": "json_object"}

        try:
            completion = self._client.chat.completions.create(**kwargs)  # type: ignore[arg-type]
            content = completion.choices[0].message.content or ""
            return AIProviderResult(
                content=content.strip(),
                model=completion.model or self.model_name,
                provider=self.provider_name,
            )
        except APITimeoutError as exc:
            raise AIProviderError(
                f"AI provider request timed out after {self.timeout_seconds}s.",
                error_type="timeout",
            ) from exc
        except RateLimitError as exc:
            raise AIProviderError(
                "AI provider rate limit or quota exceeded.",
                error_type="rate_limit",
            ) from exc
        except APIConnectionError as exc:
            raise AIProviderError(
                "Unable to reach the configured AI provider endpoint.",
                error_type="connection_error",
            ) from exc
        except APIError as exc:
            raise AIProviderError(
                f"AI provider API error (HTTP {getattr(exc, 'status_code', 'unknown')}).",
                error_type="api_error",
            ) from exc

    @staticmethod
    def _extract_response_text(response: Any) -> str:
        output_text = getattr(response, "output_text", None)
        if isinstance(output_text, str) and output_text.strip():
            return output_text.strip()

        chunks: list[str] = []
        for item in getattr(response, "output", None) or []:
            if getattr(item, "type", None) != "message":
                continue
            for block in getattr(item, "content", None) or []:
                block_type = getattr(block, "type", None)
                if block_type == "refusal":
                    refusal_text = getattr(block, "refusal", "Model declined to answer.")
                    raise AIProviderError(
                        f"AI model refused request: {refusal_text}",
                        error_type="model_refusal",
                    )
                if block_type == "output_text":
                    txt = getattr(block, "text", None)
                    if isinstance(txt, str) and txt.strip():
                        chunks.append(txt.strip())
        return "\n".join(chunks).strip()

    def run_responses_with_tools(
        self,
        *,
        instructions: str,
        user_input: str,
        tools: list[dict[str, Any]],
        tool_executor: Callable[[str, dict[str, Any]], dict[str, Any]],
        text_format: dict[str, Any] | None = None,
        previous_response_id: str | None = None,
        temperature: float = 0.2,
        max_rounds: int = 4,
    ) -> AssistantAIResult:
        if not self.is_configured:
            raise AIProviderError(
                "OPENAI_API_KEY is missing.", error_type="provider_unconfigured"
            )

        executed_tools: list[dict[str, Any]] = []
        current_input: Any = user_input
        current_prev_id = previous_response_id
        bounded_rounds = max(1, min(int(max_rounds), 6))

        try:
            response: Any = None
            for _round in range(bounded_rounds):
                kwargs: dict[str, Any] = {
                    "model": self.model_name,
                    "instructions": instructions,
                    "input": current_input,
                    "tools": tools,
                    "temperature": temperature,
                }
                if current_prev_id:
                    kwargs["previous_response_id"] = current_prev_id
                if text_format:
                    kwargs["text"] = {"format": text_format}

                response = self._client.responses.create(**kwargs)  # type: ignore[arg-type]

                if getattr(response, "error", None):
                    err = response.error
                    msg = getattr(err, "message", None) or str(err)
                    raise AIProviderError(
                        f"AI Responses API error: {msg}",
                        error_type="api_error",
                    )

                function_calls = [
                    item
                    for item in (getattr(response, "output", None) or [])
                    if getattr(item, "type", None) == "function_call"
                ]
                if not function_calls:
                    incomplete = getattr(response, "incomplete_details", None)
                    text = self._extract_response_text(response)
                    if incomplete and not text:
                        reason = getattr(incomplete, "reason", "unknown")
                        raise AIProviderError(
                            f"AI response incomplete ({reason}).",
                            error_type="incomplete",
                        )
                    return AssistantAIResult(
                        content=text,
                        response_id=getattr(response, "id", None),
                        model=getattr(response, "model", None) or self.model_name,
                        provider=self.provider_name,
                        executed_tools=executed_tools,
                    )

                tool_outputs: list[dict[str, Any]] = []
                for call in function_calls:
                    call_name = str(getattr(call, "name", "") or "")
                    raw_args = getattr(call, "arguments", "{}") or "{}"
                    try:
                        parsed_args = (
                            json.loads(raw_args)
                            if isinstance(raw_args, str)
                            else (dict(raw_args) if isinstance(raw_args, dict) else {})
                        )
                    except ValueError:
                        parsed_args = {}

                    tool_result = tool_executor(call_name, parsed_args)
                    executed_tools.append(
                        {
                            "tool_name": call_name,
                            "arguments": parsed_args,
                            "result": tool_result,
                        }
                    )
                    tool_outputs.append(
                        {
                            "type": "function_call_output",
                            "call_id": str(getattr(call, "call_id", "")),
                            "output": json.dumps(tool_result, ensure_ascii=False),
                        }
                    )

                current_prev_id = getattr(response, "id", None)
                current_input = tool_outputs

            raise AIProviderError(
                "AI tool-calling exceeded maximum orchestration turns.",
                error_type="tool_loop_exceeded",
            )
        except AIProviderError:
            raise
        except APITimeoutError as exc:
            raise AIProviderError(
                f"AI provider request timed out after {self.timeout_seconds}s.",
                error_type="timeout",
            ) from exc
        except RateLimitError as exc:
            raise AIProviderError(
                "AI provider rate limit or quota exceeded.",
                error_type="rate_limit",
            ) from exc
        except APIConnectionError as exc:
            raise AIProviderError(
                "Unable to reach the configured AI provider endpoint.",
                error_type="connection_error",
            ) from exc
        except APIError as exc:
            raise AIProviderError(
                f"AI provider API error (HTTP {getattr(exc, 'status_code', 'unknown')}).",
                error_type="api_error",
            ) from exc


def create_ai_provider(settings: Settings) -> AIProvider:
    """Instantiate the configured server-side AI provider."""
    if not settings.ai_configured:
        return UnconfiguredAIProvider(
            provider_name=settings.ai_provider or "openai",
            model_name=settings.openai_model,
        )
    if settings.ai_provider in {"openai", "openai_compatible"}:
        return OpenAICompatibleProvider(
            api_key=settings.openai_api_key,
            model=settings.openai_model,
            base_url=settings.openai_base_url,
            timeout_seconds=settings.ai_timeout_seconds,
            provider_name=settings.ai_provider,
        )
    return UnconfiguredAIProvider(
        provider_name=settings.ai_provider,
        model_name=settings.openai_model,
    )
