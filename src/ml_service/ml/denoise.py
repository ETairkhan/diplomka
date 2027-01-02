from __future__ import annotations

import wave
from functools import lru_cache
from pathlib import Path

import numpy as np

from ml.asr import read_wav
from ml.preprocessing import SAMPLE_RATE

MODEL = "htdemucs"
CHUNK_SECONDS = 60
CONTEXT_SECONDS = 2


@lru_cache(maxsize=1)
def load_model():
    from demucs.pretrained import get_model

    return get_model(MODEL)


def best_device() -> str:
    import torch

    if torch.cuda.is_available():
        return "cuda"
    return "mps" if torch.backends.mps.is_available() else "cpu"


def separate_voice(samples: np.ndarray) -> np.ndarray:
    import torch
    from demucs.apply import apply_model
    from torchaudio.functional import resample

    model = load_model()
    sound = resample(torch.from_numpy(samples), SAMPLE_RATE, model.samplerate).expand(2, -1)[None]
    with torch.no_grad():
        sources = apply_model(model, sound, shifts=0, device=best_device())[0]
    voice = sources[model.sources.index("vocals")].mean(0)
    return resample(voice, model.samplerate, SAMPLE_RATE).numpy()[: len(samples)]


def clean_speech(samples: np.ndarray, separate=None) -> np.ndarray:
    separate = separate or separate_voice
    chunk, context = CHUNK_SECONDS * SAMPLE_RATE, CONTEXT_SECONDS * SAMPLE_RATE
    result = np.zeros(len(samples), dtype=np.float32)
    for start in range(0, len(samples), chunk):
        end = min(start + chunk, len(samples))
        left = max(0, start - context)
        part = separate(samples[left : end + context])
        result[start:end] = part[start - left : end - left]
    return result


def write_wav(path, samples: np.ndarray) -> Path:
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SAMPLE_RATE)
        f.writeframes((np.clip(samples, -1.0, 1.0) * 32767).astype("<i2").tobytes())
    return Path(path)


def denoise(src, dst) -> Path:
    return write_wav(dst, clean_speech(read_wav(src)))
