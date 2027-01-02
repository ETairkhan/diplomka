"""What the ML service does with one task from the queue (architecture.md, sections 4 and 5).

`Pipeline.run(task)` runs the stages and gives every `status` and `result` to `emit`. It knows nothing about
RabbitMQ, see ml/worker.py.

- A stage gets up to 3 attempts, then the status `failed` with a reason (NFR-2.3). Errors that a repeat can not
  fix, for example a scan instead of a text, fail at once.
- The output of the long stages is saved as a checkpoint. When the task comes again, finished stages are
  not repeated (NFR-2.2). A checkpoint made from another recording, model or topics is not used.
- Logs have ids and types of errors, never names or texts of a lesson.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import tempfile
import time
import traceback
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid5

from ml import analysis, asr, denoise, diarization, reports, topics
from ml.contracts import (
    AnalysisPayload,
    ExtractTopics,
    ProcessLesson,
    ReportsPayload,
    Result,
    Stage,
    StageState,
    Status,
    TranscriptPayload,
    WriteReports,
)
from ml.llm.adapter import LLMAdapter, LLMAnswerError, LLMConfigError, LLMUnavailable
from ml.materials import MaterialError, read_material
from ml.preprocessing import PreparationError, prepare
from ml.storage import MissingFile, Storage

log = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
RETRY_SECONDS = (5, 60)            # before the 2nd and the 3rd attempt


class TaskError(ValueError):
    """The task itself can not be done. The message is shown to the user."""


# LLMAnswerError: the adapter has already asked 3 times
FINAL_ERRORS = (
    TaskError, MissingFile, MaterialError, PreparationError, reports.ReportError, LLMConfigError, LLMAnswerError)


class StageFailed(Exception):
    """The stage has used all attempts and the status `failed` is sent."""


def reason(error: Exception) -> str:
    """Text for the status. Other errors, for example of Pydantic, may quote the lesson: only their type is given."""
    if isinstance(error, (*FINAL_ERRORS, LLMUnavailable, RuntimeError, OSError)):
        return (str(error).strip() or type(error).__name__)[:300]
    return type(error).__name__


def _place(error: Exception) -> str:
    frames = traceback.extract_tb(error.__traceback__)
    return " < ".join(f"{Path(f.filename).name}:{f.lineno}" for f in reversed(frames[-3:]))


def fingerprint(*inputs) -> str:
    return hashlib.sha256(json.dumps(inputs, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


class Pipeline:
    def __init__(
        self, storage: Storage, emit: Callable[[Status | Result], None], adapter: LLMAdapter | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ):
        self.storage, self.emit, self.sleep = storage, emit, sleep
        self._adapter = adapter

    def adapter(self) -> LLMAdapter:
        """Made at the first use: wrong LLM settings must not stop the recognition of speech."""
        self._adapter = self._adapter or LLMAdapter()
        return self._adapter

    def run(self, task: ExtractTopics | ProcessLesson | WriteReports) -> bool:
        """True when everything is done, False when a stage failed (its status is already sent)."""
        steps = {"extract_topics": self.extract_topics, "process_lesson": self.process_lesson,
                 "write_reports": self.write_reports}
        try:
            steps[task.type](task)
        except StageFailed:
            return False
        return True

    # ---------- Messages ----------

    def _header(self, task, *name) -> dict:
        """Common fields of an event.

        The id depends only on the task and the event. After a lost connection the same event gets the same id, so
        the API can ignore the copy. `created_at` of the task is a part of it, because the API uses the lesson id
        as `message_id`: a restarted lesson must not repeat the ids of the first run.
        """
        seed = "/".join([task.created_at.isoformat(), *map(str, name)])
        ids = {"lesson_id": task.lesson_id}
        if task.type == "extract_topics":
            ids["material_id"] = task.material_id
        return {"message_id": uuid5(task.message_id, seed), "created_at": datetime.now(UTC), **ids}

    def status(self, task, stage: Stage, state: StageState, attempt: int = 1, error: str | None = None) -> None:
        header = self._header(task, "status", stage.value, state.value, attempt)
        self.emit(Status(**header, stage=stage, state=state, attempt=attempt, error=error))

    def result(self, task, payload, model_version: str, prompt_version: str | None = None) -> None:
        header = self._header(task, "result", payload.kind)
        self.emit(Result(**header, payload=payload, model_version=model_version, prompt_version=prompt_version))

    # ---------- One stage ----------

    def stage(self, task, stage: Stage, work: Callable[[], object]):
        for attempt in range(1, MAX_ATTEMPTS + 1):
            self.status(task, stage, StageState.processing, attempt)
            started = time.monotonic()
            try:
                output = work()
            except Exception as e:
                log.warning("%s %s: attempt %d failed: %s at %s", task.message_id, stage.value, attempt,
                            type(e).__name__, _place(e))
                if isinstance(e, FINAL_ERRORS) or attempt == MAX_ATTEMPTS:
                    self.status(task, stage, StageState.failed, attempt, reason(e))
                    raise StageFailed(stage.value) from e
                self.status(task, stage, StageState.retrying, attempt + 1, reason(e))
                self.sleep(RETRY_SECONDS[attempt - 1])
            else:
                self.status(task, stage, StageState.completed, attempt)
                log.info("%s %s: done in %.0f s", task.message_id, stage.value, time.monotonic() - started)
                return output

    def saved(self, task, stage: Stage, inputs: str, work: Callable[[], dict]) -> Callable[[], dict]:
        """`work` that uses the checkpoint of the stage when its inputs are the same."""
        key = f"checkpoints/{task.lesson_id}/{stage.value}.json"

        def run() -> dict:
            checkpoint = self.storage.read_json(key)
            if checkpoint and checkpoint.get("inputs") == inputs:
                log.info("%s %s: the checkpoint is used", task.message_id, stage.value)
                return checkpoint["output"]
            output = work()
            self.storage.write_json(key, {"inputs": inputs, "output": output})
            return output

        return run

    # ---------- Tasks ----------

    def extract_topics(self, task: ExtractTopics) -> None:
        def read():
            with tempfile.TemporaryDirectory() as tmp:
                name = "material" + Path(task.file_name).suffix.lower()
                return read_material(self.storage.download(self.storage.materials, task.object_key, Path(tmp) / name))

        parts = self.stage(task, Stage.material_extraction, read)
        found = self.stage(
            task, Stage.topic_generation,
            lambda: topics.suggest_topics(parts, self.adapter(), task.teaching_language),
        )
        self.result(task, found.payload(), found.model, topics.PROMPT_VERSION)

    def process_lesson(self, task: ProcessLesson) -> None:
        settings = asr.settings()
        cleaner = denoise.MODEL if task.denoise else None
        source = fingerprint(
            task.audio_object_key, task.language, settings["model"], asr.decode_options("auto"), cleaner)

        with tempfile.TemporaryDirectory() as tmp:
            def sound() -> Path:
                original = self.storage.download(self.storage.audio, task.audio_object_key, Path(tmp) / "original")
                wav = prepare(original, Path(tmp) / "audio.wav")
                original.unlink()                                   # a video can take 2 GB
                return wav

            def separate() -> dict:
                turns = diarization.speaker_turns(wav)
                embed = diarization.voice_embedder(asr.read_wav(wav))
                return diarization.build_transcript(recognised, turns, embed=embed)[0]

            wav = self.stage(task, Stage.audio_preparation, sound)
            if task.denoise:
                prepared = wav
                wav = self.stage(
                    task, Stage.denoise_vad, lambda: denoise.denoise(prepared, Path(tmp) / "clean.wav"))
            recognised = self.stage(task, Stage.transcription, self.saved(
                task, Stage.transcription, source, lambda: asr.transcribe(wav, language=task.language)))
            speakers = fingerprint(source, diarization.PIPELINE, diarization.EMBEDDING_MODEL)
            transcript = self.stage(
                task, Stage.diarization, self.saved(task, Stage.diarization, speakers, separate))
        if task.speakers:
            transcript = diarization.with_roles(transcript, {s.label: s.role for s in task.speakers})
        payload = TranscriptPayload(**transcript)
        self.result(task, payload, f"{recognised['model']} + {diarization.PIPELINE}")

        def analyse() -> dict:
            if not task.confirmed_topics:
                raise TaskError("the subject has no confirmed topics")
            if not transcript["segments"]:
                raise TaskError("no speech was found in the recording")
            found = analysis.analyse(
                transcript, lesson_topics, people, self.adapter(), self.materials(task), language)
            return {"analysis": found.data, "model": found.model}

        lesson_topics = [t.model_dump(mode="json") for t in task.confirmed_topics]
        people = [p.model_dump() for p in task.participants]
        language = os.getenv("ANALYSIS_LANGUAGE") or "ru"           # of the texts for the teacher
        files = [m.model_dump() for m in task.materials]
        inputs = fingerprint(transcript, lesson_topics, people, files, language, analysis.PROMPT_VERSION,
                             os.getenv("LLM_PROVIDER"), os.getenv("LLM_MODEL"))
        found = self.stage(task, Stage.analysis, self.saved(task, Stage.analysis, inputs, analyse))
        self.result(task, AnalysisPayload(analysis=found["analysis"]), found["model"], analysis.PROMPT_VERSION)

    def materials(self, task: ProcessLesson) -> list:
        """[(file name, parts)] of the subject.

        A file that can not be used is left out: the list may hold one that is still being checked for topics, for
        example a scan, and it must not stop the lesson. A storage that does not answer is an error of the stage.
        """
        found = []
        with tempfile.TemporaryDirectory() as tmp:
            for number, material in enumerate(task.materials):
                path = Path(tmp) / f"{number}{Path(material.file_name).suffix.lower()}"
                try:
                    self.storage.download(self.storage.materials, material.object_key, path)
                    found.append((material.file_name, read_material(path)))
                except (MaterialError, MissingFile) as e:
                    log.warning("%s: material %d of %d is not used: %s", task.message_id, number + 1,
                                len(task.materials), type(e).__name__)
        return found

    def write_reports(self, task: WriteReports) -> None:
        def write() -> dict:
            written = reports.write_reports(task, self.adapter())
            return {"reports": written.payload.model_dump(mode="json"), "model": written.model}

        content = task.model_dump(mode="json", include={"analysis", "lesson_index", "topics", "reader_languages"})
        inputs = fingerprint(content, reports.PROMPT_VERSION, os.getenv("LLM_PROVIDER"), os.getenv("LLM_MODEL"))
        found = self.stage(
            task, Stage.report_generation, self.saved(task, Stage.report_generation, inputs, write))
        self.result(task, ReportsPayload(**found["reports"]), found["model"], reports.PROMPT_VERSION)
