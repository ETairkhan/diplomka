# Research scripts

Experiments that are not part of the running service. Results go to `docs/research/`.

| Script | What it does |
| :-- | :-- |
| `wer.py` | Word error rate of Whisper models on recordings with a reference text (NFR-5.1) |
| `evaluate.py` | One table: WER, DER and teacher detection with 95 % intervals and the limits (NFR-5.1, 5.3, 5.4) |
| `der.py` | Diarization error rate and the reference "who speaks when" |
| `make_test_dialogue.py` | Synthetic dialogue with exact times, to check DER (macOS only) |
| `denoise_wer.py` | WER without noise reduction and with DeepFilterNet, Demucs and RNNoise (NFR-5.2) |
| `silence.py` | Words that Whisper writes inside long silence (FR-5.3) |
| `fleurs_manifest.py` | Makes a `wer.py` manifest from the public FLEURS test set |
| `scenario_manifest.py` | Makes references and a manifest from lesson scripts in `scenarios/` |
| `scenarios/` | Scripts of test lessons (en, ru, mixed) to read aloud and record |

## Data

Recordings and reference texts are kept in `research/data/`, which Git ignores.
Lesson recordings are personal data: use only recordings with signed consent and never commit them.

A reference text is what was really said, written by hand, without time codes.
`wer.py` lower-cases both texts and removes punctuation before comparing.

## Measuring WER on lesson recordings

1. Put each recording and its reference into `research/data/` (for example `lesson-ru-1.mp4` and `lesson-ru-1.txt`).
2. Write `research/data/manifest.json`:

   ```json
   [
     {"id": "lesson-ru-1", "audio": "research/data/lesson-ru-1.mp4",
      "reference": "research/data/lesson-ru-1.txt", "language": "ru"}
   ]
   ```

3. Run from the repository root (a GPU makes `large-v3` about 10 times faster):

   ```bash
   python research/wer.py research/data/manifest.json --models large-v3 turbo --out research/data/wer.json
   ```

   Add `--decode-as auto` (or `mixed`, `en`, `ru`) to recognise every file in one mode and compare the modes.

4. Copy the table into `docs/research/wer-baseline.md`.

## Comparing noise reduction models

DeepFilterNet has no packages for Python 3.12 and newer, so the comparison needs its own environment with Python 3.11:

```bash
python3.11 -m venv .venv-denoise && source .venv-denoise/bin/activate
pip install "numpy<2" -r src/ml_service/requirements.txt -r src/ml_service/requirements-models.txt \
    deepfilternet==0.5.6 pyrnnoise==0.4.6
python research/denoise_wer.py research/data/manifest-denoise.json --out research/data/denoise-wer.json \
    --noise kitchen=DKITCHEN/ch01.wav cafeteria=PCAFETER/ch01.wav --snr 10 0
python research/silence.py lesson.mp3 DKITCHEN/ch01.wav --languages ru mixed
```

The noise is from [DEMAND](https://zenodo.org/records/1227121) (`DKITCHEN_16k.zip`, `PCAFETER_16k.zip`). A stopped run
continues from `--out`. The cleaned recordings are kept in `research/data/denoise/`, which Git ignores; delete that folder
after a change of a model. Results: [docs/research/denoise-wer.md](../docs/research/denoise-wer.md).

## One table for WER, DER and teacher detection

```bash
python research/evaluate.py research/data/manifest-lessons.json --out research/data/eval.json
python research/evaluate.py --from research/data/eval.json     # print the table again without the models
```

Needs the stage 3 packages and `HF_TOKEN`. For DER an item of the manifest also needs one of:

- `rttm`: a file with the exact times of the speakers (best, made by a person, for example in Audacity or ELAN);
- `dialogue`: the text with `T:` and `S:`; the times are then found from the sound and are approximate.
  `scenario_manifest.py` adds this field; run it again if your manifest is older. It does not overwrite the references.

Results: [docs/research/eval-wer-der.md](../docs/research/eval-wer-der.md).
