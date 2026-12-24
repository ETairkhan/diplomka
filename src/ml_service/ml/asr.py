"""Stage 2. Speech recognition with faster-whisper (FR-6.1).

Gives segments with word time codes for English, Russian and mixed lessons.
In a mixed lesson every segment is decoded in its own language (ml/language.py, ADR-003).

Command line (stage 0 + stage 2 on one file):

    cd src/ml_service
    python -m ml.asr lesson.mp4 --language auto --out transcript.json

Settings come from the environment, so the worker and the CLI behave the same:

    ASR_MODEL         large-v3 (default), turbo, small, tiny, ...
    ASR_DEVICE        auto (default), cuda or cpu
    ASR_COMPUTE_TYPE  float16 on cuda, int8 on cpu by default
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import time
from functools import lru_cache
from pathlib import Path

from ml.language import SPOKEN, language_groups, main_language
from ml.preprocessing import SAMPLE_RATE, prepare

LANGUAGES = ("en", "ru", "mixed", "auto")
DEFAULT_MODEL = "large-v3"


def settings() -> dict:
    device = os.getenv("ASR_DEVICE", "auto")
    if device == "auto":
        device = "cuda" if _cuda_available() else "cpu"
    compute_type = os.getenv("ASR_COMPUTE_TYPE") or ("float16" if device == "cuda" else "int8")
    return {"model": os.getenv("ASR_MODEL", DEFAULT_MODEL), "device": device, "compute_type": compute_type}


def _cuda_available() -> bool:
    try:
        import ctranslate2

        return ctranslate2.get_cuda_device_count() > 0
    except Exception:
        return False


@lru_cache(maxsize=2)
def load_model(name: str, device: str, compute_type: str):
    from faster_whisper import WhisperModel

    return WhisperModel(name, device=device, compute_type=compute_type)


def decode_options(language: str) -> dict:
    """faster-whisper options that do not depend on the length of the audio.

    en / ru fix the language, auto detects it once for the file. A mixed lesson is decoded
    part by part with en or ru, see `_transcribe_mixed`.
    """
    if language not in ("en", "ru", "auto"):
        raise ValueError(f"language must be en, ru or auto, got {language!r}")
    return {
        "language": None if language == "auto" else language,
        "word_timestamps": True,
        "beam_size": 5,
        "condition_on_previous_text": False,
    }


def _ms(seconds: float) -> int:
    return max(0, int(round(seconds * 1000)))


def to_segments(raw_segments, language: str | None = None, offset: float = 0.0) -> list[dict]:
    """Turn faster-whisper segments into plain dicts with time codes in milliseconds.

    The word fields are the same as `Word` in ml/contracts.py. `offset` is the start of the decoded
    part in the lesson, in seconds. `language` is en, ru or None for any other language.
    """
    language = language if language in SPOKEN else None
    segments = []
    for seg in raw_segments:
        words = [
            {
                "text": w.word.strip(),
                "start_ms": _ms(offset + w.start),
                "end_ms": max(_ms(offset + w.start), _ms(offset + w.end)),
                "probability": round(min(1.0, max(0.0, float(w.probability))), 4),
            }
            for w in (seg.words or [])
            if w.word.strip()
        ]
        text = seg.text.strip()
        if not text:
            continue
        segments.append({
            "start_ms": _ms(offset + seg.start), "end_ms": _ms(offset + seg.end),
            "language": language, "text": text, "words": words,
        })
    return segments


def read_wav(path):
    """Read the mono 16 kHz 16-bit WAV written by stage 0 as float32 samples.

    faster-whisper gets samples instead of a path, so the decoding does not depend on PyAV.
    """
    import wave

    import numpy as np

    with wave.open(str(path), "rb") as f:
        if f.getnchannels() != 1 or f.getframerate() != SAMPLE_RATE or f.getsampwidth() != 2:
            raise ValueError(
                f"{path} must be mono {SAMPLE_RATE} Hz 16-bit PCM; run stage 0 (ml.preprocessing.prepare) first"
            )
        frames = f.readframes(f.getnframes())
    return np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0


def _transcribe_mixed(whisper, samples) -> tuple[list[dict], str | None]:
    """Decode every part of a mixed lesson with its own language. Returns segments and the main language."""
    groups = language_groups(whisper, samples)
    segments = []
    for g in groups:
        raw, _ = whisper.transcribe(samples[g["start"]:g["end"]], **decode_options(g["language"]))
        segments += to_segments(raw, g["language"], offset=g["start"] / SAMPLE_RATE)
    return segments, main_language(groups)


def transcribe(audio_path, language: str = "auto", model: str | None = None, model_obj=None) -> dict:
    """Recognise a prepared WAV (mono 16 kHz). Returns language, duration and segments with words."""
    if language not in LANGUAGES:
        raise ValueError(f"language must be one of {LANGUAGES}, got {language!r}")
    cfg = settings()
    if model:
        cfg["model"] = model
    whisper = model_obj or load_model(cfg["model"], cfg["device"], cfg["compute_type"])
    samples = read_wav(audio_path)
    started = time.perf_counter()
    if language == "mixed":
        segments, detected = _transcribe_mixed(whisper, samples)
    else:
        raw, info = whisper.transcribe(samples, vad_filter=True, **decode_options(language))
        segments, detected = to_segments(raw, info.language), info.language   # the model runs here
    return {
        "language": detected if language == "auto" else language,
        "detected_language": detected,
        "duration_ms": _ms(len(samples) / SAMPLE_RATE),
        "model": f"faster-whisper {cfg['model']}",
        "device": cfg["device"],
        "processing_seconds": round(time.perf_counter() - started, 1),
        "segments": segments,
    }


def transcribe_file(path, language: str = "auto", model: str | None = None) -> dict:
    """Stage 0 + stage 2 for any audio or video file."""
    with tempfile.TemporaryDirectory() as tmp:
        wav = prepare(path, Path(tmp) / "audio.wav")
        return transcribe(wav, language=language, model=model)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m ml.asr", description="Stage 0 + stage 2: file -> JSON segments with words"
    )
    parser.add_argument("file", help="audio or video file")
    parser.add_argument("--language", choices=LANGUAGES, default="auto")
    parser.add_argument("--model", help=f"Whisper model (default: $ASR_MODEL or {DEFAULT_MODEL})")
    parser.add_argument("--out", help="write JSON here instead of stdout")
    args = parser.parse_args(argv)

    result = transcribe_file(args.file, language=args.language, model=args.model)
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
        print(f"{len(result['segments'])} segments -> {args.out}", file=sys.stderr)
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
