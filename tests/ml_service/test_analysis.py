import copy
import json

import pytest

from ml.analysis import analyse, choose_parts, format_analysis, main, render_transcript, speaker_labels
from ml.llm.adapter import LLMAdapter, LLMAnswerError, Reply
from ml.materials import Part


def seg(speaker, start, end, text):
    return {"speaker": speaker, "start_ms": start, "end_ms": end, "language": "ru", "text": text, "words": []}


TRANSCRIPT = {
    "kind": "transcript", "language": "ru", "duration_ms": 90000,
    "speakers": [{"label": "SPEAKER_00", "role": "student"}, {"label": "SPEAKER_01", "role": "teacher"}],
    "segments": [
        seg("SPEAKER_01", 0, 5000, "Тимур, когда у уравнения два корня?"),
        seg("SPEAKER_00", 12000, 15000, "Когда дискриминант больше нуля."),
        seg("SPEAKER_01", 61000, 65000, "Чему равна сумма корней?"),
        seg("SPEAKER_00", 66000, 69000, "Не знаю, Алия Маратовна."),
    ],
    "pauses": [{"after_segment": 0, "start_ms": 5000, "end_ms": 12000}],
}
TOPICS = [{"topic_id": "id-1", "title": "Дискриминант"}, {"topic_id": "id-2", "title": "Теорема Виета"}]
PEOPLE = [{"name": "Алия Маратовна", "label": "Teacher"}, {"name": "Timur Sadykov", "label": "Student 1"}]
MATERIALS = [("algebra.pdf", [Part(1, "page", "D > 0: два корня."), Part(2, "page", "Сумма корней равна -b/a.")])]

GOOD = {
    "topics": [
        {"topic": "T2", "discussed": True, "fragments": [{"first_line": 3, "last_line": 4}], "repeated_explanations": 0,
         "evidence": [{"line": 4, "kind": "no_answer", "quote": "Не знаю", "comment": "Сумма равна -b/a.",
                       "material_part": "1.2"}],
         "reason": "Ученик не ответил.", "status": "not_learned"},
        {"topic": "T1", "discussed": True, "fragments": [{"first_line": 1, "last_line": 2}], "repeated_explanations": 0,
         "evidence": [{"line": 2, "kind": "correct", "quote": "дискриминант больше нуля", "comment": "Верно.",
                       "material_part": "1.1"}],
         "reason": "Ответил сам.", "status": "learned"},
    ],
    "outside_material": [{"fragment": {"first_line": 1, "last_line": 1}, "title": "Графики", "comment": "-"}],
    "summary": "Повторили корни.", "recommendations": ["Повторить теорему Виета."],
}


class FakeProvider:
    def __init__(self, *answers):
        self.answers, self.requests = list(answers), []

    def complete(self, system, text, schema):
        self.requests.append((system, text))
        return Reply(json.dumps(self.answers.pop(0), ensure_ascii=False), "fake-1")


def run(*answers):
    provider = FakeProvider(*answers)
    return analyse(TRANSCRIPT, TOPICS, PEOPLE, LLMAdapter(provider), MATERIALS), provider


def test_lines_become_time_codes_and_places():
    result, _ = run(GOOD)
    first, second = result.data["topics"]
    assert (first["topic_id"], first["status"]) == ("id-1", "learned")
    assert first["fragments"] == [{"start_ms": 0, "end_ms": 15000}]
    assert first["evidence"][0]["start_ms"] == 12000
    assert second["evidence"][0]["material"] == {"file": "algebra.pdf", "place": "page 2"}
    assert result.data["outside_material"][0]["end_ms"] == 5000
    assert result.payload().kind == "analysis"
    assert "Теорема Виета: not_learned" in format_analysis(result.data)


def test_request_has_no_names():
    _, provider = run(GOOD)
    system, text = provider.requests[0]
    assert "[1] 00:00 Teacher: Student 1, когда" in text
    assert "(silence 7 s before the answer)" in text
    assert "[part 1.2] algebra.pdf, page 2" in text
    assert "Тимур" not in text and "Алия" not in text and "Маратовна" not in text
    assert "in Russian" in system


def broken(change):
    answer = copy.deepcopy(GOOD)
    change(answer)
    return answer


@pytest.mark.parametrize(("change", "message"), [
    (lambda a: a["topics"].pop(), "each once"),
    (lambda a: a["topics"][0].update(topic="T1"), "each once"),
    (lambda a: a["topics"][0]["evidence"][0].update(line=9), "line 9 does not exist"),
    (lambda a: a["topics"][0]["evidence"][0].update(line=3, quote="сумма корней"), "belongs to the teacher"),
    (lambda a: a["topics"][0]["evidence"][0].update(quote="Сумма равна нулю"), "quote is not in line 4"),
    (lambda a: a["topics"][0]["evidence"][0].update(quote="..."), "quote is not in line 4"),
    (lambda a: a["topics"][0]["evidence"][0].update(material_part="7.1"), "7.1 does not exist"),
    (lambda a: a["topics"][0]["fragments"][0].update(last_line=40), "the last line is 4"),
    (lambda a: a["topics"][0].update(evidence=[]), "needs evidence"),
    (lambda a: a["topics"][0].update(status="learned"), "needs a correct answer"),
])
def test_answer_that_breaks_a_rule_is_asked_again(change, message):
    result, provider = run(broken(change), GOOD)
    assert result.attempts == 2
    assert message in provider.requests[1][1]


def test_invented_quotes_never_reach_the_report():
    bad = broken(lambda a: a["topics"][0]["evidence"][0].update(quote="Я всё понял"))
    with pytest.raises(LLMAnswerError):
        run(bad, bad, bad)


def test_topic_that_was_not_discussed():
    def change(a):
        a["topics"][0].update(discussed=False, fragments=[], evidence=[], status="not_assessed")

    result, _ = run(broken(change))
    assert result.data["topics"][1]["status"] == "not_assessed"


def test_numbers_of_topics_become_titles():
    texts = {"summary": "Тема T2 не усвоена, T9 нет.", "recommendations": ["Повторить T2."]}
    result, _ = run(broken(lambda a: a.update(texts)))
    assert result.data["summary"] == "Тема «Теорема Виета» не усвоена, T9 нет."
    assert result.data["recommendations"] == ["Повторить «Теорема Виета»."]


def test_nothing_is_outside_when_there_are_no_materials():
    def change(a):
        for t in a["topics"]:
            t["evidence"][0]["material_part"] = None

    result = analyse(TRANSCRIPT, TOPICS, PEOPLE, LLMAdapter(FakeProvider(broken(change))))
    assert result.data["outside_material"] == []


def test_long_materials_keep_the_closest_parts():
    parts = [Part(1, "page", "История древнего мира " * 10), Part(2, "page", "Дискриминанта уравнения " * 10)]
    chosen = choose_parts([("a.pdf", parts)], "T1: Дискриминант уравнений", limit=300)
    assert [number for number, _, _ in chosen] == ["1.2"]


def test_labels_come_from_roles():
    labels = speaker_labels(TRANSCRIPT, [])
    assert labels == {"SPEAKER_00": "Student 1", "SPEAKER_01": "Teacher"}
    assert render_transcript(TRANSCRIPT, labels).startswith("[1] 00:00 Teacher:")


def test_nothing_to_analyse():
    with pytest.raises(ValueError, match="topics"):
        analyse(TRANSCRIPT, [], PEOPLE, LLMAdapter(FakeProvider()))
    with pytest.raises(ValueError, match="empty"):
        analyse({**TRANSCRIPT, "segments": []}, TOPICS, PEOPLE, LLMAdapter(FakeProvider()))


def test_command_line_without_settings(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    path = tmp_path / "t.json"
    path.write_text(json.dumps(TRANSCRIPT), encoding="utf-8")
    assert main([str(path), "--topic", "Виет", "--teacher", "A B", "--student", "C D"]) == 1
    assert "LLM_PROVIDER" in capsys.readouterr().err
