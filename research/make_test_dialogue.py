"""Make a synthetic one-to-one lesson with two different voices (macOS only), for testing stage 3.

    python research/make_test_dialogue.py research/data/dialogue_en.wav

Teacher: Samantha, student: Daniel (built-in macOS voices). There is no real person in the recording,
so it is safe to use. The files go to research/data/, which Git ignores: the audio, the text, the exact times
of the replies (.rttm) and manifest-synthetic.json for evaluate.py.
"""
from __future__ import annotations

import array
import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from der import write_rttm

GAP_SECONDS = 0.5
RATE = 16000
QUIET = 200                    # of 32768: `say` adds silence before and after the words

LINES = [
    ("T", "Good morning. Today we will talk about quadratic equations. What is a quadratic equation?"),
    ("S", "It is an equation where the highest power of the unknown is two."),
    ("T", "Correct. What is the general form of it?"),
    ("S", "A x squared plus b x plus c equals zero."),
    ("T", "Good. How do we find the discriminant?"),
    ("S", "The discriminant is b squared minus four a c."),
    ("T", "Right. And what does it tell us about the roots?"),
    ("S", "If it is positive there are two roots. If it is zero there is one root."),
    ("T", "What happens when the discriminant is negative?"),
    ("S", "Then there are no real roots."),
    ("T", "Well done. Let us try an example. Solve x squared minus five x plus six equals zero."),
    ("S", "The discriminant is twenty five minus twenty four, so it is one. The roots are two and three."),
    ("T", "Excellent. That is all for today. See you next week."),
    ("S", "Thank you. See you."),
]
VOICES = {"T": "Samantha", "S": "Daniel"}


def to_pcm(text: str, voice: str, tmp: Path, name: str) -> bytes:
    aiff, wav = tmp / f"{name}.aiff", tmp / f"{name}.wav"
    subprocess.run(["say", "-v", voice, "-o", str(aiff), text], check=True)
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-i", str(aiff), "-ac", "1", "-ar", str(RATE), str(wav)], check=True
    )
    with wave.open(str(wav), "rb") as f:
        return f.readframes(f.getnframes())


def speech_borders(pcm: bytes) -> tuple[int, int]:
    """First and last sample of speech."""
    loud = [i for i, x in enumerate(array.array("h", pcm)) if abs(x) > QUIET]
    return loud[0], loud[-1] + 1


def main(argv=None) -> int:
    out = Path(argv[0] if argv else "research/data/dialogue_en.wav")
    out.parent.mkdir(parents=True, exist_ok=True)
    silence = b"\x00\x00" * int(GAP_SECONDS * RATE)
    with tempfile.TemporaryDirectory() as t, wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        turns, position = [], 0
        for i, (who, text) in enumerate(LINES):
            pcm = to_pcm(text, VOICES[who], Path(t), str(i))
            first, last = speech_borders(pcm)
            turns.append({"speaker": who, "start_ms": (position + first) * 1000 // RATE,
                          "end_ms": (position + last) * 1000 // RATE})
            w.writeframes(pcm + silence)
            position += len(pcm + silence) // 2
    text_file, rttm = out.with_suffix(".txt"), out.with_suffix(".rttm")
    text_file.write_text(" ".join(text for _, text in LINES) + "\n", encoding="utf-8")
    write_rttm(rttm, turns, out.stem)
    item = {"id": "synthetic-en", "language": "en", "audio": str(out.resolve()),
            "reference": str(text_file.resolve()), "rttm": str(rttm.resolve())}
    (out.parent / "manifest-synthetic.json").write_text(json.dumps([item], indent=2) + "\n", encoding="utf-8")
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
