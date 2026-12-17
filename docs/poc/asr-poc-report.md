# Proof of concept: speech recognition (risk R01)

Code: `src/ml_service/ml/preprocessing.py`, `src/ml_service/ml/asr.py` (SR-34, PR #15); CI job SR-37 (PR #16).
Spike: `src/ml_service/spikes/mixed_language_spike.py`.
Environment of this run: 2-core CPU, no GPU, faster-whisper 1.2.1, int8, December 2026.

| Check | Result |
|---|---|
| `pytest tests/ml_service` | 40 passed in 5.9 s (includes a real run of the `tiny` model) |
| CLI on `tests/fixtures/audio/tts_en_short.wav` (3.1 s, English) | tiny and base: "Good morning, today we will solve quadratic equations." exact, 8 words with valid time codes, 0.7 s / 1.3 s |
| Synthetic mixed sample (24 s, 3 en + 3 ru sentences), mode `auto` | detected `en` once; Russian written as English or other text; WER 64.4 % (base), 57.6 % (small) |
| Same sample, mode `mixed` | no change (the sample is one 30 s window); WER 59.3 % (base), 57.6 % (small) |
| Same sample, language per VAD segment | English segments WER 15.6 % (base); Russian segments detected as `ru` once in three |
| Russian sentences alone, language fixed to `ru` (small) | unreadable: the espeak-ng Russian voice is not usable test material |

Conclusions:

1. Stages 0 and 2 run from the repository and are covered by automated tests in CI.
2. One language per file or per 30 s window does not work for lessons that switch languages: ADR-003 (language per segment).
3. Russian and mixed accuracy must be measured on the consented test set with large-v3 on the GPU (task D5, sprint S4).
