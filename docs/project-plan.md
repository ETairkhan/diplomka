# Project plan: effort estimate and sprint plan

Three-point estimates in hours; E = (O + 4M + P) / 6. Capacity: 15 h a week per member, S3 = 20 h (New Year break), S4-S11 = 30 h each.

## Sprints

| Sprint | Period | Capacity / person | Goal |
|---|---|---|---|
| S1 | Oct 2026 (done) | - | Analysis, requirements, design documents, prototype |
| S2 | 1st half of Dec 2026 (done) | - | Infrastructure, DB schema, API skeleton, login, CI, frontend stack, queue contracts, ASR proof of concept |
| S3 | 2nd half of Dec 2026 - early Jan 2027 | 20 | Invitations and consent end to end; per-segment language detection; consented recordings start; usability test of the prototype; PA2 |
| S4 | 1st half of Jan 2027 | 30 | Materials and topics; lesson upload to MinIO; denoise and diarization; test set complete; first WER/DER |
| S5 | 2nd half of Jan 2027 | 30 | Pipeline stages 0-3 through the queue on the GPU server; evaluation scripts; topic extraction; LLM adapter |
| S6 | 1st half of Feb 2027 | 30 | LLM analysis and cloud LLM comparison; index and knowledge map; teacher report page |
| S7 | 2nd half of Feb 2027 | 30 | Reports for three roles; deployment on the KZ server; load and security tests; trial fine-tuning |
| S8 | 1st half of Mar 2027 | 30 | Integration and MVP acceptance (S1-S9); pilot starts |
| S9 | 2nd half of Mar 2027 | 30 | Pilot; control set; stage 2: question bank and tests |
| S10 | 1st half of Apr 2027 | 30 | Pilot ends; stage 2: tests, notifications; fine-tuning on teachers' corrections |
| S11 | 2nd half of Apr 2027 | 30 | Stage 2 acceptance (S10-S12); final measurements; model comparison report |

## Tasks

| ID | Task | Owner | O | M | P | E (PERT) | Sprint | Priority | Requirements | Depends on |
|---|---|---|---|---|---|---|---|---|---|---|
| D1 | Collect at least 20 consented lesson recordings (+3-5 Kazakh) and the control-set ratings instruction | DK | 12 | 16 | 24 | 16.7 | S3-S4 | Must | Test set, FR-16.2 | consent text |
| D2 | ASR stage: per-segment language detection for mixed speech, word time codes (from the PoC) | DK | 10 | 16 | 26 | 16.7 | S3 | Must | FR-6.1, NFR-5.1 | PoC (done) |
| D3 | Denoise + VAD: compare DeepFilterNet, Demucs, RNNoise by WER (dWER) | DK | 10 | 16 | 28 | 17.0 | S4 | Must | FR-5.2-5.4, NFR-5.2 | D1 |
| D4 | Diarization, merge with words, teacher detection, pauses and repeats | DK | 14 | 22 | 36 | 23.0 | S4 | Must | FR-6.2-6.6, NFR-5.3-5.4 | D2 |
| D5 | Evaluation scripts: text normalisation, WER, DER, bootstrap CI; RQ1 results table | DK | 8 | 12 | 20 | 12.7 | S4-S5 | Must | NFR-5.1-5.4 | D1, D2, D4 |
| D6 | Material text extraction, topic proposal, embeddings for topic matching | DK | 10 | 16 | 26 | 16.7 | S5 | Must | FR-3.5, FR-7.1 | T3 |
| D7 | Anonymiser, LLM adapter, JSON schema validation and retries | DK | 8 | 12 | 20 | 12.7 | S5 | Must | FR-7.5-7.7, NFR-4.2 | - |
| D8 | Stage 4 analysis prompts; comparison of 2-3 cloud LLMs on the control set (B6) | DK | 16 | 26 | 40 | 26.7 | S5-S6 | Must | FR-7.1-7.4, FR-7.8, NFR-5.5-5.6 | D5, D6, D7 |
| D11 | Trial QLoRA fine-tuning on MathDial / NCTE and comparison with the base model | DK | 12 | 20 | 34 | 21.0 | S7 | Must | FR-16.0 | GPU 24 GB |
| D12 | Pilot: 2-3 teachers, control-set rating, time diary, questionnaires, SUS | DK | 10 | 16 | 24 | 16.3 | S8-S10 | Must | NFR-5.8, C6 | X1, legal check |
| D13 | Fine-tuning on teachers' corrections; base vs fine-tuned vs cloud comparison | DK | 14 | 22 | 36 | 23.0 | S10-S11 | Should | FR-16.3-16.6, NFR-5.7 | D12, >=300 examples |
| D14 | Project management: weekly supervisor meeting log, board review, PA reports | DK | 14 | 18 | 24 | 18.3 | S3-S11 | Must | - | - |
| T1 | Invitations, roles, parent-student links, server-side access checks | TY | 12 | 18 | 28 | 18.7 | S3 | Must | FR-1.2-1.4, NFR-3.4 | SR-26 (done) |
| T2 | Consent module: processing and training consent, upload block, withdrawal | TY | 6 | 10 | 16 | 10.3 | S3 | Must | FR-2.1-2.4, NFR-4.4 | T1 |
| T3 | Subjects, enrolments, materials upload, topic list confirmation API | TY | 12 | 18 | 28 | 18.7 | S4 | Must | FR-3.1-3.7 | T1 |
| T4 | Lesson upload: presigned URLs, metadata, video deletion, 30-day audio deletion | TY | 12 | 18 | 30 | 19.0 | S4 | Must | FR-4.1-4.4, FR-4.7, NFR-3.5-3.6 | T2 |
| T5 | Pipeline orchestrator: publish tasks, consume events, statuses, restart | TY | 12 | 18 | 28 | 18.7 | S5 | Must | FR-4.5-4.6, NFR-2.1-2.3 | T4, SR-33 (done) |
| T6 | ML worker queue integration: consumer, checkpoints, 3 retries (with DK) | TY | 10 | 14 | 22 | 14.7 | S5-S6 | Must | NFR-2.2-2.3, NFR-7.6 | T5, D2 |
| T7 | Analysis storage, index and knowledge map, history, confirm/change, training examples | TY | 16 | 24 | 36 | 24.7 | S6 | Must | FR-8.1-8.2, FR-8.6-8.7, FR-16.1 | D8 |
| T8 | Reports storage, real names back, role views API, signed links for the player | TY | 12 | 18 | 28 | 18.7 | S6-S7 | Must | FR-9.1-9.4, FR-11-13 | T7 |
| T9 | Admin monitoring: queue and errors, model and prompt versions | TY | 6 | 8 | 14 | 8.7 | S7 | Must | FR-15.2-15.3 | T5 |
| T10 | Deployment on the KZ server: nginx HTTPS, backups, uptime monitor | TY | 10 | 14 | 24 | 15.0 | S7 | Must | NFR-2.4-2.5, NFR-3.1, NFR-4.1 | GPU/server access |
| T11 | Load, reliability and security tests (k6, restarts, OWASP ZAP) | TY | 10 | 16 | 24 | 16.3 | S7-S8 | Must | NFR-1.3, NFR-2, NFR-3 | T10 |
| T12 | Stage 2: question bank, test assembly, automatic check, index with T | TY | 20 | 30 | 46 | 31.0 | S9-S10 | Should | FR-10.1-10.8 | X1 |
| T13 | Stage 2: stuck topics, risk level, notifications, weekly summary | TY | 12 | 18 | 28 | 18.7 | S10-S11 | Should | FR-8.3-8.5, FR-9.5, FR-14.1 | T12 |
| Y1 | Organisation admin screens: team, invitations, settings | YK | 8 | 12 | 18 | 12.3 | S3 | Must | FR-1.2 | SR-29 (done) |
| Y2 | Invitation, registration and consent screens | YK | 6 | 8 | 12 | 8.3 | S3 | Must | FR-1.3, FR-2.1-2.3 | T2 |
| Y3 | Materials and topic confirmation screens | YK | 10 | 14 | 22 | 14.7 | S4 | Must | FR-3.4-3.7 | T3 |
| Y4 | Upload page with progress; lessons and status page with polling and Restart | YK | 10 | 16 | 24 | 16.3 | S4-S5 | Must | FR-4.1-4.6 | T4, T5 |
| Y5 | Teacher report page: waveform player, time codes, Confirm / Change | YK | 18 | 26 | 40 | 27.0 | S5-S6 | Must | FR-8.7, FR-9.3-9.4 | T7, T8 |
| Y6 | Transcript page with roles and speaker relabelling | YK | 8 | 12 | 18 | 12.3 | S6 | Must | FR-6.4, FR-6.7 | D4 |
| Y7 | Student list, student card and knowledge map | YK | 10 | 14 | 22 | 14.7 | S6 | Must | FR-8.2, FR-11.1, FR-11.5 | T7 |
| Y8 | Student and parent cabinets | YK | 12 | 18 | 28 | 18.7 | S7 | Must | FR-12.1-12.2, FR-13.1-13.3 | T8 |
| Y9 | Playwright E2E S1-S9, 360 px layout, accessibility checks | YK | 14 | 20 | 32 | 21.0 | S7-S8 | Must | NFR-6.1-6.5 | Y1-Y8 |
| Y10 | Usability test of the Figma prototype with 3-5 users (B9) | YK | 6 | 8 | 12 | 8.3 | S3 | Must | C6 | - |
| Y11 | Stage 2 screens: tests, index chart, notifications | YK | 20 | 28 | 42 | 29.0 | S9-S11 | Should | FR-10.7, FR-8.3, FR-14.1 | T12, T13 |
| Y12 | Report writer (stage 5) prompts for three readers, parent term list (with DK) | YK | 6 | 10 | 16 | 10.3 | S6 | Must | FR-9.1-9.2, NFR-6.4 | D8 |
| Y13 | Typed API client from OpenAPI; switch from mock API to the real API | YK | 6 | 10 | 16 | 10.3 | S7 | Must | NFR-7.2 | T8 |
| X1 | Integration and MVP acceptance on real recordings (each member) | ALL | 10 | 14 | 20 | 14.3 | S8 | Must | S1-S9 | all MVP tasks |
| X2 | Reference transcripts and speaker labels for the test set (each member) | ALL | 8 | 10 | 14 | 10.3 | S4 | Must | NFR-5.1, NFR-5.3 | D1 |

## Load

| Member | Must | Must + Should | Capacity |
|---|---|---|---|
| David Khamitskiy | 222 h | 245 h | 260 h |
| Tairkhan Yermek | 208 h | 258 h | 260 h |
| Yermakhan Khamitov | 199 h | 228 h | 260 h |

Stage 2 (Should) items are cut first in this order: notifications and weekly summaries, index chart and risk, question bank import, tests.

![Sprint plan](gantt.png)
