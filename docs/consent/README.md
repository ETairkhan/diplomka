# Consent texts

Task SR-40. Requirements FR-2.1 - FR-2.4, FR-16.2, NFR-4, NFR-5.

| File | For whom |
| :-- | :-- |
| [consent-ru.md](consent-ru.md) | Parent, adult student or teacher, in Russian |
| [consent-en.md](consent-en.md) | The same text in English |
| [recording-guide-ru.md](recording-guide-ru.md) | Tutors: how to record a lesson, collect the consent and write the reference text |

Status: **draft, not approved yet.** No recording may be collected before the supervisor approves the text.

## Versions

The API stores the version of the text with every consent (`text_version`, FR-2.2). Any change of the meaning gives
a new version, and the consent is asked again.

| Version | Date | What changed |
| :-- | :-- | :-- |
| `1.0-draft` | 24 December 2026 | First text, waiting for the supervisor |

Items of the form and the types in the API:

| Item | `type` in the API | Required |
| :-- | :-- | :-- |
| 1. Processing | `processing` | yes, the upload is blocked without it |
| 2. Quality check (test set) | none, paper form only | no |
| 3. Training | `training` | no |

## Check against the law

Law of the Republic of Kazakhstan No. 94-V "On personal data and their protection", article 8, item 4, lists what a consent
must contain. Read on 24 December 2026 in the [copy on zakon.uchet.kz](https://zakon.uchet.kz/rus/docs/Z1300000094),
which shows changes up to 14 September 2026.

| The law asks for | Where it is in the text |
| :-- | :-- |
| Name and IIN/BIN of the operator | "Who is responsible for the data", **to be filled in** |
| Full name of the person | "Signature" |
| Period of the consent | "Why and for how long" |
| Transfer to third parties, yes or no | "Who can see the data" |
| Transfer abroad, yes or no | "Who can see the data" |
| Publication in open sources, yes or no | "Who can see the data" |
| List of the collected data | "What data is collected" |

After a withdrawal the law gives 15 working days; the project promises 3 (FR-2.4).

This is a check by the team, not a legal opinion. NFR-4.6 still needs a legal review before the pilot.

## Questions for the supervisor

1. Who is the operator: the university or a team member? The name and the IIN/BIN go into the form.
2. Is approval of the university (legal office, ethics) needed before the first recording?
3. Is the period for the test set (until 30 June 2027) right?
4. Is a Kazakh version of the text needed?
5. Is the text without names still personal data when it goes to a cloud model abroad? The law became stricter in 2026.

## Found while writing

- An adult student gives the consent themselves (FR-2.1), but the API accepts it only from a user with the parent role
  (`authorizeParent` in `src/backend/services/consent.go`). This needs a backend task.
- The marks `[неразборчиво]` and `[личные данные]` inside a line are not skipped by the WER script yet. Remove them
  before measuring, or handle them in the test set task (X2 in the project plan).
- The test set must keep audio longer than the 30 days of NFR-4.3, so it has its own item in the form.
