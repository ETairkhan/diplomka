ALTER TABLE organizations
    ADD COLUMN student_pause_seconds double precision NOT NULL DEFAULT 5,
    ADD CONSTRAINT organizations_student_pause_seconds_range
        CHECK (
            student_pause_seconds > 0
            AND student_pause_seconds < 'Infinity'::double precision
        );
