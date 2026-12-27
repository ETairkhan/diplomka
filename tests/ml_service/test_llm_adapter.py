import json
from types import SimpleNamespace

import pytest
from pydantic import BaseModel, Field

from ml.llm import adapter
from ml.llm.adapter import (
    AnthropicProvider,
    BadAnswer,
    LLMAdapter,
    LLMAnswerError,
    LLMConfigError,
    LLMUnavailable,
    OpenAICompatibleProvider,
    Reply,
    provider_from_env,
    strict_schema,
)
from ml.llm.anonymize import Anonymizer

HIDE = Anonymizer([{"name": "Timur Sadykov", "label": "Student 1"}])


class Mark(BaseModel):
    topic: str
    score: int = Field(ge=0, le=100)


class FakeProvider:
    """Gives the prepared answers one after another and remembers the requests."""

    def __init__(self, *answers):
        self.answers, self.requests = list(answers), []

    def complete(self, system, text, schema):
        self.requests.append(text)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return Reply(answer, "fake-1")


GOOD = '{"topic": "roots", "score": 50}'


def test_valid_answer():
    result = LLMAdapter(FakeProvider(GOOD)).ask("s", "t", Mark, HIDE)
    assert (result.data.score, result.model, result.attempts) == (50, "fake-1", 1)


def test_names_never_reach_the_provider():
    provider = FakeProvider("{}", GOOD)
    LLMAdapter(provider).ask("s", "Тимур: x = 2. Call +7 701 123 45 67", Mark, HIDE)
    assert len(provider.requests) == 2
    for request in provider.requests:
        assert "Student 1: x = 2" in request
        assert "Тимур" not in request and "701" not in request


@pytest.mark.parametrize("bad", ["not json", "{}", '{"topic": "a", "score": 900}', BadAnswer("max_tokens")])
def test_wrong_answer_is_asked_again_with_the_reason(bad):
    provider = FakeProvider(bad, GOOD)
    assert LLMAdapter(provider).ask("s", "t", Mark, HIDE).attempts == 2
    assert "rejected" in provider.requests[1]


def test_three_wrong_answers_are_an_error():
    provider = FakeProvider("{}", "{}", "{}", GOOD)
    with pytest.raises(LLMAnswerError, match="3 attempts"):
        LLMAdapter(provider).ask("s", "t", Mark, HIDE)
    assert len(provider.requests) == 3


def test_extra_check_is_used():
    def check(mark):
        if mark.topic != "known":
            raise ValueError("unknown topic")

    provider = FakeProvider(GOOD, '{"topic": "known", "score": 1}')
    assert LLMAdapter(provider).ask("s", "t", Mark, HIDE, check).attempts == 2
    assert "unknown topic" in provider.requests[1]


@pytest.mark.parametrize("error", [LLMConfigError("key"), LLMUnavailable("503")])
def test_provider_errors_are_not_repeated_here(error):
    provider = FakeProvider(error, GOOD)
    with pytest.raises(type(error)):
        LLMAdapter(provider).ask("s", "t", Mark, HIDE)
    assert len(provider.requests) == 1


def test_provider_is_chosen_by_settings(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setenv("LLM_MODEL", "claude-opus-5-6")
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    assert isinstance(provider_from_env(), AnthropicProvider)
    monkeypatch.setenv("LLM_PROVIDER", "openai_compatible")
    monkeypatch.setenv("LLM_BASE_URL", "http://localhost:8000/v1")
    provider = provider_from_env()
    assert isinstance(provider, OpenAICompatibleProvider)
    assert provider.url == "http://localhost:8000/v1/chat/completions"


def test_settings_from_the_example_file_are_refused(monkeypatch):
    for name in ("PROVIDER", "MODEL", "API_KEY"):
        monkeypatch.setenv(f"LLM_{name}", "replace-with-something")
    with pytest.raises(LLMConfigError):
        provider_from_env()
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setenv("LLM_MODEL", "claude-opus-5-6")
    with pytest.raises(LLMConfigError, match="LLM_API_KEY"):
        provider_from_env()


class FakeStream:
    def __init__(self, message):
        self.message = message

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def get_final_message(self):
        return self.message


def anthropic_provider(stop_reason, content, sent):
    def stream(**kwargs):
        sent.update(kwargs)
        return FakeStream(SimpleNamespace(stop_reason=stop_reason, content=content, model="claude-opus-5-6"))

    client = SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(stream=stream)))
    return AnthropicProvider("claude-opus-5-6", "", 1000, client=client)


def test_anthropic_reads_the_text_after_thinking():
    sent = {}
    content = [SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=GOOD)]
    reply = anthropic_provider("end_turn", content, sent).complete("s", "t", strict_schema(Mark))
    assert reply == Reply(GOOD, "claude-opus-5-6")
    assert sent["output_config"]["format"]["schema"]["additionalProperties"] is False


@pytest.mark.parametrize("reason", ["max_tokens", "refusal", "schema_enforcement_failed"])
def test_anthropic_unfinished_answer_is_bad(reason):
    with pytest.raises(BadAnswer, match=reason):
        anthropic_provider(reason, [], {}).complete("s", "t", {})


@pytest.fixture
def server():
    """A small local server with the OpenAI API: checks the real HTTP request."""
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer

    state = SimpleNamespace(status=200, body={}, seen=None, headers=None)

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            state.headers = self.headers
            state.seen = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            self.send_response(state.status)
            self.send_header("Content-Type", "text/event-stream" if isinstance(state.body, str) else "application/json")
            self.end_headers()
            body = state.body if isinstance(state.body, str) else json.dumps(state.body)
            self.wfile.write(body.encode())

        def log_message(self, *args):
            pass

    http = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    state.url = f"http://127.0.0.1:{http.server_port}/v1"
    yield state
    http.shutdown()
    http.server_close()


def _claude_events(text):
    """The answer of the Messages API as a stream of events."""
    message = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "content": [],
               "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}
    events = [
        {"type": "message_start", "message": message},
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
        {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}},
        {"type": "content_block_stop", "index": 0},
        {"type": "message_delta", "delta": {"stop_reason": "end_turn", "stop_sequence": None},
         "usage": {"output_tokens": 5}},
        {"type": "message_stop"},
    ]
    return "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)


def _claude(server, **options):
    import anthropic

    url = server.url.removesuffix("/v1")
    return AnthropicProvider("claude-opus-5-6", "", 1000,
                             client=anthropic.Anthropic(api_key="test-key", base_url=url, **options))


def test_real_anthropic_sdk_request(server):
    server.body = _claude_events(GOOD)
    result = LLMAdapter(_claude(server)).ask("system", "Тимур: x = 2", Mark, HIDE)
    assert (result.data.score, result.model) == (50, "claude-opus-5-6")
    assert "Тимур" not in json.dumps(server.seen, ensure_ascii=False)
    assert "Student 1: x = 2" in json.dumps(server.seen)
    assert server.seen["system"] == "system" and server.seen["fallbacks"] == "default"


@pytest.mark.parametrize(("status", "error"), [(401, LLMConfigError), (429, LLMUnavailable), (529, LLMUnavailable)])
def test_real_anthropic_sdk_errors(server, status, error):
    server.status, server.body = status, {"type": "error", "error": {"type": "x_error", "message": "m"}}
    with pytest.raises(error):
        _claude(server, max_retries=0).complete("s", "t", strict_schema(Mark))


def test_openai_compatible_server(server):
    server.body = {"model": "qwen", "choices": [{"message": {"content": GOOD}, "finish_reason": "stop"}]}
    provider = OpenAICompatibleProvider("qwen", "test-key", 500, server.url)
    result = LLMAdapter(provider).ask("system", "Тимур", Mark, HIDE)
    assert (result.data.topic, result.model) == ("roots", "qwen")
    assert server.headers["Authorization"] == "Bearer test-key"
    assert [m["content"] for m in server.seen["messages"]] == ["system", "Student 1"]
    assert server.seen["response_format"]["json_schema"]["strict"] is True


@pytest.mark.parametrize(("status", "error"), [(401, LLMConfigError), (400, LLMConfigError)])
def test_openai_compatible_rejected_request(server, status, error):
    server.status = status
    with pytest.raises(error, match=str(status)):
        OpenAICompatibleProvider("qwen", "", 500, server.url).complete("s", "t", {})


def test_openai_compatible_cut_answer_and_no_server(server):
    server.body = {"choices": [{"message": {"content": "{"}, "finish_reason": "length"}]}
    with pytest.raises(BadAnswer, match="length"):
        OpenAICompatibleProvider("qwen", "", 500, server.url).complete("s", "t", {})
    session = SimpleNamespace(post=lambda *a, **k: (_ for _ in ()).throw(__import__("requests").ConnectionError()))
    with pytest.raises(LLMUnavailable):
        OpenAICompatibleProvider("qwen", "", 500, "http://x", session=session).complete("s", "t", {})


def test_api_key_is_not_logged(monkeypatch, caplog):
    monkeypatch.setattr(adapter, "MAX_ATTEMPTS", 1)
    with pytest.raises(LLMAnswerError):
        LLMAdapter(FakeProvider("{}")).ask("s", "Тимур", Mark, HIDE)
    assert "Тимур" not in caplog.text
