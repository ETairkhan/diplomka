CREATE UNIQUE INDEX consents_one_active_per_student_type_uidx
    ON consents (student_id, type)
    WHERE revoked_at IS NULL;
