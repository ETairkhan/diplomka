ALTER TABLE audio_files
    ADD COLUMN file_name text NOT NULL DEFAULT '',
    ADD COLUMN content_type text NOT NULL DEFAULT 'application/octet-stream',
    ADD COLUMN size_bytes bigint NOT NULL DEFAULT 0,
    ADD CONSTRAINT audio_files_size_bytes_range
        CHECK (size_bytes >= 0 AND size_bytes <= 2147483648);
