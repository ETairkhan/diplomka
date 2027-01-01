"""Language of every speech segment in a mixed English-Russian lesson (FR-6.1, ADR-003).

1. Silero VAD cuts the lesson into short pieces of speech at pauses of 0.1 s or more.
2. Whisper gives the language probabilities of each piece; only English and Russian are compared.
3. A piece that is too short or not clear enough takes the language of the nearest clear long piece.
4. Neighbouring pieces of one language are joined, so Whisper decodes them with more context.

ml/asr.py then decodes every group with its own language.
"""
from __future__ import annotations

SAMPLE_RATE = 16000
SPOKEN = ("en", "ru")

MIN_SILENCE_MS = 100           # "Спасибо, Даня. See you on Friday" has a pause of only 0.12 s
MIN_SPEECH_MS = 200
PAD_MS = 150                   # keeps the first and the last sound of a word
WINDOW_SECONDS = 28            # Whisper reads 30 s at once
MAX_PAUSE_MS = 5000

CLEAR = 0.6                    # probability that is enough for a piece of MIN_CLEAR_MS or longer
MIN_CLEAR_MS = 1000
CLEAR_SHORT = 0.8              # a shorter piece must be surer and stand alone, like the reply "Already."
ALONE_MS = 400                 # pause on both sides; without it a short piece is a part of a phrase


def speech_pieces(samples) -> list[dict]:
    """Pieces of speech as [{start, end}] in samples."""
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    options = VadOptions(
        min_silence_duration_ms=MIN_SILENCE_MS,
        min_speech_duration_ms=MIN_SPEECH_MS,
        speech_pad_ms=PAD_MS,
        max_speech_duration_s=WINDOW_SECONDS,
    )
    return [{"start": int(p["start"]), "end": int(p["end"])} for p in get_speech_timestamps(samples, options)]


def detect(whisper, samples) -> tuple[str, float]:
    """More likely language of the two and its probability among all languages Whisper knows."""
    _, _, probabilities = whisper.detect_language(samples)
    known = dict(probabilities)
    language = max(SPOKEN, key=lambda code: known.get(code, 0.0))
    return language, float(known.get(language, 0.0))


def _gap_ms(a: dict, b: dict) -> float:
    """Silence between two pieces."""
    return max(a["start"] - b["end"], b["start"] - a["end"], 0) * 1000 / SAMPLE_RATE


def _is_long(piece: dict) -> bool:
    return (piece["end"] - piece["start"]) * 1000 >= MIN_CLEAR_MS * SAMPLE_RATE


def clear_pieces(pieces: list[dict]) -> list[bool]:
    """Which pieces are sure enough to keep the detected language."""
    result = []
    for i, p in enumerate(pieces):
        if _is_long(p):
            result.append(p["probability"] >= CLEAR)
        else:
            neighbours = pieces[max(i - 1, 0):i] + pieces[i + 1:i + 2]
            alone = all(_gap_ms(p, n) >= ALONE_MS for n in neighbours)
            result.append(alone and p["probability"] >= CLEAR_SHORT)
    return result


def settle(pieces: list[dict]) -> list[dict]:
    """Give every unclear piece the language of the nearest clear one (the earlier one if equal).

    The speakers are not known yet at this stage, so the nearest piece in time is used. A short clear piece
    keeps its own language but does not pass it on: one "Bye" says little about the phrase before it.
    Without any clear piece everyone keeps the detected language.
    """
    sure = clear_pieces(pieces)
    clear = [p for p, ok in zip(pieces, sure, strict=True) if ok]
    if not clear:
        return pieces
    clear = [p for p in clear if _is_long(p)] or clear
    return [
        p if ok else {**p, "language": min(clear, key=lambda c: _gap_ms(p, c))["language"]}
        for p, ok in zip(pieces, sure, strict=True)
    ]


def join(pieces: list[dict]) -> list[dict]:
    """Join neighbouring pieces of one language while the group fits into one Whisper window."""
    groups: list[dict] = []
    for p in pieces:
        last = groups[-1] if groups else None
        fits = last and p["end"] - last["start"] <= WINDOW_SECONDS * SAMPLE_RATE
        if fits and last["language"] == p["language"] and _gap_ms(last, p) <= MAX_PAUSE_MS:
            last["end"] = p["end"]
        else:
            groups.append({"start": p["start"], "end": p["end"], "language": p["language"]})
    return groups


def language_groups(whisper, samples) -> list[dict]:
    """[{start, end, language}] in samples: the parts of the lesson to decode with one language each."""
    pieces = []
    for p in speech_pieces(samples):
        language, probability = detect(whisper, samples[p["start"]:p["end"]])
        pieces.append({**p, "language": language, "probability": probability})
    return join(settle(pieces))


def main_language(groups: list[dict]) -> str | None:
    """Language with the most speech time."""
    if not groups:
        return None
    return max(SPOKEN, key=lambda code: sum(g["end"] - g["start"] for g in groups if g["language"] == code))
