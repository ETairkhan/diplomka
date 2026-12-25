ALTER TABLE audio_files
    DROP CONSTRAINT audio_files_size_bytes_range,
    DROP COLUMN size_bytes,
    DROP COLUMN content_type,
    DROP COLUMN file_name;
