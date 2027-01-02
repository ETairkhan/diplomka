package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"knowledge-control/backend/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func (p *Postgres) GetLessonTranscript(ctx context.Context, lessonID string, teacher models.User) (models.LessonTranscript, error) {
	var transcript models.LessonTranscript
	var pauses []byte
	err := p.pool.QueryRow(ctx, `
		SELECT transcript.lesson_id::text, transcript.language::text, transcript.duration_ms,
		       transcript.pauses
		FROM lesson_transcripts AS transcript
		JOIN lessons AS lesson ON lesson.id = transcript.lesson_id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
	`, lessonID, teacher.ID, teacher.OrganizationID).Scan(
		&transcript.LessonID, &transcript.Language, &transcript.DurationMS, &pauses,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.LessonTranscript{}, models.ErrNotFound
	}
	if err != nil {
		return models.LessonTranscript{}, fmt.Errorf("read lesson transcript: %w", err)
	}
	if err := json.Unmarshal(pauses, &transcript.Pauses); err != nil {
		return models.LessonTranscript{}, fmt.Errorf("decode lesson transcript pauses: %w", err)
	}
	if transcript.Pauses == nil {
		transcript.Pauses = []models.TranscriptPause{}
	}

	speakerRows, err := p.pool.Query(ctx, `
		SELECT speaker.label, speaker.role::text
		FROM speakers AS speaker
		JOIN lessons AS lesson ON lesson.id = speaker.lesson_id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
		ORDER BY speaker.label
	`, lessonID, teacher.ID, teacher.OrganizationID)
	if err != nil {
		return models.LessonTranscript{}, fmt.Errorf("list lesson transcript speakers: %w", err)
	}
	transcript.Speakers = make([]models.TranscriptSpeaker, 0)
	for speakerRows.Next() {
		var speaker models.TranscriptSpeaker
		if err := speakerRows.Scan(&speaker.Label, &speaker.Role); err != nil {
			speakerRows.Close()
			return models.LessonTranscript{}, fmt.Errorf("scan lesson transcript speaker: %w", err)
		}
		transcript.Speakers = append(transcript.Speakers, speaker)
	}
	if err := speakerRows.Err(); err != nil {
		speakerRows.Close()
		return models.LessonTranscript{}, fmt.Errorf("iterate lesson transcript speakers: %w", err)
	}
	speakerRows.Close()

	segmentRows, err := p.pool.Query(ctx, `
		SELECT speaker.label, segment.start_ms, segment.end_ms, segment.language::text,
		       segment.text, segment.words
		FROM transcript_segments AS segment
		JOIN speakers AS speaker ON speaker.id = segment.speaker_id
		JOIN lessons AS lesson ON lesson.id = segment.lesson_id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
		ORDER BY segment.segment_no
	`, lessonID, teacher.ID, teacher.OrganizationID)
	if err != nil {
		return models.LessonTranscript{}, fmt.Errorf("list lesson transcript segments: %w", err)
	}
	transcript.Segments = make([]models.TranscriptSegment, 0)
	for segmentRows.Next() {
		var segment models.TranscriptSegment
		var language pgtype.Text
		var words []byte
		if err := segmentRows.Scan(&segment.Speaker, &segment.StartMS, &segment.EndMS, &language, &segment.Text, &words); err != nil {
			segmentRows.Close()
			return models.LessonTranscript{}, fmt.Errorf("scan lesson transcript segment: %w", err)
		}
		if language.Valid {
			segment.Language = &language.String
		}
		if err := json.Unmarshal(words, &segment.Words); err != nil {
			segmentRows.Close()
			return models.LessonTranscript{}, fmt.Errorf("decode lesson transcript words: %w", err)
		}
		if segment.Words == nil {
			segment.Words = []models.TranscriptWord{}
		}
		transcript.Segments = append(transcript.Segments, segment)
	}
	if err := segmentRows.Err(); err != nil {
		segmentRows.Close()
		return models.LessonTranscript{}, fmt.Errorf("iterate lesson transcript segments: %w", err)
	}
	segmentRows.Close()
	return transcript, nil
}

func (p *Postgres) GetLessonAnalysis(ctx context.Context, lessonID string, teacher models.User) (models.LessonAnalysis, error) {
	var analysis models.LessonAnalysis
	var outsideMaterial, recommendations []byte
	var index pgtype.Float8
	var colour pgtype.Text
	var teacherName, studentName string
	err := p.pool.QueryRow(ctx, `
		SELECT analysis.lesson_id::text, analysis.summary, analysis.outside_material,
		       analysis.recommendations, analysis.lesson_index, analysis.colour,
		       teacher_user.full_name, student.full_name
		FROM lesson_analyses AS analysis
		JOIN lessons AS lesson ON lesson.id = analysis.lesson_id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN users AS teacher_user ON teacher_user.id = enrollment.teacher_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
	`, lessonID, teacher.ID, teacher.OrganizationID).Scan(
		&analysis.LessonID, &analysis.Summary, &outsideMaterial, &recommendations, &index, &colour,
		&teacherName, &studentName,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.LessonAnalysis{}, models.ErrNotFound
	}
	if err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("read lesson analysis: %w", err)
	}
	if index.Valid {
		analysis.LessonIndex = &index.Float64
	}
	if colour.Valid {
		analysis.Colour = &colour.String
	}
	if err := json.Unmarshal(outsideMaterial, &analysis.OutsideMaterial); err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("decode outside-material analysis: %w", err)
	}
	if err := json.Unmarshal(recommendations, &analysis.Recommendations); err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("decode lesson recommendations: %w", err)
	}
	if analysis.OutsideMaterial == nil {
		analysis.OutsideMaterial = []json.RawMessage{}
	}
	if analysis.Recommendations == nil {
		analysis.Recommendations = []json.RawMessage{}
	}

	rows, err := p.pool.Query(ctx, `
		SELECT topic.topic_id::text, topic.title, topic.status, topic.model_status, topic.confirmed_at, topic.discussed, topic.reason,
		       topic.repeated_explanations, topic.fragments, topic.evidence, topic.score, topic.colour
		FROM lesson_topic_analyses AS topic
		JOIN lessons AS lesson ON lesson.id = topic.lesson_id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
		ORDER BY topic.title, topic.topic_id
	`, lessonID, teacher.ID, teacher.OrganizationID)
	if err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("list lesson topic assessments: %w", err)
	}
	analysis.Topics = make([]models.LessonTopicAnalysis, 0)
	for rows.Next() {
		var topic models.LessonTopicAnalysis
		var fragments, evidence []byte
		var score pgtype.Float8
		var topicColour pgtype.Text
		if err := rows.Scan(
			&topic.TopicID, &topic.Title, &topic.Status, &topic.ModelStatus, &topic.ConfirmedAt, &topic.Discussed, &topic.Reason,
			&topic.RepeatedExplanations, &fragments, &evidence, &score, &topicColour,
		); err != nil {
			rows.Close()
			return models.LessonAnalysis{}, fmt.Errorf("scan lesson topic assessment: %w", err)
		}
		if err := json.Unmarshal(fragments, &topic.Fragments); err != nil {
			rows.Close()
			return models.LessonAnalysis{}, fmt.Errorf("decode lesson topic fragments: %w", err)
		}
		if err := json.Unmarshal(evidence, &topic.Evidence); err != nil {
			rows.Close()
			return models.LessonAnalysis{}, fmt.Errorf("decode lesson topic evidence: %w", err)
		}
		if score.Valid {
			topic.Index = &score.Float64
		}
		if topicColour.Valid {
			topic.Colour = &topicColour.String
		}
		if topic.Fragments == nil {
			topic.Fragments = []json.RawMessage{}
		}
		if topic.Evidence == nil {
			topic.Evidence = []json.RawMessage{}
		}
		analysis.Topics = append(analysis.Topics, topic)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return models.LessonAnalysis{}, fmt.Errorf("iterate lesson topic assessments: %w", err)
	}
	rows.Close()
	if err := analysis.RestoreNames(teacherName, studentName); err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("restore names in lesson analysis: %w", err)
	}
	return analysis, nil
}

func (p *Postgres) UpdateLessonTopicAssessment(
	ctx context.Context, lessonID, topicID, status string, teacher models.User,
) (models.LessonAnalysis, error) {
	score, colour, ok := models.TopicAssessment(status)
	if !ok {
		return models.LessonAnalysis{}, models.ErrNotFound
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("begin topic assessment update: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	tag, err := tx.Exec(ctx, `
		UPDATE lesson_topic_analyses AS assessment
		SET status = $4, score = $5, colour = $6, confirmed_by = $3, confirmed_at = now(), updated_at = now()
		FROM lessons AS lesson
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE assessment.lesson_id = lesson.id AND assessment.topic_id = $2
		  AND lesson.id = $1 AND enrollment.teacher_id = $3 AND student.organization_id = $7
	`, lessonID, topicID, teacher.ID, status, score, colour, teacher.OrganizationID)
	if isInvalidUUID(err) {
		return models.LessonAnalysis{}, models.ErrNotFound
	}
	if err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("update lesson topic assessment: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return models.LessonAnalysis{}, models.ErrNotFound
	}

	var assessedCount int64
	var average pgtype.Float8
	err = tx.QueryRow(ctx, `
		SELECT count(score), avg(score)
		FROM lesson_topic_analyses
		WHERE lesson_id = $1
	`, lessonID).Scan(&assessedCount, &average)
	if err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("calculate lesson assessment index: %w", err)
	}
	var index *float64
	var lessonColour *string
	if assessedCount > 0 && average.Valid {
		value := average.Float64
		colourValue := models.AssessmentColour(value)
		index = &value
		lessonColour = &colourValue
	}
	if _, err := tx.Exec(ctx, `
		UPDATE lesson_analyses
		SET lesson_index = $2, colour = $3, updated_at = now()
		WHERE lesson_id = $1
	`, lessonID, index, lessonColour); err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("update lesson assessment index: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.LessonAnalysis{}, fmt.Errorf("commit topic assessment update: %w", err)
	}
	return p.GetLessonAnalysis(ctx, lessonID, teacher)
}

func (p *Postgres) LessonAudioObjectKey(ctx context.Context, lessonID string, user models.User) (string, error) {
	var objectKey pgtype.Text
	var hasConsent bool
	err := p.pool.QueryRow(ctx, `
		SELECT audio.object_key,
		       EXISTS (
		           SELECT 1 FROM consents AS consent
		           WHERE consent.student_id = enrollment.student_id
		             AND consent.type = 'processing' AND consent.revoked_at IS NULL
		       )
		FROM lessons AS lesson
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		JOIN audio_files AS audio ON audio.lesson_id = lesson.id
		WHERE lesson.id = $1 AND student.organization_id = $3
		  AND (($4 = 'teacher' AND enrollment.teacher_id = $2) OR ($4 = 'student' AND student.user_id = $2))
		  AND audio.kind = 'original' AND audio.deleted_at IS NULL
	`, lessonID, user.ID, user.OrganizationID, user.Role).Scan(&objectKey, &hasConsent)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return "", models.ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("find lesson audio: %w", err)
	}
	if !hasConsent {
		return "", models.ErrConsentRequired
	}
	return objectKey.String, nil
}
