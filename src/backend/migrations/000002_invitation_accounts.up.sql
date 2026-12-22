ALTER TABLE invitations
    ADD COLUMN email text,
    ADD COLUMN full_name text;

ALTER TABLE invitations
    ADD CONSTRAINT invitations_email_not_empty
        CHECK (email IS NULL OR btrim(email) <> ''),
    ADD CONSTRAINT invitations_full_name_not_empty
        CHECK (full_name IS NULL OR btrim(full_name) <> '');
