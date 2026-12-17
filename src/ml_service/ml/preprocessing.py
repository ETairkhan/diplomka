"""Stage 0. Preparation (FR-4.4, FR-5.1).

ffmpeg takes the audio out of a video, converts it to mono 16 kHz and levels the volume.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

SAMPLE_RATE = 16000


class PreparationError(RuntimeError):
    pass


def ffmpeg_command(src, dst):
    # Extract audio, convert to mono 16 kHz and normalize loudness (FR-5).
    return [
        "ffmpeg", "-y", "-i", str(src),
        "-vn", "-ac", "1", "-ar", str(SAMPLE_RATE),
        "-af", "loudnorm",
        str(dst),
    ]


def _require_ffmpeg():
    if shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None:
        raise PreparationError("ffmpeg and ffprobe must be installed and on PATH")


def duration_seconds(path) -> float:
    _require_ffmpeg()
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        capture_output=True, text=True,
    )
    if out.returncode != 0:
        raise PreparationError(f"ffprobe can not read {path}: {out.stderr.strip()}")
    return float(json.loads(out.stdout)["format"]["duration"])


def has_audio(path) -> bool:
    _require_ffmpeg()
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a",
         "-show_entries", "stream=index", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True,
    )
    return out.returncode == 0 and out.stdout.strip() != ""


def prepare(src, dst) -> Path:
    """Write a mono 16 kHz WAV with levelled volume to `dst` and return its path."""
    src, dst = Path(src), Path(dst)
    if not src.is_file():
        raise PreparationError(f"file not found: {src}")
    if not has_audio(src):
        raise PreparationError(f"{src.name} has no audio track")
    dst.parent.mkdir(parents=True, exist_ok=True)
    out = subprocess.run(ffmpeg_command(src, dst), capture_output=True, text=True)
    if out.returncode != 0:
        tail = "\n".join(out.stderr.strip().splitlines()[-3:])
        raise PreparationError(f"ffmpeg failed on {src.name}: {tail}")
    return dst
