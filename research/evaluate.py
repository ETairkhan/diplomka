"""One table for the quality of recognition and speaker separation (SR-57, NFR-5.1, NFR-5.3, NFR-5.4).

    python research/evaluate.py research/data/manifest-lessons.json --out research/data/eval.json
    python research/evaluate.py --from research/data/eval.json          # print the table again, no models

The manifest is the one of wer.py. For DER an item also needs `rttm` (exact times) or `dialogue`
(text with "T:" and "S:", see research/der.py). Needs HF_TOKEN, like ml.transcript.

95 % intervals: bootstrap, 1,000 samples. Recordings are sampled when a language has MIN_RECORDINGS or
more. With fewer the sentences (WER) and replies (DER) are sampled instead: such an interval, marked with *,
describes only these recordings and says nothing about other lessons.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import subprocess
import sys
import tempfile
import time
from datetime import date
from importlib import metadata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import der  # noqa: E402
from wer import LANGUAGES, ROOT, load_manifest, normalize  # noqa: E402  (adds src/ml_service to the path)

from ml import asr, diarization  # noqa: E402
from ml.preprocessing import duration_seconds, prepare  # noqa: E402

WER_LIMITS = {"en": 0.15, "ru": 0.20, "mixed": 0.25}               # NFR-5.1
DER_LIMIT = 0.20                                                   # NFR-5.3
TEACHER_LIMIT = 0.95                                               # NFR-5.4
SAMPLES, SEED, MIN_RECORDINGS = 1000, 57, 5
NAMES = {"en": "English", "ru": "Russian", "mixed": "mixed"}


# ---------- Statistics ----------


def sentence_errors(reference: str, hypothesis: str) -> list[list[int]]:
    """[[word errors, words]] for every sentence of the reference. The sums are the same as in wer.word_errors."""
    sentences = [s for s in (normalize(x).split() for x in re.split(r"(?<=[.!?…])\s+", reference)) if s]
    ref = [(w, i) for i, s in enumerate(sentences) for w in s]
    hyp = normalize(hypothesis).split()
    cost = [list(range(len(hyp) + 1))]
    for i, (r, _) in enumerate(ref, 1):
        row = [i]
        for j, h in enumerate(hyp, 1):
            row.append(min(cost[-1][j] + 1, row[j - 1] + 1, cost[-1][j - 1] + (r != h)))
        cost.append(row)
    result = [[0, len(s)] for s in sentences]
    i, j = len(ref), len(hyp)
    while (i or j) and ref:
        sentence = result[ref[max(i - 1, 0)][1]]
        if i and j and cost[i][j] == cost[i - 1][j - 1] + (ref[i - 1][0] != hyp[j - 1]):
            sentence[0] += ref[i - 1][0] != hyp[j - 1]
            i, j = i - 1, j - 1
        elif i and cost[i][j] == cost[i - 1][j] + 1:
            sentence[0] += 1
            i -= 1
        else:
            sentence[0] += 1
            j -= 1
    return result


def bootstrap(units: list[tuple[float, float]], samples: int = SAMPLES, seed: int = SEED) -> tuple[float, float]:
    """95 % interval of sum(errors) / sum(size) over units (errors, size) drawn with replacement."""
    rng = random.Random(seed)
    values = []
    for _ in range(samples):
        drawn = rng.choices(units, k=len(units))
        values.append(sum(e for e, _ in drawn) / max(sum(n for _, n in drawn), 1e-9))
    values.sort()
    return values[int(0.025 * samples)], values[math.ceil(0.975 * samples) - 1]


def share_interval(right: int, total: int, z: float = 1.96) -> tuple[float, float]:
    """95 % Wilson interval of a share. Bootstrap of 3 right of 3 would give "100-100 %", which is not true."""
    p, n = right / total, total
    middle, width = p + z * z / (2 * n), z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return max(0.0, (middle - width) / (1 + z * z / n)), min(1.0, (middle + width) / (1 + z * z / n))


# ---------- Measuring ----------


def teacher_is_right(reference: list[dict], transcript: dict) -> bool:
    """The speaker marked as the teacher talks more in the replies of the teacher than in the student's."""
    teacher = {s["label"] for s in transcript["speakers"] if s["role"] == "teacher"}
    common = {"T": 0, "S": 0}
    for t in reference:
        for s in transcript["segments"]:
            if s["speaker"] in teacher:
                common[t["speaker"]] += max(0, min(t["end_ms"], s["end_ms"]) - max(t["start_ms"], s["start_ms"]))
    return common["T"] > common["S"]


def measure(item: dict, tmp: Path) -> dict:
    """Stages 0, 2 and 3 with the code of the service, then the errors."""
    wav = prepare(item["audio"], tmp / "audio.wav")
    started = time.perf_counter()
    recognised = asr.transcribe(wav, language=item["language"])
    turns = diarization.speaker_turns(wav)
    samples = asr.read_wav(wav)
    embed = diarization.voice_embedder(samples)
    transcript, _ = diarization.build_transcript(recognised, turns, embed=embed)
    seconds = time.perf_counter() - started
    row = {"audio_seconds": round(duration_seconds(wav), 1), "processing_seconds": round(seconds, 1)}
    return {**row, **score(item, recognised, turns, transcript, samples)}


def score(item: dict, recognised: dict, turns: list[dict], transcript: dict, samples) -> dict:
    """Errors of the results of the stages. Keeps no text of the lesson."""
    text = " ".join(s["text"] for s in recognised["segments"])
    row = {
        "id": item["id"], "language": item["language"],
        "wer": sentence_errors(item["reference"].read_text(encoding="utf-8"), text),
    }
    if item.get("rttm"):
        reference, row["times"], row["replies_without_time"] = der.read_rttm(ROOT / item["rttm"]), "exact", 0
    elif item.get("dialogue"):
        words = [w for s in recognised["segments"] for w in s["words"]]
        reference, row["replies_without_time"] = der.turns_from_dialogue(
            der.read_dialogue(ROOT / item["dialogue"]), words, normalize, samples)
        row["times"] = "approximate"
    else:
        return row
    row["der"] = der.errors(reference, transcript["segments"])
    row["der_pyannote"] = der.errors(reference, turns)
    row["teacher"] = teacher_is_right(reference, transcript)
    return row


def _revision(repo: str) -> str:
    cache = Path(os.getenv("HF_HUB_CACHE") or Path(os.getenv("HF_HOME", "~/.cache/huggingface")).expanduser() / "hub")
    ref = cache / ("models--" + repo.replace("/", "--")) / "refs" / "main"
    return ref.read_text().strip()[:12] if ref.exists() else "unknown"


def versions() -> dict:
    """What is needed to repeat the measurement (NFR-7.7)."""
    from faster_whisper.utils import _MODELS

    def git(*args) -> str:
        return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()

    config = asr.settings()
    whisper = _MODELS.get(config["model"], config["model"])
    models = [whisper, diarization.PIPELINE, "pyannote/segmentation-3.0", diarization.EMBEDDING_MODEL]
    options = {k: v for k, v in asr.decode_options("en").items() if k != "language"}
    return {
        "date": date.today().isoformat(),
        "commit": git("rev-parse", "--short", "HEAD") + (" + changes" if git("status", "--porcelain", "-uno") else ""),
        "models": {m: _revision(m) for m in models},
        "packages": {p: metadata.version(p) for p in ("faster-whisper", "ctranslate2", "pyannote.audio", "torch")},
        "asr": {"device": config["device"], "compute_type": config["compute_type"], **options},
        "diarization": {"min_speakers": 1, "max_speakers": 2, "MAX_SENTENCE_MS": diarization.MAX_SENTENCE_MS,
                        "MIN_REPLY_WORDS": diarization.MIN_REPLY_WORDS, "SAME_VOICE": diarization.SAME_VOICE},
        "der": {"collar_ms": der.COLLAR_MS, "reply_pause_ms": der.REPLY_PAUSE_MS, "silence": der.SILENCE},
        "bootstrap": {"samples": SAMPLES, "seed": SEED, "min_recordings": MIN_RECORDINGS},
    }


# ---------- Table ----------


def _der_units(blocks: list[dict]) -> list[tuple[float, float]]:
    return [(sum(b[p] for p in der.PARTS), b["speech"]) for b in blocks]


def _total(units) -> tuple[float, float]:
    return sum(e for e, _ in units), sum(n for _, n in units)


def rate(recordings: list[list[tuple[float, float]]]) -> dict | None:
    """Value and interval from the units (errors, size) of every recording."""
    if not recordings:
        return None
    errors, size = _total([u for units in recordings for u in units])
    by_recording = len(recordings) >= MIN_RECORDINGS
    units = [_total(r) for r in recordings] if by_recording else [u for r in recordings for u in r]
    return {"value": errors / max(size, 1e-9), "interval": bootstrap(units), "by_recording": by_recording}


def summary(rows: list[dict]) -> list[dict]:
    table = []
    for language in LANGUAGES:
        part = [r for r in rows if r["language"] == language]
        if not part:
            continue
        spoken = [r for r in part if "der" in r]
        table.append({
            "language": language, "recordings": len(part), "minutes": sum(r["audio_seconds"] for r in part) / 60,
            "wer": rate([r["wer"] for r in part]),
            "der": rate([_der_units(r["der"]) for r in spoken]),
            "der_pyannote": rate([_der_units(r["der_pyannote"]) for r in spoken]),
            "teacher": (sum(r["teacher"] for r in spoken), len(spoken)),
            "approximate": any(r["times"] == "approximate" for r in spoken),
        })
    return table


def _cell(r: dict | None, limit: float, approximate: bool = False) -> str:
    if r is None:
        return "no reference"
    low, high = r["interval"]
    mark = "" if r["by_recording"] else "\\*"
    verdict = ("preliminary: " if approximate else "") + ("ok" if r["value"] <= limit else "**above**")
    return f"{r['value'] * 100:.1f} % ({low * 100:.1f}-{high * 100:.1f}{mark}), {verdict}"


def markdown(rows: list[dict]) -> str:
    table = summary(rows)
    lines = [
        "| Speech | Recordings | Audio, min | WER (95 % CI) | WER limit | DER of the transcript (95 % CI) "
        "| DER of pyannote alone (95 % CI) | DER limit | Teacher found |",
        "| :-- | --: | --: | :-- | --: | :-- | :-- | --: | --: |",
    ]
    for r in table:
        limit = WER_LIMITS[r["language"]]
        right, total = r["teacher"]
        lines.append(
            f"| {NAMES[r['language']]} | {r['recordings']} | {r['minutes']:.1f} | {_cell(r['wer'], limit)} "
            f"| {limit * 100:.0f} % | {_cell(r['der'], DER_LIMIT, r['approximate'])} "
            f"| {_cell(r['der_pyannote'], DER_LIMIT, r['approximate'])} "
            f"| {DER_LIMIT * 100:.0f} % | {f'{right} of {total}' if total else 'no reference'} |")
    if not all(r[k] is None or r[k]["by_recording"] for r in table for k in ("wer", "der")):
        lines += ["", f"\\* Fewer than {MIN_RECORDINGS} recordings: the interval is over sentences and replies "
                      "of these recordings only. It does not show how much other lessons may differ."]
    if any(r["approximate"] for r in table):
        lines += ["", "Preliminary: the times of the reference come from the sound and the script, not from a person. "
                      "DER changes with the silence level (`der.SILENCE`)."]
    right, total = (sum(r["teacher"][k] for r in table) for k in (0, 1))
    if total:
        low, high = share_interval(right, total)
        enough = "enough" if low >= TEACHER_LIMIT else "too few recordings to confirm"
        lines += ["", f"Teacher found in {right} of {total} recordings = {right / total * 100:.0f} % (95 % CI "
                      f"{low * 100:.0f}-{high * 100:.0f} %); the limit is {TEACHER_LIMIT * 100:.0f} %, {enough}."]
    lines += ["", "| Recording | WER | DER | missed | false alarm | wrong speaker | DER of pyannote "
                  "| Times of the reference | Replies without time | Processing / audio |",
              "| :-- " + "| --: " * 6 + "| :-- | --: | --: |"]
    for r in rows:
        errors, words = _total(r["wer"])
        cells = [r["id"], f"{errors / max(words, 1) * 100:.1f} %"]
        if "der" in r:
            speech = max(sum(b["speech"] for b in r["der"]), 1)
            cells += [f"{x * 100:.1f} %" for x in
                      (der.der(r["der"]), *(sum(b[p] for b in r["der"]) / speech for p in der.PARTS),
                       der.der(r["der_pyannote"]))]
            cells += [r["times"], str(r["replies_without_time"])]
        else:
            cells += ["-"] * 7
        lines.append("| " + " | ".join([*cells, f"{r['processing_seconds'] / r['audio_seconds']:.2f}"]) + " |")
    return "\n".join(lines)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("manifest", type=Path, nargs="?")
    parser.add_argument("--from", dest="saved", type=Path, help="print the table from a file written with --out")
    parser.add_argument("--out", type=Path, help="save the errors and the versions as JSON (no texts of the lessons)")
    args = parser.parse_args(argv)
    if bool(args.manifest) == bool(args.saved):
        parser.error("give a manifest or --from")
    if args.saved:
        result = json.loads(args.saved.read_text(encoding="utf-8"))
    else:
        result = {"versions": versions(), "rows": []}
        for item in load_manifest(args.manifest):
            with tempfile.TemporaryDirectory() as tmp:
                result["rows"].append(measure(item, Path(tmp)))
            print(f"{item['id']}: done in {result['rows'][-1]['processing_seconds']:.0f} s", file=sys.stderr)
            if args.out:                                           # after every recording: a run can take long
                args.out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(markdown(result["rows"]))
    print("\n```json\n" + json.dumps(result["versions"], ensure_ascii=False, indent=2) + "\n```")
    return 0


if __name__ == "__main__":
    sys.exit(main())
