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
- Stage 3 (pyannote + voice check, teacher detection, student pauses): done, results below.
- Stages 1, 4 and 5: not connected yet.

## Setup

```bash
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r src/ml_service/requirements.txt -r requirements-dev.txt
pip install -r src/ml_service/requirements-models.txt   # torch + pyannote, only for stage 3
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

## Transcript with speakers

```bash
cd src/ml_service
python -m ml.transcript lesson.mp4 --language mixed --out transcript.json
```

Prints `Teacher  01:02  text` lines and marks student pauses. Before the first run:

1. Accept the terms of `pyannote/speaker-diarization-3.1` and `pyannote/segmentation-3.0` on huggingface.co.
2. Create a read token and put it into `HF_TOKEN` in `.env` (docker compose reads it).
   For the command line, export it: `set -a; source ../../.env; set +a`.

pyannote gives the speaker turns. Because it can glue quick exchanges into one turn, every sentence is then
checked by its own voice vector (`wespeaker-voxceleb-resnet34-LM`, two clusters). The teacher is the speaker with the larger score: half their share of speech time plus half their share
of questions. A pause is `STUDENT_PAUSE_SECONDS` (5 by default) or more between the teacher and the student's answer.

### Results on test recordings (SR-35)

Run on 14-21 December 2026, large-v3 on CPU, language `auto` or `en`. All recordings are synthetic
(macOS text-to-speech), so they hold no personal data. Real lessons are still to be checked.

| Recording | Voices | Teacher found | Notes |
| :-- | :-- | :-- | :-- |
| Solar system, ru, 78 s | 2 distinct voices | yes | every question / answer pair is split correctly |
| Water cycle, ru, 76 s | 2 distinct voices | yes | correct; a short "Отлично." stays at the end of the student's sentence |
| Quadratic equations, en, 52 s (`research/make_test_dialogue.py`) | Samantha / Daniel | yes | correct; a short "Thank you." joins the teacher's segment |
| Neural networks, ru, 83 s | one voice, pitch shifted | role right, speakers not separated | models can not tell a pitch-shifted copy of one voice apart: 96 % of speech goes to one speaker |

Known limits: replies shorter than 0.6 s ("Да.", "Thank you.") are too short for a voice check and join the
neighbouring sentence; Whisper may put a teacher's "Отлично." at the end of the student's sentence.
