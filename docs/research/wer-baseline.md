# WER baseline: large-v3 and turbo

Task SR-36. Requirement NFR-5.1, risk "recognition is worse on real lessons".

Status: **first baseline on 3 test lessons plus public data.** The pipeline and the script work, and the two models
are compared on FLEURS (ru) and on three recorded lessons (en / ru / mixed). The lessons are role-played by team members
from a script, not real students, so the numbers are a baseline, not the final NFR-5.1 result. See "What is left".

## How it was measured

- Script: [research/wer.py](../../research/wer.py). Stage 0 (ffmpeg) and stage 2 (faster-whisper) from the ML service,
  the same code the worker uses. Word time codes on, VAD filter on, beam size 5.
- WER = (substitutions + deletions + insertions) / words in the reference. All words of one language are counted together.
- Before comparing, both texts are lower-cased, `ё` becomes `е`, punctuation is removed and the numbers 0-20 become digits
  (the model writes "10", people say "ten").
- RTF (real-time factor) = processing time / audio length. Model loading is not counted.
- Hardware: Apple M5 laptop, CPU only, int8. A GPU (float16) will be much faster; RTF here is not the NFR-1.1 number.
- Dates: 14 December 2026 (FLEURS) and 21 December 2026 (lessons). faster-whisper 1.2.1.

## Data

[FLEURS](https://huggingface.co/datasets/google/fleurs) (Google, CC BY 4.0), Russian test set:
30 different sentences, 5.3 minutes, 551 words. The manifest is made by
[research/fleurs_manifest.py](../../research/fleurs_manifest.py). FLEURS is clean read speech by adult speakers,
so it is easier than a lesson: no second speaker, no noise, no switching between languages.

Three lessons, one per language, about 3 minutes each (8.5 minutes in total). Two team members read a script
(teacher and student, with 5-second student pauses) over a call and recorded it with consent. The recordings are
not in the repository. The scripts are in [research/scenarios/](../../research/scenarios/).

The reference is the script, corrected where the readers changed the words. A correction was made only when both models
heard the same different words (added filler words, a changed day of the week, a missing "okay"). Disputed places
(for example "use" or "used", "verb" or "word") were left as in the script, which makes the WER slightly higher
than the truth. The reference was not typed from listening, so a check by ear is still recommended.

## Results

Lessons (21 December 2026):

| Model | Language | Files | Audio, min | Words | WER | RTF (CPU) |
| :-- | :-- | --: | --: | --: | --: | --: |
| large-v3 | en | 1 | 2.9 | 398 | 5.8 % | 0.68 |
| large-v3 | ru | 1 | 2.7 | 251 | 3.2 % | 1.13 |
| large-v3 | mixed | 1 | 3.0 | 301 | 4.7 % | 0.55 |
| turbo | en | 1 | 2.9 | 398 | 6.0 % | 0.30 |
| turbo | ru | 1 | 2.7 | 251 | 4.8 % | 0.33 |
| turbo | mixed | 1 | 3.0 | 301 | 5.0 % | 0.40 |

Public data, FLEURS (14 December 2026):

| Model | Language | Files | Audio, min | Words | WER | RTF (CPU) |
| :-- | :-- | --: | --: | --: | --: | --: |
| large-v3 | ru | 30 | 5.3 | 551 | 2.4 % | 1.01 |
| turbo | ru | 30 | 5.3 | 551 | 2.5 % | 0.90 |

Errors on the lessons: one test lesson per language is too little to say which model is better; the differences of
1-2 points are one or two words. Typical errors: contractions ("I am" and "I'm"), similar words ("use" and "used"),
and in the mixed lesson an English phrase inside Russian speech (the model wrote "включи потери наши" for
"I have lost my keys. Ключи потеряны"). Both models dropped one English sentence said after a student pause in the
mixed lesson. On the Russian lesson turbo also added a false line at the end ("Субтитры создавал ...") on silence.

What the errors are on FLEURS:

- Most sentences are recognised without errors by both models.
- The worst sentence (30 %, 3 of 10 words) has a spelling mistake in the reference itself ("В последствие")
  and a rare place name.
- Times and numbers ("10:00") are written differently by the model and the reference.
  For lesson recordings the reference should be written with numbers in words, or numbers should be normalised.

## Language per segment (SR-39)

Since 24 December 2026 the `mixed` mode finds the language of every piece of speech (ADR-003); before that it was found for
every 30-second window. The same three lessons, large-v3, all runs on one device (Apple M5 GPU, float16):

| Lesson | Mode | Errors / words | WER | Segments with the wrong language |
| :-- | :-- | --: | --: | --: |
| mixed | `auto` | 13 / 301 | 4.3 % | 7 |
| mixed | `mixed` | 12 / 301 | 4.0 % | 0 |
| en | `en` | 31 / 398 | 7.8 % | 0 |
| en | `mixed` | 19 / 398 | 4.8 % | 0 |
| ru | `ru` | 9 / 251 | 3.6 % | 0 |
| ru | `mixed` | 10 / 251 | 4.0 % | 0 |

- "Wrong language" counts the segments written mostly in the other language. In the mixed lesson three English sentences are said
  inside a Russian phrase without a pause ("Например, I have lost my keys"). Such a segment is counted as Russian in both modes.
- The mixed lesson is not worse than with `auto`. The difference is one word, so it does not prove that the new mode is
  more accurate; the gain is the language of the segments.
- "We have just finished our homework", lost by both models before, is now recognised. "Yet" is still written as "Yes".
- The numbers differ from the CPU table above (en 7.8 % and 5.8 %): float16 and int8 give slightly different texts.
- The `mixed` mode took about three times longer on the Russian lesson (164 s and 56 s), because every piece needs its own run
  of the encoder. This must be measured on the server (NFR-1.1).
- The thresholds were chosen on this mixed lesson, so its result is optimistic. New recordings are needed to confirm them.

## Conclusion so far

- On the three test lessons both models are at 3-6 % WER, close to each other. The mixed lesson is not worse than the
  others on these samples, but it is a single short recording.

- On clean Russian speech the two models are equal in quality (2.4 % and 2.5 %). Turbo is only about 10 % faster
  on this CPU; on a GPU the difference is expected to be larger, so speed is measured again on the server.
- `large-v3` stays the default (`ASR_MODEL`) until the lesson recordings are measured.

## What is left (SR-36 acceptance)

1. Only 3 recordings of about 3 minutes exist instead of 5 of about 10 minutes. Add more, ideally real lessons with
   signed consent and a second teacher or student voice.
2. Check the reference texts by ear (they were corrected from the script and two models, not typed by hand).
3. Run `python research/wer.py research/data/manifest-lessons.json --models large-v3 turbo` again
   (instructions in [research/README.md](../../research/README.md)).

Recordings and references are kept in `research/data/`, which Git ignores. No audio or personal data is in the repository.
