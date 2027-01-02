# Backend (Go)

The API uses chi for routing, pgx for PostgreSQL access, and is organized into
`handlers`, `services`, and `repository` packages. It emits JSON structured
logs with a generated `request_id` for each request and returns errors in one
JSON envelope.

With the Compose stack running, the health endpoint is available at
`http://localhost:8081/api/health`. Swagger UI is at
`http://localhost:8081/api/docs`; the OpenAPI document is served at
`http://localhost:8081/api/openapi.yaml`.

The health endpoint checks the PostgreSQL connection. Use `docker compose logs
api` to inspect JSON logs and their `request_id` fields.

Authentication routes are documented in the OpenAPI specification. Organization
registration and login return a 15-minute bearer access token; the 30-day
refresh token is set as an HttpOnly cookie and rotated by `POST /api/auth/refresh`.
The frontend must send requests with credentials enabled. Set a private random
`JWT_SECRET` of at least 32 bytes in `.env` before starting the API (for example,
generate one with `openssl rand -hex 32`). The API rejects a missing secret or
known repository example values before connecting to its dependencies. In
production also set the legal operator's real `CONSENT_OPERATOR_NAME`,
`CONSENT_OPERATOR_BIN`, and `CONSENT_CONTACT_EMAIL`; startup rejects empty or
invalid settings instead of serving consent text that would fail with 503.
Never commit `.env`.
Configure `REDIS_URL`; Redis stores refresh tokens and the 15-minute login
lockout state.
The Nginx gateway adds a Content Security Policy and `X-Frame-Options: DENY`
to its responses.
`PATCH /api/me` updates the authenticated user's name and report language
(`ru` or `en`); email cannot be changed. `GET /api/organization/settings`
returns settings for the caller's own organization. Only its administrator can
`PATCH` the organization's name, type, and positive student pause threshold
(default 5 seconds).

Organization administrators can create seven-day invitations with
`POST /api/invites`. The response contains a one-time `/invite/{token}` link;
`GET /api/invites/{token}` returns the invitation details, and
`POST /api/invites/{token}/accept` creates the invited account and signs it in.
Tokens are stored as SHA-256 hashes and accepted invitations cannot be reused.
Student invitations must reference an unlinked student in the administrator's
organization. Parent invitations require a student ID, and acceptance creates
the parent-student relationship in the same transaction as the account.
Organization administrators can review invitation states with `GET /api/invites`,
list team accounts with `GET /api/team`, and renew an unaccepted invitation with
`POST /api/invites/{invitation_id}/resend`. Resending invalidates the previous
link and returns a fresh link; this API does not send email.

Administrators create student profiles with `POST /api/students`. The profile
can then be referenced by student and parent invitations. `GET /api/students`
lists students with active subjects, teaching languages, and processing/training
consent states. Organization administrators see their organization's roster;
teachers see only students assigned to them through active enrollments,
parents see their linked children, and students see only their own record.

Organization administrators create subjects with `POST /api/subjects`; both
administrators and teachers can list their organization's subjects with
`GET /api/subjects`. Administrators assign a student, a teacher account and a
subject with `POST /api/enrollments`, specifying `teaching_language` as `en` or
`ru`. All three records must belong to the administrator's organization, and
the assigned account must have the teacher role.

Teachers and organization administrators can upload PDF, DOCX, PPTX, TXT, and MD
files up to 20 MiB with `POST /api/subjects/{subject_id}/materials` as
`multipart/form-data` (`file` and `teaching_language`). Files are stored in the
MinIO `materials` bucket and an `extract_topics` task is published to RabbitMQ.
The included Nginx proxy allows request bodies up to 21 MiB to accommodate the
multipart overhead.
`GET /api/subjects/{subject_id}/materials` lists files and processing statuses;
`GET /api/materials/{material_id}` returns status, current processing stage and
the latest processing error when present. Replacing a file
with `PUT /api/materials/{material_id}` marks the prior version `replaced` and
queues the replacement. `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`,
`MINIO_SECRET_KEY`, `MINIO_BUCKET`, `MINIO_USE_SSL`, and `RABBITMQ_URL` configure
these dependencies.

Topics are organization-scoped through their subject. `GET` and `POST
/api/subjects/{subject_id}/topics` list and add topics. A manual topic is
confirmed immediately; a topic linked to `source_material_id` starts as
`suggested` and awaits confirmation. Teachers can confirm with
`POST /api/topics/{topic_id}/confirm`, rename with `PATCH
/api/topics/{topic_id}`, merge with `POST /api/topics/{topic_id}/merge`, or
delete with `DELETE /api/topics/{topic_id}`. Topic responses include `status`,
`source` (`custom` or `material`), the source material ID when applicable, and
the source `location` (page, slide, or section) when available.

`GET /api/students/{student_id}` returns a student profile only when the
authenticated student owns it, the authenticated parent is linked to that
student, or the authenticated teacher has an active enrollment for that
student. Other roles and unrelated students receive the same 404 response.

Parents can manage a linked child's processing and training consent while the
child is under 18; from age 18, the student can manage consent for their own
record through `GET` and `POST /api/students/{student_id}/consents` and
`DELETE /api/students/{student_id}/consents/{type}`. Every grant stores its
text version, timestamp and granting user; revoked grants remain in the
history. A new consent grant replaces any active grant of the same type while
preserving the previous record.

Teachers create a lesson with `POST /api/lessons`, including its enrollment,
date, language, file name, and declared file size. The endpoint requires an
active enrollment and active processing consent, then returns a 15-minute
signed MinIO `PUT` URL. Upload the file directly to that URL using the returned
`Content-Type` header, then call
`POST /api/lessons/{lesson_id}/upload-complete` to verify the object and queue
processing. Supported formats are MP4, MOV, MKV, WEBM, MP3, WAV, M4A, and OGG,
up to 2 GiB. `GET /api/lessons?status=queued` lists the lessons of the authenticated teacher; a student
gets only their own lessons there and a parent only the lessons of their children.
`GET /api/lessons/{lesson_id}` is for the teacher and returns one lesson with its current processing
stage and latest processing error. The API reads ML events from RabbitMQ's durable `ml.events` queue and
stores status, transcript and analysis results transactionally. Repeated
`message_id` values are ignored, and deliveries are acknowledged only after
the database commit. A result that can not be saved marks the lesson or material
`failed`; a failed lesson can be restarted. Both event contract versions 1.1 and 1.2 are accepted.
`GET /api/lessons/{lesson_id}/transcript` returns transcript segments,
`GET /api/lessons/{lesson_id}/analysis` returns the topic assessments and
lesson index with the real names instead of `Teacher` and `Student 1`, and `PATCH /api/lessons/{lesson_id}/topics/{topic_id}` confirms or
changes a topic assessment and recalculates the index; `model_status` keeps the model's answer. Assessment scores are 100/50/0 for
learned/partly learned/not learned; not assessed topics are excluded. Index
colours are red below 50, yellow from 50 through 79, and green from 80.

When an analysis is saved, the API sends a `write_reports` task with the analysis, the
index and the report languages of the readers, and saves the texts from the `reports` result.
The analysis is sent with the labels `Teacher` and `Student 1`. If a student has several parents,
the language of the one who was linked first is used; a student without an account gets the
parent's language, then the teacher's. The lesson stays `completed` during this stage and
after its failure. `GET /api/lessons/{lesson_id}/report` returns the report to the student
or the parent, with the real names and the current indexes; it is 404 until the report is written.
`POST /api/lessons/{lesson_id}/report/retry` orders a report that was not written, or that was written
before the student got a parent.

`PATCH /api/lessons/{lesson_id}/speakers` lets the teacher correct who is who in the transcript. The lesson
is queued again with the corrected roles; a later retry keeps them.

`GET /api/lessons/{lesson_id}/audio` returns a private MinIO playback URL that
expires in 15 minutes. `POST /api/lessons/{lesson_id}/retry` requeues a failed
lesson with a fresh task timestamp. Both endpoints require active processing consent
and the assigned teacher; the student can also get the recording of their own lesson. Configure `MINIO_PUBLIC_ENDPOINT` to an address
reachable by the client; the default in local Compose is `localhost:9000`.
When processing consent is revoked, the API removes the student's audio objects
and `checkpoints/{lesson_id}/` data from the private audio bucket.
The Nginx Content Security Policy allows the matching local origin
`http://localhost:9000`; update its `connect-src` and `media-src` directives to the production
MinIO HTTPS origin when deploying outside local development.

`GET /api/consents/text?language=ru&role=parent` serves the approved consent
copy from `docs/consent/site/{ru,kk,en}.json`, selecting role-specific text.
Set `CONSENT_OPERATOR_NAME`, `CONSENT_OPERATOR_BIN`, and
`CONSENT_CONTACT_EMAIL` in the server environment; the API substitutes these
settings and returns `503` until all are configured. They are intentionally
not stored in Git. Consent grants must include the language and version returned
by this endpoint. A parent can act only for a linked student under 18; a student
can give or withdraw consent only for their own linked record at age 18 or over.

