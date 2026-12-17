# ML service (Python)

Worker that takes lesson-processing jobs from the RabbitMQ queue and runs the pipeline
from the technical specification (section 5.2):

| Stage | Module | Tool |
| --- | --- | --- |
| 1. Preparation | `ml/preprocessing.py` | ffmpeg: mono, 16 kHz, loudness normalization |
| 2. Denoising | `ml/denoise.py` | DeepFilterNet / Demucs / RNNoise (chosen by comparison) |
| 3. Speech recognition | `ml/asr.py` | faster-whisper large-v3 |
| 4. Diarization | `ml/diarization.py` | pyannote.audio |
| 5. LLM analysis | `ml/llm/` | LLM through an adapter, anonymized transcript |

Status:

- Queue messages: done (`ml/contracts.py`, schemas in `docs/contracts/`).
- Stage 0 (ffmpeg) and stage 2 (faster-whisper large-v3): done.
- Stages 1, 3 and 5: not connected yet.

## Setup

```bash
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r src/ml_service/requirements.txt -r requirements-dev.txt
```

ffmpeg must be installed (`brew install ffmpeg` or `apt install ffmpeg`).

## Speech recognition from the command line

```bash
cd src/ml_service
python -m ml.asr lesson.mp4 --language auto --out transcript.json   # en | ru | mixed | auto
```

The output is JSON: language, duration and segments, each with words and their time codes in milliseconds.
Settings: `ASR_MODEL` (default `large-v3`), `ASR_DEVICE` (`auto`, `cuda`, `cpu`), `ASR_COMPUTE_TYPE`.
On a CPU use `ASR_MODEL=small` or `turbo` for a quick check: `large-v3` is slow without a GPU.

Audio of lessons is personal data (including minors). It is never stored in the repository.
