ALTER TABLE organizations
    DROP CONSTRAINT organizations_student_pause_seconds_range,
    DROP COLUMN student_pause_seconds;
