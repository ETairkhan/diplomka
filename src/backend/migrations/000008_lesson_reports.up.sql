CREATE TABLE lesson_reports (
    lesson_id uuid PRIMARY KEY REFERENCES lessons (id) ON DELETE CASCADE,
    teacher_text text NOT NULL,
    student_title text NOT NULL,
    student_summary text NOT NULL,
    student_advice jsonb NOT NULL DEFAULT '[]'::jsonb,
    parent_text text,
    model_version text NOT NULL,
    prompt_version text,
    created_at timestamptz NOT NULL DEFAULT now()
);
