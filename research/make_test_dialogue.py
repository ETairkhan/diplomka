"""Make a synthetic one-to-one lesson with two different voices (macOS only), for testing stage 3.

    python research/make_test_dialogue.py research/data/dialogue_en.wav

Teacher: Samantha, student: Daniel (built-in macOS voices). There is no real person in the recording,
so it is safe to use. The file goes to research/data/, which Git ignores.
"""
from __future__ import annotations

import subprocess
import sys
import tempfile
import wave
from pathlib import Path

GAP_SECONDS = 0.5
RATE = 16000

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


def main(argv=None) -> int:
    out = Path(argv[0] if argv else "research/data/dialogue_en.wav")
    out.parent.mkdir(parents=True, exist_ok=True)
    silence = b"\x00\x00" * int(GAP_SECONDS * RATE)
    with tempfile.TemporaryDirectory() as t, wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        for i, (who, text) in enumerate(LINES):
            w.writeframes(to_pcm(text, VOICES[who], Path(t), str(i)) + silence)
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
