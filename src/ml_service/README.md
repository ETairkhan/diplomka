# ML service (Python)

Worker that takes lesson-processing jobs from the RabbitMQ queue and runs the pipeline
from the technical specification (section 5.2):

| Stage | Module | Tool |
| --- | --- | --- |
| 1. Preparation | `ml/preprocessing.py` | ffmpeg: mono, 16 kHz, loudness normalization |
| 2. Denoising | `ml/denoise.py` | Demucs (`htdemucs`), chosen by WER from three models |
| 3. Speech recognition | `ml/asr.py`, `ml/language.py` | faster-whisper large-v3 |
| 4. Diarization | `ml/diarization.py` | pyannote.audio |
| 5. LLM analysis | `ml/llm/` | LLM through an adapter, anonymized transcript |

Status:

- Queue messages: done (`ml/contracts.py`, schemas in `docs/contracts/`).
- Stage 0 (ffmpeg) and stage 2 (faster-whisper large-v3): done, with the language of every segment (`ml/language.py`).
- Stage 3 (pyannote + voice check, teacher detection, student pauses): done, results below.
- LLM adapter, anonymiser and JSON check: done (`ml/llm/`), see below. Not yet run with a real key.
- Topics from materials (`ml/topics.py`) and stage 4, the analysis (`ml/analysis.py`): done. Checked on 27.12.2026 with
  `gemini-4-hydrogen` on three role-played dialogues: every answer had valid JSON on the first attempt, and all 6 mistakes
  of the CAP dialogue were found. It is a small check with a short material, not the agreement with teachers (NFR-5.5).
- Queue worker (`ml/worker.py`) and stage 5, the reports (`ml/reports.py`): done, see below.
- Stage 1 (noise reduction with Demucs): done (`ml/denoise.py`), see below.

## Setup

```bash
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r src/ml_service/requirements.txt -r requirements-dev.txt
pip install -r src/ml_service/requirements-models.txt   # torch, Demucs and pyannote, for stages 1 and 3
```

ffmpeg must be installed (`brew install ffmpeg` or `apt install ffmpeg`).

## Noise reduction

`process_lesson` with `denoise: true` runs Demucs after ffmpeg and keeps only the voice. The next stages use the cleaned
sound. With `denoise: false` the stage is skipped and sends no status (FR-5.4). A changed choice repeats the recognition.

The recording is cleaned in parts of 60 s, so a long lesson does not need more memory. The device is CUDA, then the Apple GPU,
then the CPU. The weights are downloaded from Hugging Face at the first use.

Demucs was the best of the three models, but WER did not get lower with it on the test recordings. Results:
[docs/research/denoise-wer.md](../../docs/research/denoise-wer.md).

## Speech recognition from the command line

```bash
cd src/ml_service
python -m ml.asr lesson.mp4 --language auto --out transcript.json   # en | ru | mixed | auto
```

The output is JSON: language, duration and segments, each with its language, words and their time codes in milliseconds.
Settings: `ASR_MODEL` (default `large-v3`), `ASR_DEVICE` (`auto`, `cuda`, `cpu`), `ASR_COMPUTE_TYPE`.
On a CPU use `ASR_MODEL=small` or `turbo` for a quick check: `large-v3` is slow without a GPU.

### Mixed lessons

With `--language mixed` (the default choice for a lesson, FR-4.2) the language is found for every piece of speech, not once
for the file (ADR-003):

1. Silero VAD cuts the lesson at pauses of 0.1 s or more.
2. Whisper gives the language probabilities of each piece; English and Russian are compared.
3. A piece is clear when its probability is 0.6 or more. A piece shorter than 1 s needs 0.8 and a pause of 0.4 s on both
   sides ("Already." as a separate reply). An unclear piece takes the language of the nearest
   clear piece of 1 s or longer.
4. Neighbouring pieces of one language are joined, up to 28 s, and decoded with that language. Pieces with more than 5 s of
   silence between them are not joined, so words do not get time codes inside the silence.

A foreign phrase without a pause around it ("Например, I have lost my keys") stays in the segment of the main language;
Whisper still writes it in its own script. Every piece costs one more run of the Whisper encoder, which is slow on a CPU.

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

On the role-played mixed lesson (two people, 3 min, SR-39) the voice check put one unusual sentence into a cluster of its own
and gave the rest to one speaker. A cluster with under 10 % of the sentences is now ignored and the pyannote labels stay.

Share of words with the right speaker on the three role-played lessons (two people, 3 min each, 26 December 2026,
large-v3; the reference is the script in `research/scenarios/`, only words found in both texts are counted):

| Lesson | Before | After splitting text without full stops | Student's words before | After |
| :-- | --: | --: | --: | --: |
| en-1 | 74.3 % | 96.6 % | 32.4 % | 94.9 % |
| ru-1 | 90.4 % | 97.4 % | 100 % | 100 % |
| mixed-1 | 98.0 % | 99.3 % | 95.1 % | 98.4 % |

Whisper wrote up to two minutes of the dialogue without a full stop, and the whole piece went to one speaker.
Now a change of speaker inside such text starts a new reply (`mark_replies`). This is not DER: it has no
speaker time borders and must be repeated on real lessons.

Known limits: one word at the border of two replies can still go to the neighbour when Whisper lost the full stops; replies shorter than 0.6 s ("Да.", "Thank you.") are too short for a voice check and join the
neighbouring sentence; Whisper may put a teacher's "Отлично." at the end of the student's sentence.

## Language model

All requests go through `LLMAdapter.ask` (`ml/llm/adapter.py`, ADR-002). Settings in `.env`:

| Variable | Value |
| :-- | :-- |
| `LLM_PROVIDER` | `anthropic`, or `openai_compatible` (OpenAI, vLLM and other servers with the same API) |
| `LLM_MODEL` | name of the model, for example `claude-opus-5-6` |
| `LLM_API_KEY` | the key; never commit it |
| `LLM_BASE_URL` | only for `openai_compatible`, for example `http://localhost:8000/v1` |

Gemini works through `openai_compatible` with `https://generativelanguage.googleapis.com/v1beta/openai`. Texts of its free tier
are used to improve Google products: send only test dialogues there, never real lessons.

- Names and contacts are replaced with labels inside `ask`, so a stage can not forget it. The table "label - name" is not sent.
  Nicknames that are not in `SHORT_FORMS` and names of other people are not found.
- An answer that does not fit the schema is asked for again, 3 attempts in total, then `LLMAnswerError`:
  the queue worker must send the status `failed`. `LLMUnavailable` means that the task can be repeated later.
- When a safety filter of a new Claude model declines a request, the API passes it to another Claude model (`fallbacks`).
  The name of the model that really answered is in `Answer.model`.

## Topics from a material

```bash
cd src/ml_service
python -m ml.topics lecture.pdf --text                # only the text with page numbers, no language model
python -m ml.topics lecture.pdf --language ru         # suggested topics, needs the LLM_* settings
```

PDF, DOCX, PPTX, TXT and MD up to 20 MB. A PDF without a text layer (a scan) and a damaged file give a clear error.
The place is a page (PDF), a slide (PPTX) or a section (DOCX, TXT, MD: these files do not store page numbers).
Each suggested topic includes its page, slide or section in the separate `location` field.

## Lesson analysis

```bash
cd src/ml_service
python -m ml.transcript lesson.mp4 --language mixed --out transcript.json
python -m ml.analysis transcript.json --topic "Discriminant" --topic "Vieta's formulas" \
    --material lecture.pdf --teacher "Aliya Nurlanova" --student "Timur Sadykov"
```

For every topic: `learned`, `partly_learned`, `not_learned` or `not_assessed` (not discussed, or too little to judge), with
evidence: time code, exact words of the student, a comment and the place in the material. The index is calculated by the API.

Code rejects an answer and asks again when a topic is missing, a line does not exist, a quote is not in the student's line,
or a status has no evidence. So a report can not contain words the student did not say. The code can not check whether the
status itself is fair: that needs the teacher's ratings (NFR-5.5).

`process_lesson` includes the current materials for the lesson's subject. Each entry provides the MinIO object key and
original file name. The worker reads them from the materials bucket before the analysis. A file that can not be used (a
scan, a deleted file) is left out and the analysis goes on with the others.

## Reports

`write_reports` turns the finished analysis into texts for three readers, each in their own language (FR-9.1, FR-9.2):

| Reader | Result |
| :-- | :-- |
| Teacher | a text with topics, indexes, moments of difficulty and the next steps |
| Student | `title`, `summary` and a short piece of advice for every assessed topic, without marks |
| Parent | a short text without terms; `null` when the student has no linked parent |

Every reader has a request of their own, so a lesson needs two or three. An answer is asked for again when a text
is empty or the student report misses a topic, has an extra one or calls the reader "Student 1". The tone is set only by the prompt: code does not check it.

## Queue worker

```bash
cd src/ml_service
python -m ml.worker          # needs RABBITMQ_URL, MINIO_*, LLM_*, HF_TOKEN, see .env.example
```

It takes tasks from `ml.tasks` and sends events to `ml.events` ([contracts](../../docs/contracts/README.md)).

| Task | Stages | Results |
| :-- | :-- | :-- |
| `extract_topics` | `material_extraction`, `topic_generation` | `topics` |
| `process_lesson` | `audio_preparation`, `denoise_vad` (only with `denoise: true`), `transcription`, `diarization`, `analysis` | `transcript`, then `analysis` |
| `write_reports` | `report_generation` | `reports` |

- A stage has 3 attempts: `processing`, `retrying` (with the number of the next attempt), `completed` or `failed`.
  Errors that a repeat can not fix, for example a scan or no confirmed topics, fail at once.
- Checkpoints are in the audio bucket: `checkpoints/<lesson_id>/<stage>.json`. They hold the transcript, so they must be
  deleted together with the recording (FR-4.7) and when a consent is withdrawn (FR-2.4).
- A task is acknowledged after all its events are saved by RabbitMQ. When it comes twice, the events have the same
  `message_id`, so the API must ignore an event it already has.
- The transcript is sent before the analysis: a failed analysis does not lose it.

Not done yet:

- the API does not send `write_reports` yet;
- vectors for topics and materials are not calculated.
