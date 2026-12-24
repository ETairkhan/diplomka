"""Spike for risk R01: how faster-whisper handles a lesson that switches English and Russian.

Builds a synthetic 6-sentence sample with espeak-ng (3 English, 3 Russian sentences),
then compares three ways of choosing the language:
  1. auto:  language detected once (faster-whisper default)
  2. mixed: multilingual=True (detection per 30-second window)
  3. per-segment: language detected separately for every VAD segment (ADR-003)

The numbers in docs/poc were measured before SR-39. Since then `mixed` in ml/asr.py itself detects the language per
segment, so a new run of mode 2 gives the result of mode 3.

Synthetic speech only checks the mechanism. Accuracy is measured on real recordings (task D5).

Usage (from src/ml_service, espeak-ng and ffmpeg installed):
    pip install jiwer
    python -m spikes.mixed_language_spike --model base --out ../../docs/poc/spike-results.json
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import tempfile
from pathlib import Path

import jiwer

from ml import asr
from ml.preprocessing import SAMPLE_RATE, prepare

LINES = [
    ("en", "en-us", "Today we will solve quadratic equations using the discriminant."),
    ("ru", "ru", "Дискриминант равен b в квадрате минус четыре a c."),
    ("en", "en-gb", "If the discriminant is negative, there are no real roots."),
    ("ru", "ru", "Если дискриминант больше нуля, у уравнения два корня."),
    ("en", "en-us", "Can you find the roots of x squared minus five x plus six?"),
    ("ru", "ru", "Корни равны двум и трём, потому что их произведение шесть."),
]


def norm(text: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", "", text.lower()).split())


def build_sample(tmp: Path) -> Path:
    parts = []
    for i, (_, voice, text) in enumerate(LINES):
        wav = tmp / f"u{i}.wav"
        subprocess.run(["espeak-ng", "-v", voice, "-s", "150", "-w", str(wav), text], check=True)
        parts.append(wav)
    joined = tmp / "mixed.wav"
    inputs = sum((["-i", str(p)] for p in parts), [])
    flt = "".join(f"[{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", flt, str(joined)], check=True)
    return prepare(joined, tmp / "mixed16.wav")


def wer(ref: str, hyp: str) -> float:
    return round(100 * jiwer.wer(ref, hyp or "x"), 1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="base")
    ap.add_argument("--out")
    args = ap.parse_args()
    ref = " ".join(norm(t) for _, _, t in LINES)
    results = {"model": args.model, "modes": {}}
    with tempfile.TemporaryDirectory() as d:
        wav = build_sample(Path(d))
        for mode in ("auto", "mixed"):
            r = asr.transcribe(wav, language=mode, model=args.model)
            hyp = " ".join(norm(s["text"]) for s in r["segments"])
            results["modes"][mode] = {
                "detected": r["detected_language"],
                "wer": wer(ref, hyp),
                "text": [s["text"] for s in r["segments"]],
            }
        # per-segment detection on the VAD segments found in auto mode
        model = asr.load_model(args.model, "cpu", "int8")
        audio = asr.read_wav(wav)
        starts = [s["start_ms"] for s in r["segments"]] + [len(audio) * 1000 // SAMPLE_RATE]
        out = []
        for a, b in zip(starts[:-1], starts[1:], strict=True):
            segs, info = model.transcribe(audio[a * 16:b * 16], language=None, beam_size=5, vad_filter=True)
            out.append((info.language, " ".join(s.text.strip() for s in segs)))
        hyp_en = " ".join(norm(t) for lg, t in out if lg == "en")
        ref_en = " ".join(norm(t) for lg, _, t in LINES if lg == "en")
        results["modes"]["per_segment"] = {
            "segments": out,
            "wer": wer(ref, " ".join(norm(t) for _, t in out)),
            "wer_en": wer(ref_en, hyp_en),
        }
    text = json.dumps(results, ensure_ascii=False, indent=2)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
