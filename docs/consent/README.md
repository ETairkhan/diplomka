# Consent texts

Task SR-40. Requirements FR-2.1 - FR-2.4, FR-16.2, NFR-4, NFR-5.

| File | For whom |
| :-- | :-- |
| [site/](site/) `ru.json`, `kk.json`, `en.json` | Text for the platform: first screen, full text and withdrawal, for each role |
| [consent-ru.md](consent-ru.md) | Paper form for the first test recordings: parent, adult student or teacher, in Russian |
| [consent-en.md](consent-en.md) | The same text in English |
| [recording-guide-ru.md](recording-guide-ru.md) | Tutors: how to record a lesson, collect the consent and write the reference text |

Status: **approved by the supervisor on 24 December 2026** (reported by David Khamitskiy).

## Versions

The API stores the version of the text with every consent (`text_version`, FR-2.2). Any change of the meaning gives
a new version, and the consent is asked again.

| Version | Date | What changed |
| :-- | :-- | :-- |
| `1.0` | 24 December 2026 | First paper form, approved by the supervisor |
| `web-1.0` | 24 December 2026 | First text for the platform, approved by the supervisor |

Items of the form and the types in the API:

| Item | `type` in the API | Required |
| :-- | :-- | :-- |
| 1. Processing | `processing` | yes, the upload is blocked without it |
| 2. Quality check (test set) | none, paper form only | no |
| 3. Training | `training` | no |

## Text for the platform

For the consent screens (SR-46, Figma A4, P4 and P4C). The three files have the same keys:

- `screen`: the first screen with the short list, two checkboxes and buttons;
- `fullText`: opens by the link "Full text of the consent";
- `withdraw`: the window that confirms the withdrawal.

A value is one text for everybody or an object with the texts for `parent`, `student` (18 or over) and `teacher`.
`{{student}}`, `{{signer}}`, `{{operator}}`, `{{operatorId}}`, `{{contactEmail}}`, `{{version}}` and `{{date}}` are filled in by
the program; the contact phone and e-mail stay out of Git, because the repository is public. The checkboxes are the types `processing` and `training`.

The version of these texts is `web-1.0`. There is no signature and no test set item: they are only in the paper form.
The terms of the Kazakh text follow the Kazakh version of Law No. 94-V. A native speaker must still read it before use.

## Check against the law

Law of the Republic of Kazakhstan No. 94-V "On personal data and their protection", article 8, item 4, lists what a consent
must contain. Read on 24 December 2026 in the [copy on zakon.uchet.kz](https://zakon.uchet.kz/rus/docs/Z1300000094),
which shows changes up to 14 September 2026.

| The law asks for | Where it is in the text |
| :-- | :-- |
| Name and IIN/BIN of the operator | "Who is responsible for the data", filled in: Astana IT University, BIN 190240014589 |
| Full name of the person | "Signature" |
| Period of the consent | "Why and for how long" |
| Transfer to third parties, yes or no | "Who can see the data" |
| Transfer abroad, yes or no | "Who can see the data" |
| Publication in open sources, yes or no | "Who can see the data" |
| List of the collected data | "What data is collected" |

After a withdrawal the law gives 15 working days; the project promises 3 (FR-2.4).

This is a check by the team, not a legal opinion. NFR-4.6 still needs a legal review before the pilot.

## Questions and answers

Answers received from David Khamitskiy on 24 December 2026:

1. The operator is Astana IT University. Its BIN goes into the form, not the IIN of a team member.
2. Approval of the university before the first recording is not needed.
3. The period for the test set (until 30 June 2027) is right.
4. If a teacher withdraws the consent, their past lessons are not deleted; only new uploads stop.

Still open:

1. Does the university agree to be named as the operator?
2. Is a Kazakh version of the paper form needed too? The platform text has one.
3. Is the text without names still personal data when it goes to a cloud model abroad? The law became stricter in 2026.
4. Does the law allow keeping past lessons with the teacher's voice after the teacher withdraws? Article 8, item 7 asks to
   stop the processing within 15 working days or to give a reasoned refusal. To check in the legal review (NFR-4.6).

## Found while writing

- The specification asks for the consent of a parent or an adult student (FR-2.1). The consent of a teacher is our addition,
  because the teacher's voice is recorded too; the API and the screens do not have it yet.
- The site has only Russian now (`src/frontend/src/locales/ru.json`), and a Kazakh interface is planned after the MVP.
- An adult student gives the consent themselves (FR-2.1), but the API accepts it only from a user with the parent role
  (`authorizeParent` in `src/backend/services/consent.go`). This needs a backend task.
- The marks `[неразборчиво]` and `[личные данные]` inside a line are not skipped by the WER script yet. Remove them
  before measuring, or handle them in the test set task (X2 in the project plan).
- The test set must keep audio longer than the 30 days of NFR-4.3, so it has its own item in the form.
