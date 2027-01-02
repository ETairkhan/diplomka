import copy
import json
from pathlib import Path

import pytest

from ml.contracts import parse_task
from ml.llm.adapter import LLMAdapter, LLMAnswerError, Reply
from ml.reports import ReportError, write_reports

EXAMPLE = Path(__file__).resolve().parents[2] / "docs" / "contracts" / "examples" / "write_reports.json"
TASK = json.loads(EXAMPLE.read_text(encoding="utf-8"))
FIRST, SECOND = (t["topic_id"] for t in TASK["topics"])
TEACHER = {"text": "T1 усвоена, T2 стоит повторить."}
PARENT = {"text": "Student 1 хорошо решает уравнения."}
STUDENT = {
    "title": "Roots", "summary": "You worked on T1.",
    "topics": [{"topic": "T2", "advice": "The sum is -b/a."}, {"topic": "T1", "advice": "Check the sign of D."}],
}


class FakeProvider:
    def __init__(self, *answers):
        self.answers, self.requests = list(answers), []

    def complete(self, system, text, schema):
        self.requests.append((system, text))
        return Reply(json.dumps(self.answers.pop(0), ensure_ascii=False), "fake-1")


def run(task, *answers):
    provider = FakeProvider(*answers)
    return write_reports(parse_task(json.dumps(task)), LLMAdapter(provider)), provider


def changed(**fields):
    return {**copy.deepcopy(TASK), **fields}


def test_three_readers_get_their_reports():
    result, provider = run(TASK, TEACHER, STUDENT, PARENT)
    assert result.payload.teacher == "«Discriminant» усвоена, «Vieta's formulas» стоит повторить."
    assert result.payload.student.summary == "You worked on «Discriminant»."
    assert [(str(t.topic_id), t.advice) for t in result.payload.student.topics] == [
        (FIRST, "Check the sign of D."), (SECOND, "The sum is -b/a.")]
    assert result.payload.parent == PARENT["text"] and result.model == "fake-1"
    languages = ["Russian" if "Write in Russian" in system else "English" for system, _ in provider.requests]
    assert languages == ["Russian", "English", "Russian"]


def test_student_without_a_parent():
    languages = {"teacher": "ru", "student": "ru", "parent": None}
    result, provider = run(changed(reader_languages=languages), TEACHER, STUDENT)
    assert result.payload.parent is None and len(provider.requests) == 2


def test_topic_that_was_not_assessed_has_no_advice():
    task = changed(topics=TASK["topics"][:1])
    result, provider = run(task, TEACHER, {**STUDENT, "topics": STUDENT["topics"][1:]}, PARENT)
    assert [str(t.topic_id) for t in result.payload.student.topics] == [FIRST]
    assert json.loads(provider.requests[0][1])["topics"][1]["colour"] is None


def test_lesson_without_assessed_topics():
    result, provider = run(changed(topics=[], lesson_index=0), TEACHER, {**STUDENT, "topics": []}, PARENT)
    assert result.payload.student.topics == []
    assert json.loads(provider.requests[0][1])["lesson_index"] is None


@pytest.mark.parametrize(("change", "message"), [
    ({"topics": STUDENT["topics"][:1]}, "each once"),
    ({"topics": [*STUDENT["topics"], {"topic": "T3", "advice": "Repeat."}]}, "each once"),
    ({"summary": "Student 1 worked well."}, "speak to the student directly"),
    ({"topics": [STUDENT["topics"][0], {"topic": "T1", "advice": "a" * 201}]}, "at most 200"),
    ({"summary": "..."}, "summary is empty"),
    ({"topics": [STUDENT["topics"][0], {"topic": "T1", "advice": "..."}]}, "advice is empty"),
])
def test_wrong_student_report_is_asked_again(change, message):
    result, provider = run(TASK, TEACHER, {**STUDENT, **change}, STUDENT, PARENT)
    assert message in provider.requests[2][1]
    assert len(result.payload.student.topics) == 2


def test_placeholder_instead_of_a_report_is_asked_again():
    result, provider = run(TASK, {"text": "..."}, TEACHER, STUDENT, {"text": "..."}, PARENT)
    assert result.payload.teacher.startswith("«Discriminant»") and result.payload.parent == PARENT["text"]
    assert "too short" in provider.requests[1][1] and "too short" in provider.requests[4][1]


def test_report_that_stays_wrong_is_an_error():
    wrong = {**STUDENT, "topics": []}
    with pytest.raises(LLMAnswerError):
        run(TASK, TEACHER, wrong, wrong, wrong)


def test_contacts_are_hidden():
    task = changed()
    task["analysis"]["summary"] = "Write to teacher@mail.kz"
    _, provider = run(task, TEACHER, STUDENT, PARENT)
    assert all("teacher@mail.kz" not in text for _, text in provider.requests)


def test_analysis_that_does_not_fit_the_task():
    with pytest.raises(ReportError, match="wrong format"):
        run(changed(analysis={}))
    task = changed()
    task["analysis"]["topics"].pop()
    with pytest.raises(ReportError, match="all topics"):
        run(task)
