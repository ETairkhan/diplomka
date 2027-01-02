"""Messages between the Backend API and the ML service (architecture.md, section 4).

The API sends tasks to the `ml.tasks` queue; the ML service sends events to `ml.events`.
These Pydantic models are the source of truth. The JSON Schema files in docs/contracts/
are generated from them:

    cd src/ml_service && python -m ml.contracts ../../docs/contracts

Enum values repeat the PostgreSQL types in src/backend/migrations/000001_initial_schema.up.sql,
so the API can save an event without converting it.

Every message carries `lesson_id` (NFR-7.5). Material messages are not tied to a lesson:
there `lesson_id` is null and `material_id` is set, as in the `processing_events` table.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, model_validator

SCHEMA_VERSION = "1.2"

TASKS_QUEUE = "ml.tasks"
EVENTS_QUEUE = "ml.events"


class Language(str, Enum):
    """`lang_code`: the language of a report or of one transcript segment."""

    en = "en"
    ru = "ru"


class LessonLanguage(str, Enum):
    """`lesson_lang`: the language spoken in the lesson."""

    en = "en"
    ru = "ru"
    mixed = "mixed"


class Stage(str, Enum):
    """`pipeline_stage`."""

    material_extraction = "material_extraction"
    topic_generation = "topic_generation"
    audio_preparation = "audio_preparation"
    denoise_vad = "denoise_vad"
    transcription = "transcription"
    diarization = "diarization"
    analysis = "analysis"
    report_generation = "report_generation"


class StageState(str, Enum):
    """`stage_state`."""

    queued = "queued"
    processing = "processing"
    completed = "completed"
    failed = "failed"
    retrying = "retrying"


class SpeakerRole(str, Enum):
    """`speaker_role`."""

    teacher = "teacher"
    student = "student"
    unknown = "unknown"


class TopicColour(str, Enum):
    """Colour status of a topic (technical specification, table 8)."""

    red = "red"
    yellow = "yellow"
    green = "green"


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", use_enum_values=True)


class _Message(_Model):
    message_id: UUID = Field(description="Unique id of this message. A repeated delivery has the same id.")
    schema_version: Literal["1.2"] = SCHEMA_VERSION
    created_at: datetime = Field(description="When the message was sent, ISO 8601 with a time zone.")


# ---------- API -> ML (queue ml.tasks) ----------


class ExtractTopics(_Message):
    """Get the text of a material and suggest topics (Flow 1)."""

    type: Literal["extract_topics"] = "extract_topics"
    lesson_id: None = Field(description="Always null: a material is not tied to a lesson.")
    material_id: UUID
    subject_id: UUID
    object_key: str = Field(min_length=1, description="Path of the file in MinIO.")
    file_name: str = Field(min_length=1, description="Original name; the extension tells the format.")
    teaching_language: Language


class ConfirmedTopic(_Model):
    topic_id: UUID
    title: str = Field(min_length=1)


class LessonMaterial(_Model):
    object_key: str = Field(min_length=1, description="Path of the subject material in MinIO.")
    file_name: str = Field(min_length=1, description="Original name of the subject material.")


class Participant(_Model):
    """A real name and the neutral label that replaces it before any LLM call (FR-7.6)."""

    name: str = Field(min_length=1)
    label: str = Field(min_length=1, examples=["Teacher", "Student 1"])


class Speaker(_Model):
    label: str = Field(min_length=1, examples=["SPEAKER_00"])
    role: SpeakerRole


class ProcessLesson(_Message):
    """Run stages 0-4 for an uploaded lesson (Flow 2)."""

    type: Literal["process_lesson"] = "process_lesson"
    lesson_id: UUID
    audio_object_key: str = Field(min_length=1, description="Path of the original recording in MinIO.")
    language: LessonLanguage
    materials: list[LessonMaterial]
    confirmed_topics: list[ConfirmedTopic]
    participants: list[Participant] = Field(min_length=1)
    denoise: bool = Field(description="False switches off stage 1 for this recording (FR-5.4).")
    speakers: list[Speaker] | None = Field(
        None, description="Roles corrected by the teacher (FR-6.4). Left out when nothing was corrected.")


class TopicScore(_Model):
    topic_id: UUID
    index: float = Field(ge=0, le=100)
    colour: TopicColour


class ReaderLanguages(_Model):
    teacher: Language
    student: Language
    parent: Language | None = Field(None, description="Null when the student has no linked parent.")


class WriteReports(_Message):
    """Write report texts after the API has calculated the index (Flow 2, step 4)."""

    type: Literal["write_reports"] = "write_reports"
    lesson_id: UUID
    analysis: dict = Field(description="The `analysis` result that the ML service sent earlier.")
    lesson_index: float = Field(ge=0, le=100)
    topics: list[TopicScore]
    reader_languages: ReaderLanguages


# ---------- ML -> API (queue ml.events) ----------


class Status(_Message):
    """Progress of one stage. Sent when a stage starts, ends, fails or is repeated (FR-4.5)."""

    type: Literal["status"] = "status"
    lesson_id: UUID | None
    material_id: UUID | None = None
    stage: Stage
    state: StageState
    attempt: int = Field(1, ge=1, le=3, description="Up to 3 attempts per stage (NFR-2.3).")
    error: str | None = Field(None, description="Reason of the failure; required when state is failed.")

    @model_validator(mode="after")
    def _check(self):
        if (self.lesson_id is None) == (self.material_id is None):
            raise ValueError("exactly one of lesson_id and material_id must be set")
        if self.state == StageState.failed.value and not self.error:
            raise ValueError("error is required when state is failed")
        return self


class SuggestedTopic(_Model):
    title: str = Field(min_length=1)
    description: str = ""
    location: str = Field(min_length=1, description="Page, slide, or section in the source material.")


class TopicsPayload(_Model):
    kind: Literal["topics"] = "topics"
    topics: list[SuggestedTopic]


class Word(_Model):
    text: str
    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)
    probability: float = Field(ge=0, le=1)


class Segment(_Model):
    speaker: str = Field(description="`label` of one of the speakers.")
    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)
    language: Language | None = Field(
        None, description="Language spoken in the segment (FR-6.1). Null when it is neither en nor ru."
    )
    text: str
    words: list[Word]


class Pause(_Model):
    """A long silence before the student answers (FR-6.6)."""

    after_segment: int = Field(ge=0, description="Index of the teacher segment the pause follows.")
    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)


class TranscriptPayload(_Model):
    kind: Literal["transcript"] = "transcript"
    language: LessonLanguage
    duration_ms: int = Field(ge=0)
    speakers: list[Speaker]
    segments: list[Segment]
    pauses: list[Pause] = []


class AnalysisPayload(_Model):
    kind: Literal["analysis"] = "analysis"
    analysis: dict = Field(description="LLM answer already checked against its own schema (FR-7.5).")


class TopicAdvice(_Model):
    topic_id: UUID
    advice: str = Field(min_length=1)


class StudentReport(_Model):
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    topics: list[TopicAdvice]


class ReportsPayload(_Model):
    kind: Literal["reports"] = "reports"
    teacher: str
    student: StudentReport
    parent: str | None = None


Payload = Annotated[
    TopicsPayload | TranscriptPayload | AnalysisPayload | ReportsPayload,
    Field(discriminator="kind"),
]


class Result(_Message):
    """Output of a finished step: topics, transcript, analysis or report texts."""

    type: Literal["result"] = "result"
    lesson_id: UUID | None
    material_id: UUID | None = None
    payload: Payload
    model_version: str = Field(min_length=1, examples=["faster-whisper large-v3"])
    prompt_version: str | None = Field(None, description="Set when an LLM prompt was used (FR-15.3).")

    @model_validator(mode="after")
    def _check(self):
        if (self.lesson_id is None) == (self.material_id is None):
            raise ValueError("exactly one of lesson_id and material_id must be set")
        if (self.payload.kind == "topics") != (self.material_id is not None):
            raise ValueError("topics belong to a material; other results belong to a lesson")
        return self


TaskMessage = Annotated[ExtractTopics | ProcessLesson | WriteReports, Field(discriminator="type")]
EventMessage = Annotated[Status | Result, Field(discriminator="type")]

MESSAGES: dict[str, type[_Message]] = {
    "extract_topics": ExtractTopics,
    "process_lesson": ProcessLesson,
    "write_reports": WriteReports,
    "status": Status,
    "result": Result,
}

_tasks = TypeAdapter(TaskMessage)
_events = TypeAdapter(EventMessage)


def parse_task(raw: bytes | str) -> ExtractTopics | ProcessLesson | WriteReports:
    """Parse a message body from `ml.tasks`. Raises pydantic.ValidationError on a bad message."""
    return _tasks.validate_json(raw)


def parse_event(raw: bytes | str) -> Status | Result:
    """Parse a message body from `ml.events`."""
    return _events.validate_json(raw)


def json_schema(name: str) -> dict:
    schema = MESSAGES[name].model_json_schema()
    schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": f"https://github.com/ETairkhan/diplomka/docs/contracts/{name}.schema.json",
        **schema,
    }
    return schema


def write_schemas(folder: Path) -> list[Path]:
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for name in MESSAGES:
        path = folder / f"{name}.schema.json"
        path.write_text(json.dumps(json_schema(name), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        paths.append(path)
    return paths


if __name__ == "__main__":
    for p in write_schemas(Path(sys.argv[1] if len(sys.argv) > 1 else "docs/contracts")):
        print(p)
