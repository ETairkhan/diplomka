ALTER TABLE invitations
    DROP CONSTRAINT IF EXISTS invitations_full_name_not_empty,
    DROP CONSTRAINT IF EXISTS invitations_email_not_empty,
    DROP COLUMN IF EXISTS full_name,
    DROP COLUMN IF EXISTS email;
