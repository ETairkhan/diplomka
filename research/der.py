"""Diarization error rate (NFR-5.3) and the reference "who speaks when" it needs.

DER = (missed speech + false alarm + speaker confusion) / speech time in the reference.
The rules are the same as in pyannote.metrics (tests compare the two when that library is installed):
speakers are matched one to one so that they agree for the longest time, overlapping speech counts for
every speaker, and `collar` is the total time ignored around every border of the reference.

A turn is {"speaker", "start_ms", "end_ms"}. The reference comes from
- an RTTM file, when the exact times are known, or
- the text of the dialogue with speakers ("T: ...", "S: ...") and the sound, see `turns_from_dialogue`. The
  speakers are then exact and the times are approximate.
"""
from __future__ import annotations

import re
from bisect import bisect_right
from difflib import SequenceMatcher
from itertools import permutations
from pathlib import Path

COLLAR_MS = 250                # verification plan, 4.1
REPLY_PAUSE_MS = 500           # a longer silence inside a reply is not speech
MIN_SPEECH_MS = 100
SAMPLE_RATE, FRAME_MS = 16000, 10
SILENCE = 0.03                 # share of the loud speech level (95th percentile)
PARTS = ("missed", "false_alarm", "confusion")


def _intervals(reference: list[dict], hypothesis: list[dict], collar_ms: int):
    """[(start, end, speakers in the reference, speakers in the hypothesis)] without the collars."""
    half = collar_ms / 2
    borders = [t[k] for t in reference for k in ("start_ms", "end_ms") if t["end_ms"] > t["start_ms"]]
    points = {t[k] for t in reference + hypothesis for k in ("start_ms", "end_ms")}
    points |= {b + d for b in borders for d in (-half, half)}
    points = sorted(points)
    result = []
    for a, b in zip(points, points[1:], strict=False):
        middle = (a + b) / 2
        if any(abs(middle - x) < half for x in borders):
            continue
        ref, hyp = (
            {t["speaker"] for t in turns if t["start_ms"] <= middle < t["end_ms"]} for turns in (reference, hypothesis)
        )
        if ref or hyp:
            result.append((a, b, ref, hyp))
    return result


def match_speakers(intervals) -> dict[str, str]:
    """Hypothesis speaker -> reference speaker, with the longest common time."""
    ref = sorted({s for _, _, r, _ in intervals for s in r})
    hyp = sorted({s for _, _, _, h in intervals for s in h})
    common = {(h, r): sum(b - a for a, b, rs, hs in intervals if r in rs and h in hs) for h in hyp for r in ref}
    ref += [None] * len(hyp)                                       # a speaker may have no pair
    best = max(permutations(ref, len(hyp)), key=lambda p: sum(common.get(x, 0) for x in zip(hyp, p, strict=True)))
    return {h: r for h, r in zip(hyp, best, strict=True) if r is not None}


def errors(reference: list[dict], hypothesis: list[dict], collar_ms: int = COLLAR_MS) -> list[dict]:
    """Milliseconds of every kind of error for every reply of the reference. The sum gives the DER."""
    intervals = _intervals(reference, hypothesis, collar_ms)
    pairs = match_speakers(intervals)
    starts = sorted(t["start_ms"] for t in reference)
    blocks = [dict.fromkeys(("speech", *PARTS), 0) for _ in starts]
    for a, b, ref, hyp in intervals:
        block = blocks[max(bisect_right(starts, a) - 1, 0)]
        right = len({pairs.get(h) for h in hyp} & ref)
        block["speech"] += (b - a) * len(ref)
        block["missed"] += (b - a) * max(len(ref) - len(hyp), 0)
        block["false_alarm"] += (b - a) * max(len(hyp) - len(ref), 0)
        block["confusion"] += (b - a) * (min(len(ref), len(hyp)) - right)
    return blocks


def der(blocks: list[dict]) -> float:
    return sum(b[p] for b in blocks for p in PARTS) / max(sum(b["speech"] for b in blocks), 1)


# ---------- Reference ----------


def read_rttm(path) -> list[dict]:
    turns = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        f = line.split()
        if f and f[0] == "SPEAKER":
            start = round(float(f[3]) * 1000)
            turns.append({"speaker": f[7], "start_ms": start, "end_ms": start + round(float(f[4]) * 1000)})
    return sorted(turns, key=lambda t: t["start_ms"])


def write_rttm(path, turns: list[dict], name: str) -> None:
    lines = [
        f"SPEAKER {name} 1 {t['start_ms'] / 1000:.3f} {(t['end_ms'] - t['start_ms']) / 1000:.3f} "
        f"<NA> <NA> {t['speaker']} <NA> <NA>" for t in turns
    ]
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")


def read_dialogue(path) -> list[tuple[str, str]]:
    """[("T" or "S", text)] from a file in the format of research/scenarios/."""
    lines = Path(path).read_text(encoding="utf-8").splitlines()
    return [(m[1], m[2]) for line in lines if (m := re.match(r"\s*([TS]):\s*(.+)", line))]


def loudness(samples):
    """Loudness of every FRAME_MS of the sound; 0 where it is silent."""
    import numpy as np

    size = FRAME_MS * SAMPLE_RATE // 1000
    count = len(samples) // size
    level = np.sqrt((np.asarray(samples[:count * size], dtype="float64").reshape(count, size) ** 2).mean(axis=1))
    level[level < SILENCE * np.percentile(level, 95)] = 0
    return level


def _silent_runs(level, start: int, end: int) -> list[tuple[int, int]]:
    runs, begin = [], None
    for k in range(start, end + 1):
        silent = k < end and level[k] == 0
        if silent and begin is None:
            begin = k
        elif not silent and begin is not None:
            runs.append((begin, k))
            begin = None
    return runs


def turns_from_dialogue(dialogue: list[tuple[str, str]], words: list[dict], normalize, samples):
    """(turns, number of replies without a time).

    The text says who speaks, the words of Whisper say roughly when, and the exact borders come from the sound:
    Whisper stretches words over the pauses, so its own times give a reference with an error of about 15 %.
    Neither the speakers nor the turns found by the system are used here.
    """
    ref = [(token, i) for i, (_, text) in enumerate(dialogue) for token in normalize(text).split()]
    hyp = [(token, w) for w in words for token in normalize(w["text"]).split()]
    matcher = SequenceMatcher(None, [t for t, _ in ref], [t for t, _ in hyp], autojunk=False)
    found: dict[int, list[dict]] = {}
    for a, b, size in matcher.get_matching_blocks():
        for k in range(size):
            found.setdefault(ref[a + k][1], []).append(hyp[b + k][1])
    replies = sorted(found)
    if not replies:
        return [], len(dialogue)

    level = loudness(samples)
    cuts = [0]
    for one, two in zip(replies, replies[1:], strict=False):
        # the speaker changes in the longest silence between the last word of one reply and the first of the next
        start = min(found[one][-1]["start_ms"] // FRAME_MS, len(level) - 1)
        end = min(max(found[two][0]["end_ms"] // FRAME_MS, start + 1), len(level))
        runs = _silent_runs(level, start, end)
        a, b = max(runs, key=lambda r: r[1] - r[0]) if runs else (start + int(level[start:end].argmin()),) * 2
        cuts.append(max((a + b) // 2, cuts[-1]))
    cuts.append(len(level))

    turns = []
    for reply, start, end in zip(replies, cuts, cuts[1:], strict=False):
        borders = [start, *(x for a, b in _silent_runs(level, start, end)
                            if a == start or b == end or (b - a) * FRAME_MS >= REPLY_PAUSE_MS for x in (a, b)), end]
        for a, b in zip(borders[::2], borders[1::2], strict=True):
            near = any(w["start_ms"] - REPLY_PAUSE_MS < b * FRAME_MS and a * FRAME_MS < w["end_ms"] + REPLY_PAUSE_MS
                       for w in words)                             # a sound far from all words may be noise
            if near and (b - a) * FRAME_MS >= MIN_SPEECH_MS:       # shorter sounds are clicks
                turns.append({"speaker": dialogue[reply][0], "start_ms": a * FRAME_MS, "end_ms": b * FRAME_MS})
    return turns, len(dialogue) - len(replies)
