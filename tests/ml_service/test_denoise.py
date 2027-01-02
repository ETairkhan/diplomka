import numpy as np
import pytest

from ml import denoise
from ml.asr import read_wav
from ml.preprocessing import SAMPLE_RATE


def tone(seconds):
    return (0.5 * np.sin(np.arange(int(seconds * SAMPLE_RATE)) / 20)).astype(np.float32)


@pytest.mark.parametrize("seconds", [0.5, 60, 61, 125.3])
def test_long_recording_is_cleaned_in_parts_of_the_same_length(seconds):
    samples, sizes = tone(seconds), []

    def same(part):
        sizes.append(len(part))
        return part

    cleaned = denoise.clean_speech(samples, same)
    assert np.array_equal(cleaned, samples)
    assert max(sizes) <= (denoise.CHUNK_SECONDS + 2 * denoise.CONTEXT_SECONDS) * SAMPLE_RATE


def test_edges_of_a_part_are_not_used():
    edge = denoise.CONTEXT_SECONDS * SAMPLE_RATE // 2

    def spoiled(part):
        part = part.copy()
        part[:edge] = part[-edge:] = 9
        return part

    cleaned = denoise.clean_speech(np.zeros(180 * SAMPLE_RATE, dtype=np.float32), spoiled)
    assert not cleaned[edge:-edge].any()


def test_empty_recording():
    assert len(denoise.clean_speech(np.zeros(0, dtype=np.float32), lambda part: part)) == 0


def test_denoise_writes_a_wav_for_the_next_stage(tmp_path, monkeypatch):
    samples = tone(1)
    source = denoise.write_wav(tmp_path / "audio.wav", samples)
    monkeypatch.setattr(denoise, "separate_voice", lambda part: part / 2)
    path = denoise.denoise(source, tmp_path / "clean.wav")
    assert np.allclose(read_wav(path), samples / 2, atol=1e-3)
    assert np.allclose(read_wav(source), samples, atol=1e-3)


def test_too_loud_sound_is_limited(tmp_path):
    path = denoise.write_wav(tmp_path / "loud.wav", np.array([2.0, -2.0], dtype=np.float32))
    assert np.allclose(read_wav(path), [1, -1], atol=1e-3)
