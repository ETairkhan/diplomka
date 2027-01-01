import json
import shutil
import wave
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from ml import asr, language
from ml.contracts import Word
from ml.denoise import write_wav
from ml.preprocessing import PreparationError, prepare

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "audio" / "tts_en_short.wav"
needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")


def fake_word(text, start, end, p=0.9):
    return SimpleNamespace(word=text, start=start, end=end, probability=p)


class FakeModel:
    def __init__(self):
        self.options = None

    def transcribe(self, samples, **options):
        self.options = options
        seg = SimpleNamespace(
            start=0.0, end=1.2, text=" Hello class.",
            words=[fake_word(" Hello", 0.0, 0.5), fake_word(" class.", 0.5, 1.2, 1.0000001)],
        )
        empty = SimpleNamespace(start=1.2, end=1.5, text=" ", words=[])
        return iter([seg, empty]), SimpleNamespace(language="en")


@pytest.fixture
def lesson(tmp_path):
    """1.5 s of silence; the fake model does not listen to it."""
    path = tmp_path / "lesson.wav"
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(16000)
        f.writeframes(b"\0\0" * 24000)
    return path


def test_language_options():
    assert asr.decode_options("ru")["language"] == "ru"
    assert asr.decode_options("auto")["language"] is None
    for wrong in ("kk", "mixed"):                         # mixed is decoded part by part, not in one call
        with pytest.raises(ValueError):
            asr.decode_options(wrong)


def test_unknown_lesson_language_is_rejected(lesson):
    with pytest.raises(ValueError):
        asr.transcribe(lesson, language="kk", model_obj=FakeModel())


def test_transcribe_returns_word_time_codes_in_ms(lesson):
    model = FakeModel()
    out = asr.transcribe(lesson, language="en", model_obj=model)
    assert model.options["word_timestamps"] is True
    assert out["duration_ms"] == 1500
    assert len(out["segments"]) == 1                      # the empty segment is dropped
    seg = out["segments"][0]
    assert (seg["start_ms"], seg["end_ms"], seg["text"]) == (0, 1200, "Hello class.")
    assert seg["language"] == "en"
    assert [w["text"] for w in seg["words"]] == ["Hello", "class."]
    for w in seg["words"]:
        Word(**w)                                         # same shape as the queue contract


def test_auto_language_reports_the_detected_one(lesson):
    out = asr.transcribe(lesson, language="auto", model_obj=FakeModel())
    assert out["language"] == "en"


def test_segment_in_another_language_has_no_code():
    seg = SimpleNamespace(start=0.0, end=1.0, text="Сәлем", words=[fake_word("Сәлем", 0.0, 1.0)])
    assert asr.to_segments([seg], "kk")[0]["language"] is None


class BilingualModel:
    """The value of the samples tells the language: 1 is English, 2 is Russian, 0 is unclear."""

    TEXT = {"en": "Yes.", "ru": "Да."}

    def __init__(self):
        self.calls = []

    def detect_language(self, samples):
        p = {1: [("en", 0.9), ("ru", 0.05)], 2: [("ru", 0.95), ("en", 0.02)], 0: [("de", 0.5), ("en", 0.3)]}
        probabilities = p[int(samples[0])]
        return probabilities[0][0], probabilities[0][1], probabilities

    def transcribe(self, samples, **options):
        code = options["language"]
        self.calls.append((code, len(samples)))
        seg = SimpleNamespace(start=0.1, end=0.5, text=self.TEXT[code], words=[fake_word(self.TEXT[code], 0.1, 0.5)])
        return iter([seg]), SimpleNamespace(language=code)


def test_mixed_lesson_is_decoded_part_by_part(lesson, monkeypatch):
    second = 16000
    samples = np.concatenate([np.full(2 * second, v, dtype=np.float32) for v in (2, 2, 1, 2)])
    pieces = [{"start": i * 2 * second, "end": (i * 2 + 2) * second} for i in range(4)]
    monkeypatch.setattr(asr, "read_wav", lambda path: samples)
    monkeypatch.setattr(language, "speech_pieces", lambda s: pieces)
    model = BilingualModel()

    out = asr.transcribe(lesson, language="mixed", model_obj=model)

    assert model.calls == [("ru", 4 * second), ("en", 2 * second), ("ru", 2 * second)]
    assert [(s["language"], s["text"], s["start_ms"]) for s in out["segments"]] == [
        ("ru", "Да.", 100), ("en", "Yes.", 4100), ("ru", "Да.", 6100),
    ]
    assert out["segments"][1]["words"][0]["start_ms"] == 4100        # word time codes are moved too
    assert (out["language"], out["detected_language"], out["duration_ms"]) == ("mixed", "ru", 8000)


def test_mixed_lesson_without_speech_is_empty(lesson, monkeypatch):
    monkeypatch.setattr(language, "speech_pieces", lambda s: [])
    out = asr.transcribe(lesson, language="mixed", model_obj=BilingualModel())
    assert out["segments"] == [] and out["detected_language"] is None


@needs_ffmpeg
def test_prepare_makes_mono_16khz(tmp_path):
    from ml.preprocessing import duration_seconds

    dst = prepare(FIXTURE, tmp_path / "out.wav")
    assert dst.exists() and duration_seconds(dst) > 1


@needs_ffmpeg
def test_prepare_rejects_missing_file(tmp_path):
    with pytest.raises(PreparationError):
        prepare(tmp_path / "missing.mp4", tmp_path / "out.wav")


@needs_ffmpeg
def test_cli_with_tiny_model_on_cpu(tmp_path, monkeypatch, capsys):
    """Real faster-whisper run: model `tiny` on CPU (downloads ~75 MB once)."""
    pytest.importorskip("faster_whisper")
    monkeypatch.setenv("ASR_DEVICE", "cpu")
    asr.load_model.cache_clear()
    out_file = tmp_path / "t.json"
    assert asr.main([str(FIXTURE), "--language", "en", "--model", "tiny", "--out", str(out_file)]) == 0
    result = json.loads(out_file.read_text())
    words = [w for s in result["segments"] for w in s["words"]]
    assert result["model"] == "faster-whisper tiny"
    assert words, "no words recognised"
    assert all(0 <= w["start_ms"] <= w["end_ms"] <= result["duration_ms"] + 500 for w in words)
    text = " ".join(s["text"] for s in result["segments"]).lower()
    assert "quadratic" in text or "equation" in text


@needs_ffmpeg
def test_mixed_mode_with_tiny_model_on_cpu(monkeypatch):
    """The whole path with the real VAD and the real model: English speech stays English."""
    pytest.importorskip("faster_whisper")
    monkeypatch.setenv("ASR_DEVICE", "cpu")
    out = asr.transcribe_file(FIXTURE, language="mixed", model="tiny")
    assert out["segments"] and {s["language"] for s in out["segments"]} == {"en"}


@needs_ffmpeg
@pytest.mark.parametrize("mode", ["en", "mixed"])
def test_long_silence_gives_no_text(mode, tmp_path, monkeypatch):
    pytest.importorskip("faster_whisper")
    monkeypatch.setenv("ASR_DEVICE", "cpu")
    speech = asr.read_wav(prepare(FIXTURE, tmp_path / "speech.wav"))
    hiss = np.random.default_rng(56).normal(0, 0.001, 20 * asr.SAMPLE_RATE).astype(np.float32)
    recording = write_wav(tmp_path / "lesson.wav", np.concatenate([speech, hiss, speech, hiss]))
    words = [w for s in asr.transcribe_file(recording, mode, "tiny")["segments"] for w in s["words"]]
    end, again = len(speech) / 16, (len(speech) + len(hiss)) / 16
    assert words
    assert not [w for w in words if end + 500 < w["start_ms"] < again - 500 or w["start_ms"] > again + end + 500]
    only_hiss = write_wav(tmp_path / "hiss.wav", hiss)
    assert asr.transcribe_file(only_hiss, mode, "tiny")["segments"] == []
