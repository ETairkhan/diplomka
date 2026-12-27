import json

from ml.llm.adapter import LLMAdapter, Reply
from ml.materials import Part
from ml.topics import main, split_requests, suggest_topics

PARTS = [Part(1, "page", "Дискриминант"), Part(3, "page", "Теорема Виета. teacher@mail.kz")]


class FakeProvider:
    def __init__(self, *answers):
        self.answers, self.requests = list(answers), []

    def complete(self, system, text, schema):
        self.requests.append((system, text))
        return Reply(json.dumps({"topics": self.answers.pop(0)}), "fake-1")


def topic(title, *parts):
    return {"title": title, "description": "Что надо знать.", "parts": list(parts)}


def test_topics_have_a_source_and_fit_the_contract():
    provider = FakeProvider([topic("Дискриминант", 1), topic("Теорема Виета", 3, 1)])
    result = suggest_topics(PARTS, LLMAdapter(provider), "ru")
    assert [t.parts for t in result.topics] == [[1], [1, 3]]
    payload = result.payload()
    assert payload.topics[1].description == "Что надо знать."
    assert payload.topics[1].location == "Страницы: 1, 3"
    system, text = provider.requests[0]
    assert "[part 3]" in text and "teacher@mail.kz" not in text
    assert "in Russian" in system and "{language}" not in system


def test_unknown_part_and_repeated_title_are_asked_again():
    provider = FakeProvider([topic("А тема", 2)], [topic("А тема", 1), topic("а тема", 3)], [topic("А тема", 1)])
    result = suggest_topics(PARTS, LLMAdapter(provider), "ru")
    assert len(result.topics) == 1
    assert "do not exist: [2]" in provider.requests[1][1] and "repeated" in provider.requests[2][1]


def test_long_material_is_sent_in_several_requests(monkeypatch):
    parts = [Part(i, "page", "x" * 40) for i in range(1, 6)]
    assert [[p.number for p in r] for r in split_requests(parts, 100)] == [[1, 2], [3, 4], [5]]
    monkeypatch.setattr("ml.topics.split_requests", lambda p: split_requests(p, 100))
    provider = FakeProvider([topic("Roots", 1)], [topic("roots", 3), topic("Vieta", 4)], [topic("Graph", 5)])
    result = suggest_topics(parts, LLMAdapter(provider), "en")
    assert [(t.title, t.parts) for t in result.topics] == [("Roots", [1, 3]), ("Vieta", [4]), ("Graph", [5])]


def test_command_line(tmp_path, capsys, monkeypatch):
    (tmp_path / "a.txt").write_text("Теорема Виета", encoding="utf-8")
    assert main([str(tmp_path / "a.txt"), "--text"]) == 0
    assert "--- section 1\nТеорема Виета" in capsys.readouterr().out
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    assert main([str(tmp_path / "a.txt")]) == 1
    assert "LLM_PROVIDER" in capsys.readouterr().err
