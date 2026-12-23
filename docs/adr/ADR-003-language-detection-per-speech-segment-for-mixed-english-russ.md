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

Implemented in SR-39 (`src/ml_service/ml/language.py`). VAD cuts the speech at pauses of 0.1 s or more, Whisper compares English and Russian for every piece, and neighbouring pieces of one language are decoded together.

A short or unclear piece inherits the language of the nearest clear long piece in time. The first idea was to take the neighbour of the same speaker, but the speakers are known only after stage 3, which runs after recognition.

Consequences:

- Every transcript segment carries `language` (`en`, `ru` or null); the queue contract became version 1.1.
- The table `transcript_segments` has no language column yet; it is needed when the API starts to save transcripts (T5).
- A foreign phrase said without a pause stays in the segment of the main language.
- Every piece costs one more run of the Whisper encoder: recognition of a test lesson took about three times longer. The time on the GPU server is still to be measured (NFR-1.1).
- The thresholds were chosen on one role-played lesson. They are confirmed or changed after WER by language is measured on the test set (D1, D5).
- The teacher's language setting (FR-4.2) remains a fallback: `en` and `ru` switch the detection off.
