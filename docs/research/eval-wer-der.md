# WER and DER with confidence intervals

Task SR-57. Requirements NFR-5.1, NFR-5.3, NFR-5.4, NFR-7.7. Measured on 27 December 2026.

Status: **the scripts are ready, the numbers are preliminary.** There are only three recordings of about 3 minutes,
role-played by team members from a script. They are not real lessons and not the final result.

## Results

| Speech | Recordings | Audio, min | WER (95 % CI) | WER limit | DER of the transcript (95 % CI) | DER of pyannote alone (95 % CI) | DER limit | Teacher found |
| :-- | --: | --: | :-- | --: | :-- | :-- | --: | --: |
| English | 1 | 2.9 | 7.8 % (5.1-10.7\*), ok | 15 % | 14.9 % (10.7-20.8\*), preliminary: ok | 6.4 % (2.6-12.1\*), preliminary: ok | 20 % | 1 of 1 |
| Russian | 1 | 2.7 | 3.6 % (1.5-6.0\*), ok | 20 % | 18.0 % (12.2-25.1\*), preliminary: ok | 16.4 % (9.9-24.4\*), preliminary: ok | 20 % | 1 of 1 |
| mixed | 1 | 3.0 | 4.0 % (1.7-6.5\*), ok | 25 % | 12.8 % (8.6-17.7\*), preliminary: ok | 11.8 % (7.9-16.6\*), preliminary: ok | 20 % | 1 of 1 |

\* Fewer than 5 recordings: the interval is over sentences and replies of these recordings only. It does not show how much other lessons may differ.

Preliminary: the times of the reference come from the sound and the script, not from a person. DER changes with the silence level (`der.SILENCE`).

Teacher found in 3 of 3 recordings = 100 % (95 % CI 44-100 %); the limit is 95 %, too few recordings to confirm.

| Recording | WER | DER | missed | false alarm | wrong speaker | DER of pyannote | Times of the reference | Replies without time | Processing / audio |
| :-- | --: | --: | --: | --: | --: | --: | :-- | --: | --: |
| en-1 | 7.8 % | 14.9 % | 2.6 % | 9.5 % | 2.8 % | 6.4 % | approximate | 0 | 0.74 |
| ru-1 | 3.6 % | 18.0 % | 7.8 % | 8.1 % | 2.1 % | 16.4 % | approximate | 0 | 0.95 |
| mixed-1 | 4.0 % | 12.8 % | 9.4 % | 3.2 % | 0.3 % | 11.8 % | approximate | 0 | 2.06 |

WER is far below the limits. "Wrong speaker" is 0.3-2.8 % of the speech time. The rest of the DER is about the borders of
speech: missed quiet sounds, and time codes of Whisper that stretch words over pauses (this is why the transcript is worse
than pyannote alone). The synthetic dialogue with exact times shows the same: pyannote 0.0 %, transcript 14.7 %, wrong speaker
0.9 %.

## Can the DER be trusted

The calculation, yes:

- an example counted by hand (4 s of errors in 20 s = 20 %) and simple cases are in the tests;
- on 40 random examples the result is the same as in `pyannote.metrics`;
- on a synthetic dialogue with exact times the reference made from the sound has an error of 0 %. The first version took the
  times from Whisper and had an error of 15 %, so it was replaced.

The numbers of the three lessons, only roughly. The times of their reference are not marked by a person, and the DER
depends on the level below which the sound counts as silence:

| Recording | DER of the transcript at 1.5 / 3 / 6 % | DER of pyannote alone at 1.5 / 3 / 6 % |
| :-- | :-- | :-- |
| en-1 | 13.0 / 14.9 / 17.8 % | 8.7 / 6.4 / 6.6 % |
| ru-1 | 18.7 / 18.0 / 19.9 % | 20.9 / 16.4 / 12.9 % |
| mixed-1 | 23.9 / 12.8 / 9.7 % | 23.6 / 11.8 / 8.8 % |

With the lowest level two of the three recordings are above 20 %, so NFR-5.3 is not proven. The table uses 3 %, chosen before
this comparison.

## How it was measured

- One command, see [research/README.md](../../research/README.md). It runs stages 0, 2 and 3 of the ML service.
  For the table of the lessons the saved output of these stages was scored again after the reference was improved.
- WER: as in [wer-baseline.md](wer-baseline.md). The values are the same as on 24 December (7.8, 3.6 and 4.0 %).
- DER = (missed + false alarm + wrong speaker) / speech time, collar 0.25 s as in `pyannote.metrics`, overlaps are counted.
- Teacher: the speaker marked as the teacher talks mostly in the teacher's replies.
- 95 % interval: bootstrap, 1,000 samples. The verification plan samples recordings, but with one recording per language this
  is impossible, so sentences and replies are sampled (\*). From 5 recordings per language the script samples recordings.
- For the teacher the Wilson interval is used: a bootstrap of 3 right answers of 3 would give "100-100 %".

## What is left

1. At least 5 recordings per language. To confirm the teacher limit (95 %), 73 recordings without a mistake are needed (interval above 95 %).
2. Mark the speakers of 2 or 3 recordings by hand (`rttm`), so that the DER does not depend on the silence level.
3. Repeat on the target server.

## Versions and parameters

```json
{
  "date": "2026-12-27",
  "commit": "7840667 (SR-35) + the scripts of SR-57",
  "models": {
    "Systran/faster-whisper-large-v3": "edaa852ec7e1",
    "pyannote/speaker-diarization-3.1": "84fd25912480",
    "pyannote/segmentation-3.0": "e66f3d3b9eb0",
    "pyannote/wespeaker-voxceleb-resnet34-LM": "837717ddb9ff"
  },
  "packages": {
    "faster-whisper": "1.2.1",
    "ctranslate2": "4.9.3",
    "pyannote.audio": "3.3.2",
    "torch": "2.8.0"
  },
  "asr": {
    "device": "mps",
    "compute_type": "float16",
    "word_timestamps": true,
    "beam_size": 5,
    "condition_on_previous_text": false
  },
  "diarization": {
    "min_speakers": 1,
    "max_speakers": 2,
    "MAX_SENTENCE_MS": 10000,
    "MIN_REPLY_WORDS": 3,
    "SAME_VOICE": 0.8
  },
  "der": {
    "collar_ms": 250,
    "reply_pause_ms": 500,
    "silence": 0.03
  },
  "bootstrap": {
    "samples": 1000,
    "seed": 57,
    "min_recordings": 5
  }
}
```
