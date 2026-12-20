"""Stages 0, 2 and 3 on one file: "speaker - time - text" transcript.

    cd src/ml_service
    python -m ml.transcript lesson.mp4 --language mixed --out transcript.json

Needs HF_TOKEN for pyannote (see ml/diarization.py).
"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

from ml import asr, diarization
from ml.contracts import TranscriptPayload
from ml.preprocessing import prepare


def run(path, language: str = "auto", model: str | None = None) -> tuple[dict, dict]:
    with tempfile.TemporaryDirectory() as tmp:
        wav = prepare(path, Path(tmp) / "audio.wav")
        recognised = asr.transcribe(wav, language=language, model=model)
        turns = diarization.speaker_turns(wav)
        embed = diarization.voice_embedder(asr.read_wav(wav))
        transcript, scores = diarization.build_transcript(recognised, turns, embed=embed)
    TranscriptPayload(**transcript)                       # the queue contract must accept it
    return transcript, {"asr_model": recognised["model"], "teacher_scores": scores}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="python -m ml.transcript", description="file -> speaker / time / text")
    parser.add_argument("file")
    parser.add_argument("--language", choices=asr.LANGUAGES, default="auto")
    parser.add_argument("--model", help="Whisper model (default: $ASR_MODEL or large-v3)")
    parser.add_argument("--out", help="write the transcript JSON here")
    args = parser.parse_args(argv)

    transcript, info = run(args.file, language=args.language, model=args.model)
    print(diarization.format_transcript(transcript))
    print(json.dumps(info, ensure_ascii=False), file=sys.stderr)
    if args.out:
        Path(args.out).write_text(json.dumps(transcript, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
