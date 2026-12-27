package repository

import (
	"context"
	"errors"
	"fmt"

	"knowledge-control/backend/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func (p *Postgres) RetryLesson(ctx context.Context, lessonID string, teacher models.User) (models.LessonProcessingData, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.LessonProcessingData{}, fmt.Errorf("begin lesson retry: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	data := models.LessonProcessingData{}
	var status string
	var processingStage, processingState, errorMessage pgtype.Text
	err = tx.QueryRow(ctx, lessonSelect+`
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
		FOR UPDATE OF lesson
	`, lessonID, teacher.ID, teacher.OrganizationID).Scan(
		&data.Lesson.ID, &data.Lesson.EnrollmentID, &data.Lesson.StudentID, &data.Lesson.SubjectID,
		&data.Lesson.LessonDate, &data.Lesson.Language, &status, &data.Lesson.DenoiseEnabled,
		&processingStage, &processingState, &errorMessage, &data.Lesson.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.LessonProcessingData{}, models.ErrNotFound
	}
	if err != nil {
		return models.LessonProcessingData{}, fmt.Errorf("lock lesson for retry: %w", err)
	}
	if status != "failed" {
		return models.LessonProcessingData{}, models.ErrLessonUploadUnavailable
	}
	if processingStage.Valid {
		data.Lesson.ProcessingStage = &processingStage.String
	}
	if processingState.Valid {
		data.Lesson.ProcessingState = &processingState.String
	}
	if errorMessage.Valid {
		data.Lesson.ErrorMessage = &errorMessage.String
	}

	var consentID string
	err = tx.QueryRow(ctx, `
		SELECT consent.id::text
		FROM consents AS consent
		WHERE consent.student_id = $1 AND consent.type = 'processing' AND consent.revoked_at IS NULL
		FOR SHARE OF consent
	`, data.Lesson.StudentID).Scan(&consentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.LessonProcessingData{}, models.ErrConsentRequired
	}
	if err != nil {
		return models.LessonProcessingData{}, fmt.Errorf("recheck processing consent before lesson retry: %w", err)
	}

	err = tx.QueryRow(ctx, `
		SELECT object_key FROM audio_files
		WHERE lesson_id = $1 AND kind = 'original' AND deleted_at IS NULL
	`, data.Lesson.ID).Scan(&data.ObjectKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.LessonProcessingData{}, models.ErrNotFound
	}
	if err != nil {
		return models.LessonProcessingData{}, fmt.Errorf("load original audio for lesson retry: %w", err)
	}
	if err := loadLessonProcessingInputs(ctx, tx, &data); err != nil {
		return models.LessonProcessingData{}, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE lessons SET status = 'queued', error_message = NULL WHERE id = $1
	`, data.Lesson.ID); err != nil {
		return models.LessonProcessingData{}, fmt.Errorf("queue lesson retry: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO processing_events (lesson_id, stage, state, message)
		VALUES ($1, 'audio_preparation', 'queued', 'lesson processing retry queued')
	`, data.Lesson.ID); err != nil {
		return models.LessonProcessingData{}, fmt.Errorf("record lesson retry state: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.LessonProcessingData{}, fmt.Errorf("commit lesson retry: %w", err)
	}
	data.Lesson.Status = "queued"
	data.Lesson.ErrorMessage = nil
	stage, state := "audio_preparation", "queued"
	data.Lesson.ProcessingStage = &stage
	data.Lesson.ProcessingState = &state
	return data, nil
}

func loadLessonProcessingInputs(ctx context.Context, tx pgx.Tx, data *models.LessonProcessingData) error {
	var subjectID string
	err := tx.QueryRow(ctx, `
		SELECT teacher_user.full_name, student.full_name, enrollment.subject_id::text
		FROM lessons AS lesson
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		JOIN users AS teacher_user ON teacher_user.id = enrollment.teacher_id
		WHERE lesson.id = $1
	`, data.Lesson.ID).Scan(&data.TeacherName, &data.StudentName, &subjectID)
	if err != nil {
		return fmt.Errorf("load lesson retry participants: %w", err)
	}

	topicRows, err := tx.Query(ctx, `
		SELECT id::text, name FROM topics
		WHERE subject_id = $1 AND status = 'confirmed'
		ORDER BY name, id
	`, subjectID)
	if err != nil {
		return fmt.Errorf("list confirmed topics for lesson retry: %w", err)
	}
	data.ConfirmedTopics = make([]models.ConfirmedLessonTopic, 0)
	for topicRows.Next() {
		var topic models.ConfirmedLessonTopic
		if err := topicRows.Scan(&topic.ID, &topic.Title); err != nil {
			topicRows.Close()
			return fmt.Errorf("scan confirmed topic for lesson retry: %w", err)
		}
		data.ConfirmedTopics = append(data.ConfirmedTopics, topic)
	}
	if err := topicRows.Err(); err != nil {
		topicRows.Close()
		return fmt.Errorf("iterate confirmed topics for lesson retry: %w", err)
	}
	topicRows.Close()

	materialRows, err := tx.Query(ctx, `
		SELECT file_name, object_key FROM materials
		WHERE subject_id = $1 AND status IN ('processing', 'ready')
		ORDER BY file_name, id
	`, subjectID)
	if err != nil {
		return fmt.Errorf("list materials for lesson retry: %w", err)
	}
	data.Materials = make([]models.LessonMaterial, 0)
	for materialRows.Next() {
		var material models.LessonMaterial
		if err := materialRows.Scan(&material.FileName, &material.ObjectKey); err != nil {
			materialRows.Close()
			return fmt.Errorf("scan material for lesson retry: %w", err)
		}
		data.Materials = append(data.Materials, material)
	}
	if err := materialRows.Err(); err != nil {
		materialRows.Close()
		return fmt.Errorf("iterate materials for lesson retry: %w", err)
	}
	materialRows.Close()
	return nil
}
