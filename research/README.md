# Research scripts

Experiments that are not part of the running service. Results go to `docs/research/`.

| Script | What it does |
| :-- | :-- |
| `wer.py` | Word error rate of Whisper models on recordings with a reference text (NFR-5.1) |
| `evaluate.py` | One table: WER, DER and teacher detection with 95 % intervals and the limits (NFR-5.1, 5.3, 5.4) |
| `der.py` | Diarization error rate and the reference "who speaks when" |
| `make_test_dialogue.py` | Synthetic dialogue with exact times, to check DER (macOS only) |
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
