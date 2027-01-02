import json
from pathlib import Path

import jsonschema
import pytest
from pydantic import ValidationError

from ml.contracts import MESSAGES, json_schema, parse_event, parse_task

ROOT = Path(__file__).resolve().parents[2]
CONTRACTS = ROOT / "docs" / "contracts"
EXAMPLES = sorted((CONTRACTS / "examples").glob("*.json"))
TASKS = {"extract_topics", "process_lesson", "write_reports"}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def schema_for(message):
    return load(CONTRACTS / f"{message['type']}.schema.json")


def test_every_message_has_an_example():
    covered = {load(p)["type"] for p in EXAMPLES}
    assert covered == set(MESSAGES)


@pytest.mark.parametrize("name", sorted(MESSAGES))
def test_committed_schema_is_up_to_date(name):
    # If this fails, run: cd src/ml_service && python -m ml.contracts ../../docs/contracts
    assert load(CONTRACTS / f"{name}.schema.json") == json_schema(name)


@pytest.mark.parametrize("path", EXAMPLES, ids=lambda p: p.name)
def test_example_matches_json_schema(path):
    message = load(path)
    jsonschema.Draft202012Validator(schema_for(message)).validate(message)


@pytest.mark.parametrize("path", EXAMPLES, ids=lambda p: p.name)
def test_example_parses_with_pydantic(path):
    raw = path.read_text(encoding="utf-8")
    parsed = parse_task(raw) if load(path)["type"] in TASKS else parse_event(raw)
    assert parsed.type == load(path)["type"]


@pytest.mark.parametrize("path", EXAMPLES, ids=lambda p: p.name)
def test_every_message_carries_lesson_id(path):
    assert "lesson_id" in load(path)


def test_process_lesson_carries_subject_material_references():
    message = parse_task((CONTRACTS / "examples" / "process_lesson.json").read_text(encoding="utf-8"))
    assert message.materials[0].object_key == "subjects/math/materials/algebra.pdf"
    assert message.materials[0].file_name == "Algebra.pdf"


def test_topic_result_carries_material_location():
    message = parse_event((CONTRACTS / "examples" / "result_topics.json").read_text(encoding="utf-8"))
    assert message.payload.topics[0].location == "Pages: 4, 5"


def test_student_report_has_advice_for_every_topic():
    task = load(CONTRACTS / "examples" / "write_reports.json")
    message = load(CONTRACTS / "examples" / "result_reports.json")
    student = parse_event(json.dumps(message)).payload.student
    assert [str(t.topic_id) for t in student.topics] == [t["topic_id"] for t in task["topics"]]
    message["payload"]["student"] = "We talked about roots."
    with pytest.raises(ValidationError):
        parse_event(json.dumps(message))
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(message, schema_for(message))


def test_unknown_field_is_rejected():
    message = load(CONTRACTS / "examples" / "process_lesson.json")
    message["unexpected"] = 1
    with pytest.raises(ValidationError):
        parse_task(json.dumps(message))
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(message, schema_for(message))


def test_failed_status_needs_a_reason():
    message = load(CONTRACTS / "examples" / "status_failed.json")
    message["error"] = None
    with pytest.raises(ValidationError):
        parse_event(json.dumps(message))


def test_status_needs_lesson_or_material():
    message = load(CONTRACTS / "examples" / "status.json")
    message["lesson_id"] = None
    with pytest.raises(ValidationError):
        parse_event(json.dumps(message))


def test_unknown_stage_is_rejected():
    message = load(CONTRACTS / "examples" / "status.json")
    message["stage"] = "translation"
    with pytest.raises(ValidationError):
        parse_event(json.dumps(message))
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(message, schema_for(message))
