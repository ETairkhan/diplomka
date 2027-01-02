import json
import uuid

import pytest

from ml import asr, denoise, diarization
from ml.contracts import parse_event, parse_task
from ml.llm.adapter import LLMAdapter, LLMUnavailable, Reply
from ml.pipeline import Pipeline
from ml.storage import MissingFile
from ml.worker import MAX_DELIVERIES, handle

LESSON, TOPIC, MATERIAL = (str(uuid.UUID(int=i)) for i in (1, 2, 3))
BASE = {"schema_version": "1.2", "created_at": "2026-12-27T10:00:00Z"}
TASK = {
    **BASE, "type": "process_lesson", "message_id": LESSON, "lesson_id": LESSON, "audio_object_key": "lessons/1.mp4",
    "language": "ru", "materials": [], "confirmed_topics": [{"topic_id": TOPIC, "title": "Корни"}],
    "participants": [{"name": "Алия Нурланова", "label": "Teacher"}, {"name": "Тимур Садыков", "label": "Student 1"}],
    "denoise": False,
}
EXTRACT = {
    **BASE, "type": "extract_topics", "message_id": MATERIAL, "lesson_id": None, "material_id": MATERIAL,
    "subject_id": TOPIC, "object_key": "m/a.txt", "file_name": "Корни.TXT", "teaching_language": "ru",
}
WORDS = [("Сколько", 0), ("корней?", 500), ("Два.", 3000)]
SPOKEN = {
    "language": "ru", "duration_ms": 4000, "model": "faster-whisper tiny", "segments": [
        {"start_ms": 0, "end_ms": 4000, "language": "ru", "text": "Сколько корней? Два.",
         "words": [{"text": t, "start_ms": s, "end_ms": s + 400, "probability": 0.9} for t, s in WORDS]}],
}
TURNS = [{"speaker": "A", "start_ms": 0, "end_ms": 2000}, {"speaker": "B", "start_ms": 2900, "end_ms": 4000}]
ANALYSIS = {
    "topics": [{"topic": "T1", "discussed": True, "status": "learned",
                "fragments": [{"first_line": 1, "last_line": 2}],
                "evidence": [{"line": 2, "kind": "correct", "quote": "Два", "comment": "Верно.",
                              "material_part": None}],
                "repeated_explanations": 0, "reason": "Ответил."}],
    "outside_material": [], "summary": "Итог.", "recommendations": ["Дальше."],
}


class Memory:
    materials, audio = "materials", "audio"

    def __init__(self, files=()):
        self.files, self.saved = dict(files), {}

    def download(self, bucket, key, path):
        if key not in self.files:
            raise MissingFile("the uploaded file is not in the storage")
        path.write_bytes(self.files[key])
        return path

    def read_json(self, key):
        return json.loads(self.saved[key]) if key in self.saved else None

    def write_json(self, key, data):
        self.saved[key] = json.dumps(data)


class Model:
    def __init__(self, *answers):
        self.answers, self.requests = list(answers), []

    def complete(self, system, text, schema):
        self.requests.append(text)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return Reply(json.dumps(answer), "fake-1")


@pytest.fixture
def speech(monkeypatch):
    """Stages 0, 2 and 3 without models. Returns how many times each one ran."""
    calls = {"prepare": 0, "denoise": 0, "transcribe": 0, "turns": 0}

    def count(name, value):
        def fake(*args, **kwargs):
            calls[name] += 1
            if isinstance(value, Exception):
                raise value
            return value
        return fake

    monkeypatch.setattr("ml.pipeline.prepare", count("prepare", "audio.wav"))
    monkeypatch.setattr(denoise, "denoise", count("denoise", "clean.wav"))
    monkeypatch.setattr(asr, "transcribe", count("transcribe", SPOKEN))
    monkeypatch.setattr(asr, "read_wav", lambda path: None)
    monkeypatch.setattr(diarization, "speaker_turns", count("turns", TURNS))
    monkeypatch.setattr(diarization, "voice_embedder", lambda samples: None)
    calls["set"] = lambda name, value: monkeypatch.setattr(asr, "transcribe", count(name, value))
    return calls


def run(task, storage, *answers):
    events, waits = [], []
    model = Model(*answers)
    pipeline = Pipeline(storage, lambda e: events.append(parse_event(e.model_dump_json())), LLMAdapter(model),
                        waits.append)
    pipeline.run(parse_task(json.dumps(task)))
    short = [(e.stage, e.state, e.attempt) if e.type == "status" else e.payload.kind for e in events]
    return events, short, waits, model


def lesson_storage():
    return Memory({"lessons/1.mp4": b"video"})


def test_lesson_from_recording_to_analysis(speech):
    events, short, _, model = run(TASK, lesson_storage(), ANALYSIS)
    stages = ["audio_preparation", "transcription", "diarization"]
    done = [(s, state, 1) for s in stages for state in ("processing", "completed")]
    assert short == [*done, "transcript", ("analysis", "processing", 1), ("analysis", "completed", 1), "analysis"]
    assert all(str(e.lesson_id) == LESSON for e in events)
    assert events[6].model_version == f"faster-whisper tiny + {diarization.PIPELINE}"
    assert events[-1].payload.analysis["topics"][0]["topic_id"] == TOPIC
    assert events[-1].model_version == "fake-1" and events[-1].prompt_version.startswith("analysis")
    assert "Teacher" in model.requests[0]


def material(key, name):
    return {"object_key": key, "file_name": name}


def test_analysis_reads_the_materials_of_the_subject(speech):
    storage = Memory({"lessons/1.mp4": b"video", "m/a": "Корней всегда два.".encode()})
    task = {**TASK, "materials": [material("m/a", "Корни.TXT")]}
    cited = json.loads(json.dumps(ANALYSIS))
    cited["topics"][0]["evidence"][0]["material_part"] = "1.1"
    events, _, _, model = run(task, storage, cited)
    assert "[part 1.1] Корни.TXT, section 1" in model.requests[0] and "Корней всегда два." in model.requests[0]
    evidence = events[-1].payload.analysis["topics"][0]["evidence"][0]
    assert evidence["material"] == {"file": "Корни.TXT", "place": "section 1"}

    storage.files["m/b"] = b"new"
    changed = {**task, "materials": [material("m/b", "new.txt")]}
    _, _, _, model = run(changed, storage, ANALYSIS)
    assert "new.txt" in model.requests[0] and speech["transcribe"] == 1       # only the analysis is repeated


def test_material_that_can_not_be_used_is_left_out(speech, caplog):
    storage = Memory({"lessons/1.mp4": b"video", "m/scan": b" ", "m/a": "Корней два.".encode()})
    task = {**TASK, "materials": [
        material("m/gone", "gone.pdf"), material("m/scan", "scan.txt"), material("m/a", "a.txt")]}
    events, short, _, model = run(task, storage, ANALYSIS)
    assert short[-1] == "analysis" and "[part 1.1] a.txt" in model.requests[0]
    assert caplog.text.count("is not used") == 2 and "scan.txt" not in caplog.text


def test_storage_error_of_a_material_is_retried(speech):
    class Flaky(Memory):
        failures = 1

        def download(self, bucket, key, path):
            if bucket == self.materials and self.failures:
                self.failures -= 1
                raise OSError("no connection")
            return super().download(bucket, key, path)

    storage = Flaky({"lessons/1.mp4": b"video", "m/a": "Корней два.".encode()})
    _, short, waits, model = run({**TASK, "materials": [material("m/a", "a.txt")]}, storage, ANALYSIS)
    assert ("analysis", "retrying", 2) in short and short[-1] == "analysis" and waits == [5]
    assert "Корней два." in model.requests[0]


def test_finished_stages_are_not_repeated(speech):
    storage = lesson_storage()
    first, *_ = run(TASK, storage, *[LLMUnavailable("LLM is unavailable: 503")] * 3)
    assert (first[-1].stage, first[-1].state, first[-1].error) == ("analysis", "failed", "LLM is unavailable: 503")
    again = {**TASK, "created_at": "2026-12-27T11:00:00Z"}                    # the button "Restart"
    second, short, _, _ = run(again, storage, ANALYSIS)
    assert short[-1] == "analysis" and speech["transcribe"] == 1 and speech["turns"] == 1
    assert not {e.message_id for e in first} & {e.message_id for e in second}
    third, _, _, model = run(again, storage)
    assert [e.message_id for e in third] == [e.message_id for e in second]    # a copy can be recognised
    assert model.requests == []


def test_checkpoint_of_other_inputs_is_not_used(speech):
    storage = lesson_storage()
    run(TASK, storage, ANALYSIS)
    run({**TASK, "language": "mixed"}, storage, ANALYSIS)
    assert speech["transcribe"] == 2


def test_noise_reduction_is_a_stage_of_its_own(speech, monkeypatch):
    heard = []
    monkeypatch.setattr(asr, "transcribe", lambda wav, language: heard.append(wav) or SPOKEN)
    _, short, _, _ = run({**TASK, "denoise": True}, lesson_storage(), ANALYSIS)
    assert short[2:4] == [("denoise_vad", "processing", 1), ("denoise_vad", "completed", 1)]
    assert short[-1] == "analysis" and heard == ["clean.wav"] and speech["denoise"] == 1


def test_noise_reduction_can_be_switched_off(speech, monkeypatch):
    heard = []
    monkeypatch.setattr(asr, "transcribe", lambda wav, language: heard.append(wav) or SPOKEN)
    _, short, _, _ = run(TASK, lesson_storage(), ANALYSIS)
    assert "denoise_vad" not in {s[0] for s in short if isinstance(s, tuple)}
    assert heard == ["audio.wav"] and speech["denoise"] == 0


def test_switching_noise_reduction_repeats_the_recognition(speech):
    storage = lesson_storage()
    run(TASK, storage, ANALYSIS)
    run({**TASK, "denoise": True}, storage, ANALYSIS)
    assert speech["transcribe"] == 2 and speech["turns"] == 2


def test_stage_is_repeated_three_times(speech):
    speech["set"]("transcribe", RuntimeError("CUDA out of memory"))
    events, short, waits, _ = run(TASK, lesson_storage())
    assert short[2:] == [
        ("transcription", "processing", 1), ("transcription", "retrying", 2), ("transcription", "processing", 2),
        ("transcription", "retrying", 3), ("transcription", "processing", 3), ("transcription", "failed", 3)]
    assert events[-1].error == "CUDA out of memory" and waits == [5, 60]


def test_unknown_error_does_not_quote_the_lesson(speech, caplog):
    speech["set"]("transcribe", KeyError("Тимур сказал: не знаю"))
    events, *_ = run(TASK, lesson_storage())
    assert events[-1].error == "KeyError"
    assert "Тимур" not in caplog.text and "test_pipeline.py" in caplog.text


def test_errors_that_a_repeat_can_not_fix(speech):
    events, short, waits, _ = run(TASK, Memory())
    assert short == [("audio_preparation", "processing", 1), ("audio_preparation", "failed", 1)] and waits == []
    assert "not in the storage" in events[-1].error
    events, short, _, _ = run({**TASK, "confirmed_topics": []}, lesson_storage())
    assert "transcript" in short and "no confirmed topics" in events[-1].error


def test_topics_of_a_material():
    answer = {"topics": [{"title": "Корни", "description": "Сколько их.", "parts": [1]}]}
    events, short, _, _ = run(EXTRACT, Memory({"m/a.txt": "Корни уравнения".encode()}), answer)
    assert short[-1] == "topics" and short[1] == ("material_extraction", "completed", 1)
    assert events[-1].payload.topics[0].location == "Разделы: 1"
    assert str(events[-1].material_id) == MATERIAL and events[-1].lesson_id is None
    events, *_ = run(EXTRACT, Memory({"m/a.txt": b" "}))
    assert events[-1].state == "failed" and "no text" in events[-1].error


REPORTS = {
    **BASE, "type": "write_reports", "message_id": LESSON, "lesson_id": LESSON, "lesson_index": 100,
    "analysis": {
        "topics": [{"topic_id": TOPIC, "title": "Корни", "reason": "Ответил.", "repeated_explanations": 0,
                    "evidence": []}],
        "outside_material": [], "summary": "Итог.", "recommendations": ["Дальше."],
    },
    "topics": [{"topic_id": TOPIC, "index": 100, "colour": "green"}],
    "reader_languages": {"teacher": "ru", "student": "ru", "parent": None},
}
WRITTEN = [
    {"text": "Тема «Корни» усвоена, можно идти дальше."},
    {"title": "Корни", "summary": "Говорили о корнях.", "topics": [{"topic": "T1", "advice": "Реши ещё два."}]},
]


def test_reports_of_a_lesson():
    storage = Memory()
    events, short, _, _ = run(REPORTS, storage, *WRITTEN)
    assert short == [("report_generation", "processing", 1), ("report_generation", "completed", 1), "reports"]
    assert events[-1].payload.student.topics[0].advice == "Реши ещё два." and events[-1].payload.parent is None
    assert events[-1].model_version == "fake-1" and events[-1].prompt_version.startswith("reports")
    again, _, _, model = run(REPORTS, storage)
    assert model.requests == [] and again[-1].payload == events[-1].payload
    changed = {**REPORTS, "lesson_index": 50, "topics": [{"topic_id": TOPIC, "index": 50, "colour": "yellow"}]}
    _, short, _, model = run(changed, storage, *WRITTEN)
    assert short[-1] == "reports" and len(model.requests) == 2


def test_reports_need_the_analysis():
    events, short, waits, _ = run({**REPORTS, "analysis": {}}, Memory())
    assert short[-1] == ("report_generation", "failed", 1) and waits == []
    assert "wrong format" in events[-1].error


def test_wrong_message_gets_a_failed_status(caplog):
    events = []
    wrong = {**TASK, "schema_version": "9", "participants": []}
    handle(json.dumps(wrong).encode(), False, Memory(), events.append)
    assert events[0].state == "failed" and str(events[0].lesson_id) == LESSON
    handle(b"not json", False, Memory(), events.append)
    handle(b"[1]", False, Memory(), events.append)
    assert len(events) == 1 and "Садыков" not in caplog.text


def test_task_that_kills_the_worker_is_given_up():
    class Killed(BaseException):
        pass

    class Deadly:
        def __init__(self, *args):
            pass

        def run(self, task):
            raise Killed

    storage, events, body = Memory(), [], json.dumps(TASK).encode()
    for delivery in range(MAX_DELIVERIES):
        with pytest.raises(Killed):
            handle(body, delivery > 0, storage, events.append, Deadly)
    handle(body, True, storage, events.append, Deadly)
    assert "interrupted 5 times" in events[0].error
    restarted = json.dumps({**TASK, "created_at": "2026-12-28T10:00:00Z"}).encode()
    with pytest.raises(Killed):                                               # a restart by the teacher counts anew
        handle(restarted, True, storage, events.append, Deadly)


def test_roles_corrected_by_the_teacher(speech):
    storage = lesson_storage()
    events, _, _, _ = run(TASK, storage, ANALYSIS)
    found = {s.label: s.role for s in events[6].payload.speakers}
    swapped = {label: "student" if role == "teacher" else "teacher" for label, role in found.items()}
    speakers = [{"label": label, "role": role} for label, role in swapped.items()]
    other = {**ANALYSIS, "topics": [{**ANALYSIS["topics"][0], "status": "not_assessed", "evidence": []}]}
    events, _, _, model = run({**TASK, "created_at": "2026-12-27T11:00:00Z", "speakers": speakers}, storage, other)
    assert {s.label: s.role for s in events[6].payload.speakers} == swapped
    assert len(model.requests) == 1 and speech["transcribe"] == speech["turns"] == 1   # only the analysis is repeated

    unknown = [{"label": "SOMEBODY", "role": "teacher"}]
    events, _, _, _ = run({**TASK, "speakers": unknown}, storage, ANALYSIS)
    assert {s.label: s.role for s in events[6].payload.speakers} == found
