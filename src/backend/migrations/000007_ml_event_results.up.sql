CREATE TABLE ml_event_receipts (
    message_id uuid PRIMARY KEY,
    schema_version text NOT NULL CHECK (schema_version IN ('1.1', '1.2')),
    event_type text NOT NULL CHECK (event_type IN ('status', 'result')),
    created_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lesson_transcripts (
    lesson_id uuid PRIMARY KEY REFERENCES lessons (id) ON DELETE CASCADE,
    language lesson_lang NOT NULL,
    duration_ms bigint NOT NULL CHECK (duration_ms >= 0),
    pauses jsonb NOT NULL DEFAULT '[]'::jsonb,
    model_version text NOT NULL,
    prompt_version text,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE transcript_segments
    ADD COLUMN language lang_code,
    ADD COLUMN segment_no integer NOT NULL DEFAULT 0 CHECK (segment_no >= 0);

CREATE TABLE lesson_analyses (
    lesson_id uuid PRIMARY KEY REFERENCES lessons (id) ON DELETE CASCADE,
    summary text NOT NULL DEFAULT '',
    outside_material jsonb NOT NULL DEFAULT '[]'::jsonb,
    recommendations jsonb NOT NULL DEFAULT '[]'::jsonb,
    lesson_index double precision,
    colour text,
    model_version text NOT NULL,
    prompt_version text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT lesson_analyses_index_range
        CHECK (lesson_index IS NULL OR (lesson_index >= 0 AND lesson_index <= 100)),
    CONSTRAINT lesson_analyses_colour_valid
        CHECK (colour IS NULL OR colour IN ('red', 'yellow', 'green'))
);

CREATE TABLE lesson_topic_analyses (
    lesson_id uuid NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    topic_id uuid NOT NULL REFERENCES topics (id) ON DELETE CASCADE,
    title text NOT NULL,
    status text NOT NULL CHECK (status IN ('learned', 'partly_learned', 'not_learned', 'not_assessed')),
    model_status text NOT NULL CHECK (model_status IN ('learned', 'partly_learned', 'not_learned', 'not_assessed')),
    confirmed_by uuid REFERENCES users (id) ON DELETE SET NULL,
    confirmed_at timestamptz,
    discussed boolean NOT NULL,
    reason text NOT NULL DEFAULT '',
    repeated_explanations integer NOT NULL DEFAULT 0 CHECK (repeated_explanations >= 0),
    fragments jsonb NOT NULL DEFAULT '[]'::jsonb,
    evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
    score double precision,
    colour text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (lesson_id, topic_id),
    CONSTRAINT lesson_topic_analyses_score_range
        CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
    CONSTRAINT lesson_topic_analyses_colour_valid
        CHECK (colour IS NULL OR colour IN ('red', 'yellow', 'green')),
    CONSTRAINT lesson_topic_analyses_assessment_consistent
        CHECK (
            (status = 'not_assessed' AND score IS NULL AND colour IS NULL)
            OR (status = 'learned' AND score IS NOT NULL AND colour IS NOT NULL AND score = 100 AND colour = 'green')
            OR (status = 'partly_learned' AND score IS NOT NULL AND colour IS NOT NULL AND score = 50 AND colour = 'yellow')
            OR (status = 'not_learned' AND score IS NOT NULL AND colour IS NOT NULL AND score = 0 AND colour = 'red')
        )
);

CREATE INDEX lesson_topic_analyses_topic_id_idx ON lesson_topic_analyses (topic_id);
