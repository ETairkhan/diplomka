# ADR-005. Checkpoint after each ML stage

- Status: Accepted
- Date: December 2026
- Deciders: David Khamitskiy, Tairkhan Yermek, Yermakhan Khamitov

## Context and drivers

Processing takes minutes and can fail on any stage (GPU memory, LLM timeout). NFR-2.2 asks to resume from the last completed stage, and FR-4.6 gives the teacher a Restart button.

## Options

| Option | Benefits | Drawbacks |
|---|---|---|
| Restart the whole pipeline | Simple | Repeats 20+ minutes of GPU work |
| Keep intermediate results in memory | Fast | Lost on restart |
| Write stage output to MinIO and the stage status to the API (chosen) | Resume and inspect each stage | More storage; outputs deleted with the audio after 30 days |

## Decision and consequences

Each stage reads the previous checkpoint and writes its own; status events update processing_events. This also lets the evaluation scripts read the ASR and diarization outputs for M1-M4.
