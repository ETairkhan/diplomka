# ADR-003. Language detection per speech segment for mixed English-Russian lessons

- Status: Proposed (accepted after RQ1 on real recordings)
- Date: December 2026
- Deciders: David Khamitskiy, Tairkhan Yermek, Yermakhan Khamitov

## Context and drivers

Lessons switch between English and Russian inside one 30-second window. The PoC (Section 5) showed that with the language detected once for the file, or once per 30-second window, Russian passages were written as English or other-language text. NFR-5.1 requires WER <= 25 % for mixed speech and FR-6.1 asks for both languages in their own script.

## Options

| Option | Benefits | Drawbacks |
|---|---|---|
| One language per lesson chosen by the teacher | Simple, no detection errors | Mixed lessons lose one language entirely |
| faster-whisper auto / multilingual mode on the whole file | No extra code | Detection per 30 s window; failed in the PoC on a 24 s mixed sample |
| Detect language per VAD or diarization segment and decode each segment with its language (chosen) | Each turn in its own language and script | More decoding calls; short segments may be misdetected |

## Decision and consequences

Segments shorter than a threshold inherit the language of the neighbouring segment of the same speaker. The choice is confirmed or replaced after WER by language is measured on the test set (D2, D5); the teacher's language setting (FR-4.2) remains a fallback.
