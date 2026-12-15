import json
import os
import shutil
from pathlib import Path
from types import SimpleNamespace

import pytest

from ml import asr
from ml.contracts import Word
from ml.preprocessing import PreparationError, prepare

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "audio" / "tts_en_short.wav"
needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")


def fake_word(text, start, end, p=0.9):
    return SimpleNamespace(word=text, start=start, end=end, probability=p)


class FakeModel:
    def __init__(self):
        self.options = None

    def transcribe(self, path, **options):
        self.options = options
        seg = SimpleNamespace(
            start=0.0, end=1.2, text=" Hello class.",
            words=[fake_word(" Hello", 0.0, 0.5), fake_word(" class.", 0.5, 1.2, 1.0000001)],
        )
        empty = SimpleNamespace(start=1.2, end=1.5, text=" ", words=[])
        return iter([seg, empty]), SimpleNamespace(language="en", duration=1.5)


def test_language_options():
    assert asr.decode_options("ru") == {"language": "ru"}
    assert asr.decode_options("auto") == {"language": None, "multilingual": False}
    assert asr.decode_options("mixed") == {"language": None, "multilingual": True}
    with pytest.raises(ValueError):
        asr.decode_options("kk")


def test_transcribe_returns_word_time_codes_in_ms():
    model = FakeModel()
    out = asr.transcribe("lesson.wav", language="en", model_obj=model)
    assert model.options["word_timestamps"] is True
    assert out["duration_ms"] == 1500
    assert len(out["segments"]) == 1                      # the empty segment is dropped
    seg = out["segments"][0]
    assert (seg["start_ms"], seg["end_ms"], seg["text"]) == (0, 1200, "Hello class.")
    assert [w["text"] for w in seg["words"]] == ["Hello", "class."]
    for w in seg["words"]:
        Word(**w)                                         # same shape as the queue contract


def test_auto_language_reports_the_detected_one():
    out = asr.transcribe("lesson.wav", language="auto", model_obj=FakeModel())
    assert out["language"] == "en"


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
