"""Word error rate of Whisper models on recordings with a reference text (SR-36, NFR-5.1).

The manifest is a JSON list; audio and references stay outside Git (research/data/ is ignored):

    [
      {"id": "lesson-ru-1", "audio": "research/data/lesson-ru-1.mp4",
       "reference": "research/data/lesson-ru-1.txt", "language": "ru"},
      ...
    ]

`language` is en, ru or mixed. Run from the repository root:

    python research/wer.py research/data/manifest.json --models large-v3 turbo --out research/data/wer.json

It prints a Markdown table: WER per language and model (all words of a language counted together),
plus the real-time factor (processing time / audio length).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
import time
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src" / "ml_service"))

from ml import asr  # noqa: E402
from ml.preprocessing import duration_seconds, prepare  # noqa: E402

LANGUAGES = ("en", "ru", "mixed")


NUMBERS = {  # Whisper writes "10", people say "ten": both sides become digits
    **{w: str(n) for n, w in enumerate(
        "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
        "seventeen eighteen nineteen twenty".split())},
    **{w: str(n) for n, w in enumerate(
        "ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать "
        "четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать двадцать".split())},
}


def normalize(text: str) -> str:
    """Lower case, ё -> е, no punctuation, numbers 0-20 as digits, single spaces. Same rules for both texts."""
    text = unicodedata.normalize("NFKC", text).lower().replace("ё", "е")
    text = re.sub(r"[^\w\s]|_", " ", text)
    return " ".join(NUMBERS.get(w, w) for w in text.split())


def word_errors(reference: str, hypothesis: str) -> tuple[int, int]:
    """(edit distance in words, number of reference words)."""
    ref, hyp = normalize(reference).split(), normalize(hypothesis).split()
    prev = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        cur = [i] + [0] * len(hyp)
        for j, h in enumerate(hyp, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (r != h))
        prev = cur
    return prev[-1], len(ref)


def load_manifest(path: Path) -> list[dict]:
    items = json.loads(path.read_text(encoding="utf-8"))
    for item in items:
        if item["language"] not in LANGUAGES:
            raise ValueError(f"{item['id']}: language must be one of {LANGUAGES}")
        for key in ("audio", "reference"):
            p = Path(item[key])
            item[key] = p if p.is_absolute() else (ROOT / p)
    return items


def evaluate(items: list[dict], model: str, language: str | None = None) -> list[dict]:
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        for item in items:
            wav = prepare(item["audio"], Path(tmp) / f"{item['id']}.wav")
            started = time.perf_counter()
            out = asr.transcribe(wav, language=language or item["language"], model=model)
            seconds = time.perf_counter() - started
            hypothesis = " ".join(s["text"] for s in out["segments"])
            errors, words = word_errors(item["reference"].read_text(encoding="utf-8"), hypothesis)
            rows.append({
                "id": item["id"], "language": item["language"], "model": model,
                "errors": errors, "words": words, "wer": round(errors / max(words, 1), 4),
                "audio_seconds": round(duration_seconds(wav), 1), "processing_seconds": round(seconds, 1),
                "hypothesis": hypothesis,
                "segments": [{k: s[k] for k in ("start_ms", "end_ms", "language", "text")} for s in out["segments"]],
            })
            print(f"{model:15} {item['id']:30} WER {rows[-1]['wer']:.3f}", file=sys.stderr)
    return rows


def summary(rows: list[dict]) -> list[dict]:
    out = []
    for model in dict.fromkeys(r["model"] for r in rows):
        for lang in LANGUAGES:
            part = [r for r in rows if r["model"] == model and r["language"] == lang]
            if not part:
                continue
            words = sum(r["words"] for r in part)
            audio = sum(r["audio_seconds"] for r in part)
            out.append({
                "model": model, "language": lang, "files": len(part), "words": words,
                "wer": round(sum(r["errors"] for r in part) / max(words, 1), 4),
                "rtf": round(sum(r["processing_seconds"] for r in part) / max(audio, 1e-9), 2),
                "audio_minutes": round(audio / 60, 1),
            })
    return out


def markdown(table: list[dict]) -> str:
    lines = [
        "| Model | Language | Files | Audio, min | Words | WER | RTF |",
        "| :-- | :-- | --: | --: | --: | --: | --: |",
    ]
    for r in table:
        lines.append(f"| {r['model']} | {r['language']} | {r['files']} | {r['audio_minutes']} | {r['words']} "
                     f"| {r['wer'] * 100:.1f} % | {r['rtf']} |")
    return "\n".join(lines)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--models", nargs="+", default=["large-v3", "turbo"])
    parser.add_argument("--decode-as", choices=asr.LANGUAGES,
                        help="recognise every file in this mode instead of its own language, to compare the modes")
    parser.add_argument("--out", type=Path, help="save per-file rows and the summary as JSON")
    args = parser.parse_args(argv)

    items = load_manifest(args.manifest)
    rows = [row for model in args.models for row in evaluate(items, model, args.decode_as)]
    table = summary(rows)
    print(markdown(table))
    if args.out:
        result = {"rows": rows, "summary": table}
        args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
