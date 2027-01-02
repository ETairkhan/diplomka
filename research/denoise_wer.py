from __future__ import annotations

import argparse
import json
import random
import sys
import tempfile
import time
from functools import lru_cache
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from evaluate import bootstrap, sentence_errors  # noqa: E402
from wer import ROOT, load_manifest  # noqa: E402

from ml import asr  # noqa: E402
from ml.denoise import clean_speech, load_model, write_wav  # noqa: E402
from ml.preprocessing import SAMPLE_RATE, prepare  # noqa: E402

MODELS = ("none", "deepfilternet", "demucs", "rnnoise")
SEED = 56
FRAME = 320
RNNOISE_FRAME = 480


def speech_power(samples: np.ndarray) -> float:
    count = len(samples) // FRAME
    power = (samples[: count * FRAME].reshape(count, FRAME) ** 2).mean(axis=1)
    return float(power[power > power.max() * 1e-3].mean())


def add_noise(samples: np.ndarray, noise: np.ndarray, snr_db: float, seed: str) -> np.ndarray:
    start = random.Random(seed).randrange(len(noise))
    part = np.resize(np.roll(noise, -start), len(samples))
    gain = np.sqrt(speech_power(samples) / (10 ** (snr_db / 10)) / max(float((part**2).mean()), 1e-12))
    mixed = samples + gain * part
    return (mixed / max(1.0, float(np.abs(mixed).max()) / 0.99)).astype(np.float32)


def resample(samples: np.ndarray, source: int, target: int) -> np.ndarray:
    import torch
    from torchaudio.functional import resample as convert

    return convert(torch.from_numpy(samples), source, target).numpy()


@lru_cache(maxsize=1)
def deepfilternet():
    from df.enhance import init_df

    return init_df(log_level="ERROR")[:2]


def with_deepfilternet(samples: np.ndarray) -> np.ndarray:
    import torch
    from df.enhance import enhance

    model, state = deepfilternet()
    clean = enhance(model, state, torch.from_numpy(resample(samples, SAMPLE_RATE, 48000))[None])
    return resample(clean[0].numpy(), 48000, SAMPLE_RATE)


def with_rnnoise(samples: np.ndarray) -> np.ndarray:
    from pyrnnoise.rnnoise import create, destroy, process_mono_frame

    sound = (np.clip(resample(samples, SAMPLE_RATE, 48000), -1, 1) * 32767).astype(np.int16)
    sound = np.pad(sound, (0, -len(sound) % RNNOISE_FRAME))
    state = create()
    try:
        frames = [process_mono_frame(state, frame)[0] for frame in sound.reshape(-1, RNNOISE_FRAME)]
    finally:
        destroy(state)
    return resample(np.concatenate(frames).astype(np.float32) / 32768, 48000, SAMPLE_RATE)


CLEANERS = {"deepfilternet": with_deepfilternet, "demucs": clean_speech, "rnnoise": with_rnnoise}


def clean(model: str, samples: np.ndarray) -> tuple[np.ndarray, float]:
    if model == "none":
        return samples, 0.0
    started = time.perf_counter()
    result = np.resize(CLEANERS[model](samples), len(samples)).astype(np.float32)
    return result, time.perf_counter() - started


def sounds(item: dict, noises: dict[str, np.ndarray], snrs: list[float], tmp: Path):
    speech = asr.read_wav(prepare(item["audio"], tmp / "speech.wav"))
    yield "clean", speech
    for name, noise in noises.items():
        for snr in snrs:
            mixed = write_wav(tmp / "mixed.wav", add_noise(speech, noise, snr, f"{SEED}/{item['id']}/{name}"))
            yield f"{name} {snr:g} dB", asr.read_wav(prepare(mixed, tmp / "noisy.wav"))


def prepare_sounds(items, noises, snrs, models, folder: Path) -> list[dict]:
    jobs = []
    for item in items:
        with tempfile.TemporaryDirectory() as tmp:
            for sound, samples in sounds(item, noises, snrs, Path(tmp)):
                for model in models:
                    path = folder / f"{item['id']}-{sound.replace(' ', '-')}-{model}.wav"
                    timing = path.with_suffix(".json")
                    if not timing.exists():
                        result, seconds = clean(model, samples)
                        write_wav(path, result)
                        timing.write_text(json.dumps(round(seconds, 2)))
                    seconds = json.loads(timing.read_text())
                    jobs.append({"item": item, "sound": sound, "model": model, "wav": path, "seconds": seconds})
    deepfilternet.cache_clear()
    load_model.cache_clear()
    return jobs


def measure(jobs: list[dict], out: Path, rows: list[dict]) -> list[dict]:
    done = {(r["id"], r["sound"], r["model"]) for r in rows}
    for job in jobs:
        item = job["item"]
        if (item["id"], job["sound"], job["model"]) in done:
            continue
        found = asr.transcribe(job["wav"], language=item["language"])
        text = " ".join(s["text"] for s in found["segments"])
        rows.append({
            "id": item["id"], "language": item["language"], "sound": job["sound"], "model": job["model"],
            "wer": sentence_errors(item["reference"].read_text(encoding="utf-8"), text),
            "audio_seconds": found["duration_ms"] / 1000, "denoise_seconds": job["seconds"],
            "asr_seconds": found["processing_seconds"],
        })
        out.write_text(json.dumps(rows), encoding="utf-8")
        errors, words = np.sum(rows[-1]["wer"], axis=0)
        print(f"{item['id']:30} {job['sound']:16} {job['model']:14} {errors}/{words}", file=sys.stderr, flush=True)
    return rows


def paired_interval(before: list[dict], after: list[dict]) -> tuple[float, float]:
    other = {r["id"]: r["wer"] for r in after}
    units = [(a[0] - b[0], b[1]) for r in before for b, a in zip(r["wer"], other[r["id"]], strict=True)]
    return bootstrap(units)


def rate(rows: list[dict]) -> float:
    errors, words = np.sum([u for r in rows for u in r["wer"]], axis=0)
    return errors / words


def markdown(rows: list[dict]) -> str:
    models = [m for m in MODELS if any(r["model"] == m for r in rows)]
    lines = ["| Sound | Words | " + " | ".join(models) + " |", "| :-- | --: |" + " --: |" * len(models)]
    groups = [(s, [r for r in rows if r["sound"] == s]) for s in dict.fromkeys(r["sound"] for r in rows)]
    for name, part in [*groups, ("all", rows)]:
        base = [r for r in part if r["model"] == "none"]
        cells = [f"{rate([r for r in part if r['model'] == m]) * 100:.1f} %" for m in models]
        lines.append(f"| {name} | {sum(u[1] for r in base for u in r['wer'])} | " + " | ".join(cells) + " |")
    lines += ["", "| Model | Change of WER, points (95 % CI) | Clean sound only | Time / audio |"]
    lines.append("| :-- | --: | --: | --: |")
    for model in models[1:]:
        cells = []
        for part in (rows, groups[0][1]):
            base = [{**r, "id": (r["id"], r["sound"])} for r in part if r["model"] == "none"]
            mine = [{**r, "id": (r["id"], r["sound"])} for r in part if r["model"] == model]
            low, high = paired_interval(base, mine)
            cells.append(f"{(rate(mine) - rate(base)) * 100:+.1f} ({low * 100:+.1f} to {high * 100:+.1f})")
        mine = [r for r in rows if r["model"] == model]
        speed = sum(r["denoise_seconds"] for r in mine) / sum(r["audio_seconds"] for r in mine)
        lines.append(f"| {model} | {cells[0]} | {cells[1]} | {speed:.3f} |")
    return "\n".join(lines)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="WER without noise reduction and with each model (SR-56, NFR-5.2)")
    parser.add_argument("manifest", type=Path, nargs="?")
    parser.add_argument("--noise", nargs="*", default=[], metavar="NAME=FILE", help="noise to mix into the speech")
    parser.add_argument("--snr", nargs="+", type=float, default=[10, 0], help="speech to noise, dB")
    parser.add_argument("--models", nargs="+", choices=MODELS, default=list(MODELS))
    parser.add_argument("--out", type=Path, help="results as JSON; a repeated run continues from this file")
    parser.add_argument("--sounds", type=Path, default=ROOT / "research" / "data" / "denoise",
                        help="folder for the cleaned recordings; they are personal data and stay outside Git")
    parser.add_argument("--prepare-only", action="store_true", help="clean the recordings and stop before Whisper")
    parser.add_argument("--from", dest="saved", nargs="+", type=Path, help="print the table from saved results")
    args = parser.parse_args(argv)
    if args.saved:
        rows = [row for path in args.saved for row in json.loads(path.read_text(encoding="utf-8"))]
    else:
        if not args.manifest or not args.out:
            parser.error("give a manifest and --out, or --from")
        args.sounds.mkdir(parents=True, exist_ok=True)
        noises = {}
        with tempfile.TemporaryDirectory() as tmp:
            for pair in args.noise:
                name, path = pair.split("=", 1)
                noises[name] = asr.read_wav(prepare(path, Path(tmp) / "noise.wav"))
        jobs = prepare_sounds(load_manifest(args.manifest), noises, args.snr, args.models, args.sounds)
        if args.prepare_only:
            return 0
        rows = json.loads(args.out.read_text(encoding="utf-8")) if args.out.exists() else []
        measure(jobs, args.out, rows)
    print(markdown(rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
