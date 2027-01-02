# Database schema

The MVP database is PostgreSQL 16 with the `pgvector` extension. Its first
`golang-migrate` migration creates the 17 core tables from the ER diagram.
Migration `000007` adds the transcript and lesson/topic analysis data needed by
the ML event consumer, and `000008` adds the report texts. Report publishing, knowledge-map, training and stage-2
tables remain out of scope for this migration set.

## Running migrations

The Compose `migrate` service uses `golang-migrate` v4 and mounts
`src/backend/migrations`. Start PostgreSQL and apply the schema from the
repository root:

```sh
docker compose up -d postgres
docker compose run --rm migrate up
```

Roll back all migrations with:

```sh
docker compose run --rm migrate down -all
```

The `down` migration removes all 17 tables, their enum types and the `vector`
extension. `up` can then be run again on the same empty database. The database
user must have permission to create extensions; the Compose PostgreSQL image
(`pgvector/pgvector:pg16`) includes `vector`.

For custom database credentials, use URL-encoded credentials if the password
contains characters reserved by a PostgreSQL connection URL.

## Opening pgAdmin in a browser

The optional pgAdmin container runs only when its profile is enabled. Start
PostgreSQL and pgAdmin, then apply the schema:

```sh
docker compose --profile database-tools up -d postgres pgadmin
docker compose run --rm migrate up
```

Open `http://localhost:5050`. Sign in with `PGADMIN_DEFAULT_EMAIL` and
`PGADMIN_DEFAULT_PASSWORD` from `.env` (defaults: `admin@pgadmin.org` and
`change-me-pgadmin`). Register a server using the PostgreSQL credentials from
`.env`; set the connection host to `postgres` and port to `5432`. The hostname
is `postgres` because pgAdmin connects to PostgreSQL over the Compose network.
The web UI port is bound to localhost only.

## Tables

`PK` means primary key, `FK` means foreign key, and `NULL` means optional.
All UUID primary keys default to `gen_random_uuid()`. Unless noted otherwise,
timestamps are `timestamptz NOT NULL DEFAULT now()`. Foreign keys restrict
deletion by default; the cascades and `SET NULL` cases below are explicit.

### Accounts and access

| Table | Columns |
|---|---|
| `organizations` | `id uuid PK`, `name text`, `type org_type`, `report_publish_mode publish_mode`, `parents_see_recordings boolean DEFAULT false`, `student_pause_seconds double precision DEFAULT 5` (positive and finite), `created_at timestamptz` |
| `users` | `id uuid PK`, `organization_id uuid FK → organizations`, `email text` (case-insensitive unique), `password_hash text`, `full_name text`, `report_language lang_code`, `is_active boolean DEFAULT true`, `created_at timestamptz` |
| `user_roles` | `user_id uuid PK/FK → users`, `role user_role`; deleting a user cascades |
| `invitations` | `id uuid PK`, `organization_id uuid FK → organizations`, `"for" user_role`, `student_id uuid FK → students NULL`, `token_hash text` (unique), `expires_at timestamptz`, `created_by uuid FK → users`, `accepted_by uuid FK → users NULL`, `email text NULL`, `full_name text NULL`; invitation API writes both account fields; nullable for pre-existing rows |
| `students` | `id uuid PK`, `organization_id uuid FK → organizations`, `user_id uuid FK → users NULL` (unique), `full_name text`, `birth_date date`, `created_at timestamptz` |
| `parent_students` | `parent_id uuid PK/FK → users`, `student_id uuid PK/FK → students`, `created_at timestamptz`; deleting either linked record cascades |
| `consents` | `id uuid PK`, `student_id uuid FK → students`, `type consent_type`, `given_by uuid FK → users NULL`, `text_version text`, `given_at timestamptz`, `revoked_at timestamptz NULL`; deleting a student cascades; only one unrevoked consent per student and type |

### Learning structure

| Table | Columns |
|---|---|
| `subjects` | `id uuid PK`, `organization_id uuid FK → organizations`, `name text`, `created_at timestamptz`; `(organization_id, name)` is unique |
| `enrollments` | `id uuid PK`, `student_id uuid FK → students`, `teacher_id uuid FK → users`, `subject_id uuid FK → subjects`, `teaching_language lang_code`, `started_at timestamptz`, `ended_at timestamptz NULL`; deleting a student cascades |
| `materials` | `id uuid PK`, `subject_id uuid FK → subjects`, `uploaded_by uuid FK → users NULL`, `file_name text`, `object_key text`, `size_bytes bigint`, `status material_status`, `extracted_text text NULL`, `replaced_by_id uuid FK → materials NULL`, `created_at timestamptz` |
| `material_chunks` | `id uuid PK`, `material_id uuid FK → materials`, `chunk_no integer`, `location text NULL`, `content text`, `embedding vector(1024) NULL`; `(material_id, chunk_no)` is unique; deleting a material cascades |
| `topics` | `id uuid PK`, `subject_id uuid FK → subjects`, `name text`, `description text NULL`, `location text NULL` (page, slide, or section in the source material), `status topic_status`, `source_material_id uuid FK → materials NULL`, `merged_into_id uuid FK → topics NULL`, `embedding vector(1024) NULL`, `confirmed_by uuid FK → users NULL`, `confirmed_at timestamptz NULL`; deleting a subject cascades |

### Lessons and processing

| Table | Columns |
|---|---|
| `lessons` | `id uuid PK`, `enrollment_id uuid FK → enrollments`, `lesson_date date`, `language lesson_lang`, `status lesson_status`, `denoise_enabled boolean DEFAULT true`, `error_message text NULL`, `uploaded_by uuid FK → users NULL`, `created_at timestamptz`; deleting an enrollment cascades |
| `audio_files` | `id uuid PK`, `lesson_id uuid FK → lessons`, `kind audio_kind`, `object_key text`, `file_name text`, `content_type text`, `size_bytes bigint`, `duration_sec integer`, `deleted_at timestamptz NULL`; `size_bytes` is limited to 2 GiB; deleting a lesson cascades |
| `speakers` | `id uuid PK`, `lesson_id uuid FK → lessons`, `label text`, `role speaker_role`, `is_corrected boolean DEFAULT false`; `(lesson_id, label)` is unique; deleting a lesson cascades |
| `transcript_segments` | `id uuid PK`, `lesson_id uuid FK → lessons`, `speaker_id uuid FK → speakers`, `segment_no integer` (index in the ML result; analysis evidence and pauses refer to it), `start_ms integer`, `end_ms integer`, `language lang_code NULL`, `text text`, `words jsonb NULL`; deleting a lesson or speaker cascades |
| `lesson_transcripts` | `lesson_id uuid PK/FK → lessons`, `language lesson_lang`, `duration_ms bigint`, `pauses jsonb`, `model_version text`, `prompt_version text NULL`, `created_at timestamptz`; deleting a lesson cascades |
| `lesson_analyses` | `lesson_id uuid PK/FK → lessons`, `summary text`, `outside_material jsonb`, `recommendations jsonb`, `lesson_index double precision NULL`, `colour text NULL`, `model_version text`, `prompt_version text NULL`, `created_at timestamptz`, `updated_at timestamptz`; deleting a lesson cascades |
| `lesson_topic_analyses` | `lesson_id uuid FK → lessons`, `topic_id uuid FK → topics`, `title text`, `status text` (`learned`, `partly_learned`, `not_learned`, `not_assessed`), `model_status text` (what the model proposed), `confirmed_by uuid FK → users NULL`, `confirmed_at timestamptz NULL` (set when the teacher confirms or changes the status), `discussed boolean`, `reason text`, `repeated_explanations integer`, `fragments jsonb`, `evidence jsonb`, `score double precision NULL`, `colour text NULL`, `updated_at timestamptz`; `(lesson_id, topic_id)` is the primary key; deleting either parent cascades |
| `lesson_reports` | `lesson_id uuid PK/FK → lessons`, `teacher_text text`, `student_title text`, `student_summary text`, `student_advice jsonb` (array of `topic_id` and `advice`), `parent_text text NULL` (no linked parent), `model_version text`, `prompt_version text NULL`, `created_at timestamptz`; the texts keep the labels `Teacher` and `Student 1`; a new analysis removes the row; deleting a lesson cascades |
| `processing_events` | `id uuid PK`, `lesson_id uuid FK → lessons NULL`, `material_id uuid FK → materials NULL`, `stage pipeline_stage`, `state stage_state`, `attempt smallint DEFAULT 1`, `message text NULL`, `created_at timestamptz`; at least one of `lesson_id` and `material_id` is required |
| `ml_event_receipts` | `message_id uuid PK`, `schema_version text` (`1.1` or `1.2`), `event_type text` (`status` or `result`), `created_at timestamptz`, `received_at timestamptz`; deduplicates acknowledged ML events |

Migration `000004` adds the original-upload metadata and the 2 GiB size limit
to `audio_files`; its down migration removes only those added columns and
constraint.
Migration `000005` adds the organization-specific student pause threshold,
defaulting existing and new organizations to 5 seconds.
Migration `000006` adds source page/slide location to topics. Migration `000007`
adds ML event receipts, transcript language, transcript metadata, and per-lesson
and per-topic analysis results. Migration `000008` adds the lesson reports.

The `embedding` columns use 1024-dimensional vectors as shown in the ER
diagram. The extension is enabled by the initial migration; no vector index is
created yet.

## Enum values

The initial migration defines the following PostgreSQL enum types:

| Type | Values |
|---|---|
| `org_type` | `tutoring_center`, `language_school`, `online_school`, `other` |
| `publish_mode` | `immediate`, `teacher_approval` |
| `lang_code` | `en`, `ru` |
| `user_role` | `system_admin`, `org_admin`, `teacher`, `student`, `parent` |
| `consent_type` | `processing`, `training` |
| `topic_status` | `suggested`, `confirmed`, `rejected`, `merged` |
| `material_status` | `uploaded`, `processing`, `ready`, `failed`, `replaced` |
| `lesson_lang` | `en`, `ru`, `mixed` |
| `lesson_status` | `uploaded`, `queued`, `processing`, `completed`, `failed` |
| `speaker_role` | `teacher`, `student`, `unknown` |
| `audio_kind` | `original`, `cleaned` |
| `pipeline_stage` | `material_extraction`, `topic_generation`, `audio_preparation`, `denoise_vad`, `transcription`, `diarization`, `analysis`, `report_generation` |
| `stage_state` | `queued`, `processing`, `completed`, `failed`, `retrying` |

## Relationships and indexes

Foreign-key columns used for joins and lookups have supporting indexes. The
schema also enforces unique user emails without regard to case, invitation
token hashes, organization/subject names, material chunk numbers per material,
and speaker labels per lesson. Time ranges, non-negative sizes and durations,
positive processing attempts, and non-self topic/material replacement links
are checked by PostgreSQL constraints.

The migration files are the schema source of truth. Update this document and
the ER diagram together when later migrations add the analysis, reports or
stage-2 tables.
