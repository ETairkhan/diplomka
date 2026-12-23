# Risk register

Reviewed every sprint for score >= 12, monthly for the rest. Probability level: <=10 % = 1, 11-30 % = 2, 31-50 % = 3, 51-70 % = 4, >70 % = 5. Score = level x impact. Money at 457 KZT/USD (end of November 2026).

| ID | Category | Risk | P | I | Score | Cost if it happens | Owner | Response | Trigger |
|---|---|---|---|---|---|---|---|---|---|
| R01 | Technical | Mixed English-Russian speech recognised poorly: language detected per window, Russian parts written in Latin script (seen in the PoC) -> mixed WER > 25 %, wrong ratings | 60 % | 4 | 16 | 40 h | DK | Mitigate: ADR-003 per-segment detection; measure on the test set in S4; fallback: teacher sets the lesson language, low-confidence segments marked | Mixed WER > 25 % in M1 |
| R03 | Quality | LLM statuses agree with the teacher on < 70 % of topics | 40 % | 5 | 15 | 40 h | DK | Mitigate: control set, 2-3 LLMs (B6), three coarse statuses, evidence with time codes, teacher has the last word; accept and report as a research result | Agreement < 70 % on the control set |
| R04 | Data | Fewer than 20 consented recordings by mid-January | 60 % | 5 | 20 | 30 h | DK | Mitigate: start in S3 with interviewed teachers; consent text ready; each member recruits; fallback: smaller sample with wider confidence intervals | < 8 recordings at end of S3 |
| R06 | Financial / infrastructure | No university GPU server in Kazakhstan: GPU must be rented for about 230 h (research 50 h, pilot 150 h, fine-tuning 30 h) at 2,714.4 KZT/h for one A100 | 40 % | 4 | 12 | 624,000 KZT | DK | Mitigate: request the university server in S3; rent only on demand and stop the VM when idle; batch processing; smaller GPU where it meets NFR-1.1 | No server confirmed by end of S4 |
| R12 | Schedule | MVP not ready in early March | 35 % | 4 | 12 | 80 h | DK | Mitigate: Must load <= 86 %; burn-down reviewed every sprint; cut order for stage 2; simplify screens, not the pipeline | Two sprints in a row with < 80 % of planned hours done |
| R16 | Adoption | Teachers do not trust the ratings (< 70 % left unchanged) | 35 % | 4 | 12 | 20 h | DK | Mitigate: evidence and time codes, Confirm/Change, short onboarding; usability test B9 before coding | Change rate > 30 % in the first pilot week |
| R13 | Team | Project manager overloaded (94 % with stage 2) | 40 % | 3 | 9 | 30 h | Team | Mitigate: T6 and Y12 moved to others; monthly rebalancing; D13 is Should | DK behind by > 10 h in a sprint |
| R10 | Legal | Consent text and privacy policy not reviewed before the pilot (NFR-4.6) | 30 % | 4 | 8 | 20 h | DK | Mitigate: send the texts to the university legal office in S4; prepare them from FR-2 now | No answer by end of S6 |
| R02 | Technical | Processing a 60-min lesson takes more than 30 min on the available GPU (NFR-1.1) | 30 % | 3 | 6 | 20 h | DK | Mitigate: real-time factor per stage logged from S5; B2 turbo model; VAD to skip silence; second worker | RTF of stages 0-3 > 0.4 |
| R18 | Integration | Frontend, backend and ML not yet run together: integration problems found late | 40 % | 3 | 9 | 15 h | TY | Mitigate: first end-to-end run of frontend and backend in the next sprint | Screens not working with the real API |
| R05 | Data | Fewer than 300 training examples for fine-tuning | 50 % | 2 | 6 | scope only | DK | Accept: train on what exists and state the limit (FR-16) | < 150 examples at mid-pilot |
| R08 | Financial | Separate server needed for web services if the university cannot host them: about 50,000 KZT a month for 3 months | 40 % | 2 | 6 | 150,000 KZT | TY | Mitigate: run all containers on the GPU server; staging on a local machine | Hosting refused |
| R14 | Team | A member unavailable for a sprint (illness, exams, holidays) | 25 % | 3 | 6 | 30 h | DK | Mitigate: reduced capacity in S3; code review in pairs; documentation in the repository | Member reports absence |
| R15 | Technical | MinIO Community Edition gets no security updates | 20 % | 3 | 6 | 16 h | TY | Mitigate: S3 API only, pinned image, MinIO closed inside Docker; switch to SeaweedFS by configuration | Security advisory for the pinned image |
| R17 | Integration | Message or API contracts drift between Go, Python and the frontend | 30 % | 3 | 6 | 15 h | TY | Mitigate: JSON schemas tested in CI; TypeScript client generated from OpenAPI | Contract test fails |
| R11 | Legal / privacy | Personal data leaves Kazakhstan or real names reach the LLM | 10 % | 5 | 5 | 30 h | TY | Avoid: real recordings only on the KZ server; anonymiser test M9 in CI; access log; no data in Git | Any name found in LLM request logs |
| R07 | Financial | Cloud LLM cost above the estimate (longer transcripts, retries, 3 runs per test); base estimate about 40,000 KZT (Table 24) | 30 % | 2 | 4 | 80,000 KZT | DK | Mitigate: monthly spending limit in the provider console; token usage logged per lesson; cheaper model for development runs | Spend > 50 % of budget before S8 |
| R09 | Financial | Tenge weakens against the dollar, so USD-priced services cost more | 30 % | 1 | 2 | 4,000 KZT | DK | Accept: 10 % reserve on USD costs | Rate > 500 KZT/USD |

## Review of 23 December 2026 (MTR)

- R04 raised from 15 to 20: there is still no real consented lesson recording. Next step: consent text (SR-40).
- R18 added: the frontend runs on mock data and has not been checked against the backend.
- R01: first WER on role-played lessons is 4.7 % for mixed speech (docs/research/wer-baseline.md); one short recording is not enough to lower the score.
  Per-segment detection is in the code since 24.12 (SR-39): 4.0 % on the same recording, the score stays until real lessons.
- R02: per-segment detection makes recognition about three times slower on a laptop; to be measured on the server.
- R12: sprint 003 closed all 16 cards, two days after its planned end. Score unchanged.
