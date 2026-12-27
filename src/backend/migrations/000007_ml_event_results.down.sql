DROP TABLE IF EXISTS lesson_topic_analyses;
DROP TABLE IF EXISTS lesson_analyses;
ALTER TABLE transcript_segments
    DROP COLUMN IF EXISTS segment_no,
    DROP COLUMN IF EXISTS language;
DROP TABLE IF EXISTS lesson_transcripts;
DROP TABLE IF EXISTS ml_event_receipts;
