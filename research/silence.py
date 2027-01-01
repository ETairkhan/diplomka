from __future__ import annotations

import argparse
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from denoise_wer import MODELS, clean  # noqa: E402

from ml import asr  # noqa: E402
from ml.denoise import write_wav  # noqa: E402
from ml.preprocessing import SAMPLE_RATE, prepare  # noqa: E402

MARGIN_MS = 500
LEVEL = 0.005


def scenes(speech: np.ndarray, noise: np.ndarray) -> dict[str, tuple[np.ndarray, list[tuple[int, int]]]]:
    def quiet(seconds: int, kind: str) -> np.ndarray:
        size = seconds * SAMPLE_RATE
        if kind == "silence":
            return np.zeros(size, dtype=np.float32)
        part = np.resize(noise, size)
        return part / max(float(np.sqrt((part**2).mean())), 1e-9) * LEVEL

    result = {}
    for kind in ("silence", "room noise"):
        result[f"60 s of {kind} only"] = (quiet(60, kind), [(0, 60_000)])
        for seconds in (15, 60):
            gap = quiet(seconds, kind)
            start = len(speech) * 1000 // SAMPLE_RATE
            sound = np.concatenate([speech, gap, speech, gap])
            second = 2 * start + seconds * 1000
            empty = [(start, start + seconds * 1000), (second, second + seconds * 1000)]
            result[f"speech, {seconds} s of {kind}, speech"] = (sound, empty)
    return result


def invented(segments: list[dict], empty: list[tuple[int, int]]) -> list[str]:
    return [
        w["text"] for s in segments for w in s["words"]
        if any(a + MARGIN_MS <= w["start_ms"] and w["end_ms"] <= b for a, b in empty)
    ]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Words that Whisper invents in long silence (SR-56)")
    parser.add_argument("speech", type=Path)
    parser.add_argument("noise", type=Path)
    parser.add_argument("--seconds", type=int, default=12, help="length of the speech taken from the recording")
    parser.add_argument("--languages", nargs="+", choices=asr.LANGUAGES, default=["en", "ru", "mixed"])
    parser.add_argument("--models", nargs="+", choices=MODELS, default=["none"])
    args = parser.parse_args(argv)
    print("| Sound | Language | Noise reduction | Words | Words in silence |\n| :-- | :-- | :-- | --: | --: |")
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder)
        speech = asr.read_wav(prepare(args.speech, tmp / "speech.wav"))[: args.seconds * SAMPLE_RATE]
        noise = asr.read_wav(prepare(args.noise, tmp / "noise.wav"))
        for name, (sound, empty) in scenes(speech, noise).items():
            samples = asr.read_wav(prepare(write_wav(tmp / "scene.wav", sound), tmp / "prepared.wav"))
            for model in args.models:
                wav = write_wav(tmp / "result.wav", clean(model, samples)[0])
                for language in args.languages:
                    segments = asr.transcribe(wav, language=language)["segments"]
                    words = invented(segments, empty)
                    total = sum(len(s["words"]) for s in segments)
                    print(f"| {name} | {language} | {model} | {total} | {len(words)} |", flush=True)
                    if words:
                        print(f"{name} {language} {model}: {' '.join(words)}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
