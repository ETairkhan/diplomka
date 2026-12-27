"""One interface for every language model (ADR-002, FR-7.5 - FR-7.7).

The provider and the model come from the settings, the code of the stages does not change:

    LLM_PROVIDER     anthropic, or openai_compatible (OpenAI, vLLM and other servers with the same API)
    LLM_MODEL        name of the model
    LLM_API_KEY      key; may be empty for a local server
    LLM_BASE_URL     only for openai_compatible, for example http://localhost:8000/v1
    LLM_MAX_TOKENS   limit of one answer, 32000 by default

`ask` is the only way out for a text, and it always runs the anonymiser first. The answer is checked
against a Pydantic model; a wrong answer is asked for again, up to 3 times in total, then LLMAnswerError.
"""
from __future__ import annotations

import logging
import os
from collections.abc import Callable
from dataclasses import dataclass
from typing import Generic, TypeVar

from pydantic import BaseModel, ValidationError

from ml.llm.anonymize import Anonymizer

log = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)

MAX_ATTEMPTS = 3
TIMEOUT_SECONDS = 600


class LLMError(RuntimeError):
    """Any failure of the language model."""


class LLMConfigError(LLMError):
    """Wrong settings, key or request: a repeat will not help."""


class LLMUnavailable(LLMError):
    """The provider does not answer now: the task can be repeated later."""


class LLMAnswerError(LLMError):
    """The model gave no valid answer in MAX_ATTEMPTS attempts."""


class BadAnswer(ValueError):
    """One unusable answer: cut off, refused or empty."""


@dataclass
class Reply:
    text: str
    model: str


@dataclass
class Answer(Generic[T]):
    data: T
    model: str              # the model that really answered, saved with the result (FR-15.3)
    attempts: int


class AnthropicProvider:
    """Claude through the official SDK. The SDK repeats a request after a network error or a rate limit."""

    # If a safety filter declines a request, these models can hand it to another Claude model.
    WITH_FALLBACK = ("claude-opus-5", "claude-sonnet-5-5", "claude-sonnet-5-6", "claude-fable-5")

    def __init__(self, model: str, api_key: str, max_tokens: int, client=None):
        import anthropic

        self.model, self.max_tokens = model, max_tokens
        self.client = client or anthropic.Anthropic(api_key=api_key, timeout=TIMEOUT_SECONDS)

    def complete(self, system: str, text: str, schema: dict) -> Reply:
        import anthropic

        extra = {}
        if self.model.startswith(self.WITH_FALLBACK):
            extra = {"fallbacks": "default", "betas": ["server-side-fallback-2026-07-01"]}
        try:
            with self.client.beta.messages.stream(
                model=self.model, max_tokens=self.max_tokens, system=system,
                messages=[{"role": "user", "content": text}],
                output_config={"format": {"type": "json_schema", "schema": schema}},
                **extra,
            ) as stream:
                message = stream.get_final_message()
        except (anthropic.RateLimitError, anthropic.InternalServerError, anthropic.APIConnectionError) as e:
            raise LLMUnavailable(f"LLM is unavailable: {type(e).__name__}") from e
        except anthropic.APIStatusError as e:
            raise LLMConfigError(f"LLM rejected the request: {e.status_code} {e.type}") from e
        if message.stop_reason != "end_turn":
            raise BadAnswer(f"the answer stopped early: {message.stop_reason}")
        texts = [block.text for block in message.content if block.type == "text"]
        if not texts:
            raise BadAnswer("the answer is empty")
        return Reply(texts[-1], message.model)


class OpenAICompatibleProvider:
    """Any server with POST /chat/completions and JSON schema answers, for example vLLM."""

    def __init__(self, model: str, api_key: str, max_tokens: int, base_url: str, session=None):
        import requests
        from requests.adapters import HTTPAdapter
        from urllib3.util.retry import Retry

        self.model, self.max_tokens = model, max_tokens
        self.url = base_url.rstrip("/") + "/chat/completions"
        if session is None:
            session = requests.Session()
            retry = Retry(total=2, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504),
                          allowed_methods=None, raise_on_status=False)
            session.mount("http://", HTTPAdapter(max_retries=retry))
            session.mount("https://", HTTPAdapter(max_retries=retry))
        self.session = session
        self.headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}

    def complete(self, system: str, text: str, schema: dict) -> Reply:
        import requests

        body = {
            "model": self.model, "max_completion_tokens": self.max_tokens,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": text}],
            "response_format": {
                "type": "json_schema", "json_schema": {"name": "answer", "strict": True, "schema": schema},
            },
        }
        try:
            response = self.session.post(self.url, json=body, headers=self.headers, timeout=TIMEOUT_SECONDS)
        except requests.RequestException as e:
            raise LLMUnavailable(f"LLM is unavailable: {type(e).__name__}") from e
        if response.status_code == 429 or response.status_code >= 500:
            raise LLMUnavailable(f"LLM is unavailable: {response.status_code}")
        if response.status_code >= 400:
            raise LLMConfigError(f"LLM rejected the request: {response.status_code}")
        try:
            data = response.json()
            choice = data["choices"][0]
            content, reason = choice["message"].get("content"), choice.get("finish_reason")
        except (ValueError, KeyError, IndexError, AttributeError) as e:
            raise BadAnswer("the server returned an unknown format") from e
        if reason != "stop":
            raise BadAnswer(f"the answer stopped early: {reason}")
        if not content:
            raise BadAnswer("the answer is empty")
        return Reply(content, data.get("model") or self.model)


def provider_from_env():
    name, model = os.getenv("LLM_PROVIDER", ""), os.getenv("LLM_MODEL", "")
    key = os.getenv("LLM_API_KEY", "")
    key = "" if key.startswith("replace-with") else key
    if name not in ("anthropic", "openai_compatible"):
        raise LLMConfigError("LLM_PROVIDER must be anthropic or openai_compatible")
    if not model or model.startswith("replace-with"):
        raise LLMConfigError("LLM_MODEL is not set")
    max_tokens = int(os.getenv("LLM_MAX_TOKENS") or 32000)
    if name == "anthropic":
        if not key:
            raise LLMConfigError("LLM_API_KEY is not set")
        return AnthropicProvider(model, key, max_tokens)
    base_url = os.getenv("LLM_BASE_URL", "")
    if not base_url:
        raise LLMConfigError("LLM_BASE_URL is not set")
    return OpenAICompatibleProvider(model, key, max_tokens, base_url)


def strict_schema(answer: type[BaseModel]) -> dict:
    """JSON Schema in the form both providers accept: no extra fields, limits moved to descriptions."""
    from anthropic import transform_schema

    return transform_schema(answer)


class LLMAdapter:
    def __init__(self, provider=None):
        self.provider = provider or provider_from_env()

    def ask(
        self, system: str, text: str, answer: type[T], anonymizer: Anonymizer,
        check: Callable[[T], None] | None = None,
    ) -> Answer[T]:
        """Anonymise `text`, send it and return a valid `answer`.

        `check` looks for mistakes a schema can not describe and raises ValueError, for example
        for a topic that does not exist.
        """
        text = anonymizer(text)
        schema = strict_schema(answer)
        problem = ""
        for attempt in range(1, MAX_ATTEMPTS + 1):
            request = text
            if problem:
                request += f"\n\nYour previous answer was rejected: {problem}\nGive a corrected answer."
            try:
                reply = self.provider.complete(system, request, schema)
                data = answer.model_validate_json(reply.text)
                if check:
                    check(data)
                return Answer(data, reply.model, attempt)
            except ValidationError as e:
                problem = "; ".join(
                    f"{'.'.join(map(str, x['loc']))}: {x['msg']}"
                    for x in e.errors(include_input=False, include_url=False)[:5]
                )
            except ValueError as e:
                problem = str(e)
            problem = anonymizer(problem)
            log.warning("LLM answer %d of %d rejected: %s", attempt, MAX_ATTEMPTS, problem)
        raise LLMAnswerError(f"no valid answer in {MAX_ATTEMPTS} attempts: {problem}")
