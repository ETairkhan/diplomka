# WER baseline: large-v3 and turbo

Task SR-36. Requirement NFR-5.1, risk "recognition is worse on real lessons".

Status: **first technical point only.** The pipeline and the script work, and the two models are compared on
public data. The baseline for NFR-5.1 must be measured on 5 lesson recordings with consent (en / ru / mixed);
that part is still open, see "What is left".

## How it was measured

- Script: [research/wer.py](../../research/wer.py). Stage 0 (ffmpeg) and stage 2 (faster-whisper) from the ML service,
  the same code the worker uses. Word time codes on, VAD filter on, beam size 5.
- WER = (substitutions + deletions + insertions) / words in the reference. All words of one language are counted together.
- Before comparing, both texts are lower-cased, `ё` becomes `е` and punctuation is removed.
- RTF (real-time factor) = processing time / audio length. Model loading is not counted.
- Hardware: Apple M5 laptop, CPU only, int8. A GPU (float16) will be much faster; RTF here is not the NFR-1.1 number.
- Date: 14 December 2026. faster-whisper 1.2.1.

## Data

[FLEURS](https://huggingface.co/datasets/google/fleurs) (Google, CC BY 4.0), Russian test set:
30 different sentences, 5.3 minutes, 551 words. The manifest is made by
[research/fleurs_manifest.py](../../research/fleurs_manifest.py). FLEURS is clean read speech by adult speakers,
so it is easier than a lesson: no second speaker, no noise, no switching between languages.

## Results

| Model | Language | Files | Audio, min | Words | WER | RTF (CPU) |
| :-- | :-- | --: | --: | --: | --: | --: |
| large-v3 | ru | 30 | 5.3 | 551 | 2.4 % | 1.01 |
| turbo | ru | 30 | 5.3 | 551 | 2.5 % | 0.90 |
| large-v3 / turbo | en | – | – | – | not measured | – |
| large-v3 / turbo | mixed | – | – | – | not measured | – |

What the errors are:

- Most sentences are recognised without errors by both models.
- The worst sentence (30 %, 3 of 10 words) has a spelling mistake in the reference itself ("В последствие")
  and a rare place name.
- Times and numbers ("10:00") are written differently by the model and the reference.
  For lesson recordings the reference should be written with numbers in words, or numbers should be normalised.

## Conclusion so far

- On clean Russian speech the two models are equal in quality (2.4 % and 2.5 %). Turbo is only about 10 % faster
  on this CPU; on a GPU the difference is expected to be larger, so speed is measured again on the server.
- `large-v3` stays the default (`ASR_MODEL`) until the lesson recordings are measured.

## What is left (SR-36 acceptance)

1. Collect 5 lesson recordings with signed consent: at least one English, one Russian and one mixed, about 10 minutes each.
2. Write the reference text by hand for each one.
3. Run `python research/wer.py research/data/manifest.json --models large-v3 turbo` (instructions in
   [research/README.md](../../research/README.md)) and add the en / ru / mixed rows to the table above.

Recordings and references are kept in `research/data/`, which Git ignores. No audio or personal data is in the repository.
