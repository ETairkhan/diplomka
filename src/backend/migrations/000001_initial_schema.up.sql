CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE org_type AS ENUM (
    'tutoring_center',
    'language_school',
    'online_school',
    'other'
);

CREATE TYPE publish_mode AS ENUM (
    'immediate',
    'teacher_approval'
);

CREATE TYPE lang_code AS ENUM ('en', 'ru');
CREATE TYPE user_role AS ENUM ('system_admin', 'org_admin', 'teacher', 'student', 'parent');
CREATE TYPE consent_type AS ENUM ('processing', 'training');
CREATE TYPE topic_status AS ENUM ('suggested', 'confirmed', 'rejected', 'merged');
CREATE TYPE material_status AS ENUM ('uploaded', 'processing', 'ready', 'failed', 'replaced');
CREATE TYPE lesson_lang AS ENUM ('en', 'ru', 'mixed');
CREATE TYPE lesson_status AS ENUM ('uploaded', 'queued', 'processing', 'completed', 'failed');
CREATE TYPE speaker_role AS ENUM ('teacher', 'student', 'unknown');
CREATE TYPE audio_kind AS ENUM ('original', 'cleaned');
CREATE TYPE pipeline_stage AS ENUM (
    'material_extraction',
    'topic_generation',
    'audio_preparation',
    'denoise_vad',
    'transcription',
    'diarization',
    'analysis',
    'report_generation'
);
CREATE TYPE stage_state AS ENUM ('queued', 'processing', 'completed', 'failed', 'retrying');

CREATE TABLE organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    type org_type NOT NULL,
    report_publish_mode publish_mode NOT NULL,
    parents_see_recordings boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    email text NOT NULL,
    password_hash text NOT NULL,
    full_name text NOT NULL,
    report_language lang_code NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_email_not_empty CHECK (btrim(email) <> '')
);

CREATE UNIQUE INDEX users_email_lower_uidx ON users (lower(email));
CREATE INDEX users_organization_id_idx ON users (organization_id);

CREATE TABLE user_roles (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    role user_role NOT NULL
);

CREATE TABLE students (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    user_id uuid UNIQUE REFERENCES users (id) ON DELETE SET NULL,
    full_name text NOT NULL,
    birth_date date NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX students_organization_id_idx ON students (organization_id);

CREATE TABLE invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    "for" user_role NOT NULL,
    student_id uuid REFERENCES students (id) ON DELETE SET NULL,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    created_by uuid NOT NULL REFERENCES users (id),
    accepted_by uuid REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT invitations_token_hash_not_empty CHECK (btrim(token_hash) <> '')
);

CREATE INDEX invitations_organization_id_idx ON invitations (organization_id);
CREATE INDEX invitations_student_id_idx ON invitations (student_id);
CREATE INDEX invitations_created_by_idx ON invitations (created_by);
CREATE INDEX invitations_accepted_by_idx ON invitations (accepted_by);
CREATE INDEX invitations_expires_at_idx ON invitations (expires_at);

CREATE TABLE parent_students (
    parent_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (parent_id, student_id)
);

CREATE INDEX parent_students_student_id_idx ON parent_students (student_id);

CREATE TABLE consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    type consent_type NOT NULL,
    given_by uuid REFERENCES users (id) ON DELETE SET NULL,
    text_version text NOT NULL,
    given_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz
);

CREATE INDEX consents_student_id_type_idx ON consents (student_id, type);
CREATE INDEX consents_given_by_idx ON consents (given_by);

CREATE TABLE subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT subjects_organization_name_key UNIQUE (organization_id, name)
);

CREATE TABLE enrollments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    teacher_id uuid NOT NULL REFERENCES users (id),
    subject_id uuid NOT NULL REFERENCES subjects (id),
    teaching_language lang_code NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    ended_at timestamptz,
    CONSTRAINT enrollments_dates_valid CHECK (ended_at IS NULL OR ended_at >= started_at)
);

CREATE INDEX enrollments_student_id_idx ON enrollments (student_id);
CREATE INDEX enrollments_teacher_id_idx ON enrollments (teacher_id);
CREATE INDEX enrollments_subject_id_idx ON enrollments (subject_id);

CREATE TABLE materials (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id uuid NOT NULL REFERENCES subjects (id),
    uploaded_by uuid REFERENCES users (id) ON DELETE SET NULL,
    file_name text NOT NULL,
    object_key text NOT NULL,
    size_bytes bigint NOT NULL,
    status material_status NOT NULL DEFAULT 'uploaded',
    extracted_text text,
    replaced_by_id uuid REFERENCES materials (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT materials_size_non_negative CHECK (size_bytes >= 0),
    CONSTRAINT materials_not_replaced_by_self CHECK (replaced_by_id IS NULL OR replaced_by_id <> id)
);

CREATE INDEX materials_subject_id_idx ON materials (subject_id);
CREATE INDEX materials_uploaded_by_idx ON materials (uploaded_by);
CREATE INDEX materials_replaced_by_id_idx ON materials (replaced_by_id);

CREATE TABLE material_chunks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id uuid NOT NULL REFERENCES materials (id) ON DELETE CASCADE,
    chunk_no integer NOT NULL,
    location text,
    content text NOT NULL,
    embedding vector(1024),
    CONSTRAINT material_chunks_number_non_negative CHECK (chunk_no >= 0),
    CONSTRAINT material_chunks_material_number_key UNIQUE (material_id, chunk_no)
);

CREATE TABLE topics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id uuid NOT NULL REFERENCES subjects (id) ON DELETE CASCADE,
    name text NOT NULL,
    description text,
    status topic_status NOT NULL DEFAULT 'suggested',
    source_material_id uuid REFERENCES materials (id) ON DELETE SET NULL,
    merged_into_id uuid REFERENCES topics (id) ON DELETE SET NULL,
    embedding vector(1024),
    confirmed_by uuid REFERENCES users (id) ON DELETE SET NULL,
    confirmed_at timestamptz,
    CONSTRAINT topics_not_merged_into_self CHECK (merged_into_id IS NULL OR merged_into_id <> id)
);

CREATE INDEX topics_subject_id_idx ON topics (subject_id);
CREATE INDEX topics_source_material_id_idx ON topics (source_material_id);
CREATE INDEX topics_merged_into_id_idx ON topics (merged_into_id);
CREATE INDEX topics_confirmed_by_idx ON topics (confirmed_by);

CREATE TABLE lessons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id uuid NOT NULL REFERENCES enrollments (id) ON DELETE CASCADE,
    lesson_date date NOT NULL,
    language lesson_lang NOT NULL,
    status lesson_status NOT NULL DEFAULT 'uploaded',
    denoise_enabled boolean NOT NULL DEFAULT true,
    error_message text,
    uploaded_by uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX lessons_enrollment_id_idx ON lessons (enrollment_id);
CREATE INDEX lessons_uploaded_by_idx ON lessons (uploaded_by);

CREATE TABLE speakers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id uuid NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    label text NOT NULL,
    role speaker_role NOT NULL DEFAULT 'unknown',
    is_corrected boolean NOT NULL DEFAULT false,
    CONSTRAINT speakers_lesson_label_key UNIQUE (lesson_id, label)
);

CREATE TABLE transcript_segments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id uuid NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    speaker_id uuid NOT NULL REFERENCES speakers (id) ON DELETE CASCADE,
    start_ms integer NOT NULL,
    end_ms integer NOT NULL,
    text text NOT NULL,
    words jsonb,
    CONSTRAINT transcript_segments_times_valid CHECK (start_ms >= 0 AND end_ms >= start_ms)
);

CREATE INDEX transcript_segments_lesson_timing_idx ON transcript_segments (lesson_id, start_ms);
CREATE INDEX transcript_segments_speaker_id_idx ON transcript_segments (speaker_id);

CREATE TABLE audio_files (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id uuid NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    kind audio_kind NOT NULL,
    object_key text NOT NULL,
    duration_sec integer NOT NULL,
    deleted_at timestamptz,
    CONSTRAINT audio_files_duration_non_negative CHECK (duration_sec >= 0)
);

CREATE INDEX audio_files_lesson_id_idx ON audio_files (lesson_id);

CREATE TABLE processing_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id uuid REFERENCES lessons (id) ON DELETE CASCADE,
    material_id uuid REFERENCES materials (id) ON DELETE CASCADE,
    stage pipeline_stage NOT NULL,
    state stage_state NOT NULL,
    attempt smallint NOT NULL DEFAULT 1,
    message text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT processing_events_source_required CHECK (lesson_id IS NOT NULL OR material_id IS NOT NULL),
    CONSTRAINT processing_events_attempt_positive CHECK (attempt > 0)
);

CREATE INDEX processing_events_lesson_created_idx ON processing_events (lesson_id, created_at);
CREATE INDEX processing_events_material_created_idx ON processing_events (material_id, created_at);
