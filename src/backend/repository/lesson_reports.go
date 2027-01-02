package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// LessonReportsTask reads what the ML service needs to write the reports. The texts keep the
// labels "Teacher" and "Student 1" (FR-7.6). ErrNotFound means that there is nothing to write:
// the analysis is not the one saved at analyzedAt, the lesson already has reports, is processed
// again or has no consent.
func (p *Postgres) LessonReportsTask(ctx context.Context, lessonID string, analyzedAt time.Time) (processing.WriteReportsJob, error) {
	return p.reportsTask(ctx, lessonID, analyzedAt, false)
}

// RetryLessonReport reads the task for a report that was not written, or was written before the
// student got a parent. ErrReportNotRetryable means that the report is ready or is being written.
func (p *Postgres) RetryLessonReport(ctx context.Context, lessonID string, teacher models.User) (processing.WriteReportsJob, error) {
	var analyzedAt *time.Time
	var hasConsent, allowed bool
	err := p.pool.QueryRow(ctx, `
		SELECT analysis.created_at,
		       EXISTS (
		           SELECT 1 FROM consents AS consent
		           WHERE consent.student_id = student.id AND consent.type = 'processing' AND consent.revoked_at IS NULL
		       ),
		       lesson.status = 'completed'
		       AND (report.lesson_id IS NULL OR report.parent_text IS NULL AND EXISTS (
		           SELECT 1 FROM parent_students AS link
		           JOIN users AS parent_user ON parent_user.id = link.parent_id
		           WHERE link.student_id = student.id AND parent_user.is_active
		       ))
		       AND COALESCE(latest.stage <> 'report_generation' OR latest.state IN ('completed', 'failed')
		           OR latest.created_at < now() - interval '1 hour', true)
		FROM lessons AS lesson
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		LEFT JOIN lesson_analyses AS analysis ON analysis.lesson_id = lesson.id
		LEFT JOIN lesson_reports AS report ON report.lesson_id = lesson.id
		LEFT JOIN LATERAL (
			SELECT event.stage, event.state, event.created_at FROM processing_events AS event
			WHERE event.lesson_id = lesson.id ORDER BY event.created_at DESC, event.id DESC LIMIT 1
		) AS latest ON true
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
	`, lessonID, teacher.ID, teacher.OrganizationID).Scan(&analyzedAt, &hasConsent, &allowed)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return processing.WriteReportsJob{}, models.ErrNotFound
	}
	if err != nil {
		return processing.WriteReportsJob{}, fmt.Errorf("check lesson report retry: %w", err)
	}
	if !hasConsent {
		return processing.WriteReportsJob{}, models.ErrConsentRequired
	}
	if !allowed || analyzedAt == nil {
		return processing.WriteReportsJob{}, models.ErrReportNotRetryable
	}
	task, err := p.reportsTask(ctx, lessonID, *analyzedAt, true)
	if errors.Is(err, models.ErrNotFound) {
		return processing.WriteReportsJob{}, models.ErrReportNotRetryable
	}
	return task, err
}

// RecordReportQueued shows that the report was ordered again and stops a second order.
func (p *Postgres) RecordReportQueued(ctx context.Context, lessonID string, at time.Time) error {
	if _, err := p.pool.Exec(ctx, `
		INSERT INTO processing_events (lesson_id, stage, state, message, created_at)
		VALUES ($1, 'report_generation', 'queued', 'lesson report retry queued', $2)
	`, lessonID, at); err != nil {
		return fmt.Errorf("record lesson report retry: %w", err)
	}
	return nil
}

func (p *Postgres) reportsTask(
	ctx context.Context, lessonID string, analyzedAt time.Time, rewrite bool,
) (processing.WriteReportsJob, error) {
	task := processing.WriteReportsJob{LessonID: lessonID, Topics: []processing.TopicScore{}}
	task.Analysis.Topics = []processing.AnalyzedTopic{}
	var outsideMaterial, recommendations []byte
	// A student without an account gets the language of the parent. If there are several parents,
	// the one who was linked first decides, because the contract has one parent language.
	err := p.pool.QueryRow(ctx, `
		SELECT analysis.summary, analysis.outside_material, analysis.recommendations,
		       COALESCE(analysis.lesson_index, 0), teacher_user.report_language::text,
		       COALESCE(student_user.report_language, parent.report_language, teacher_user.report_language)::text,
		       parent.report_language::text
		FROM lesson_analyses AS analysis
		JOIN lessons AS lesson ON lesson.id = analysis.lesson_id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN users AS teacher_user ON teacher_user.id = enrollment.teacher_id
		JOIN students AS student ON student.id = enrollment.student_id
		LEFT JOIN users AS student_user ON student_user.id = student.user_id
		LEFT JOIN LATERAL (
			SELECT parent_user.report_language
			FROM parent_students AS link
			JOIN users AS parent_user ON parent_user.id = link.parent_id
			WHERE link.student_id = student.id AND parent_user.is_active
			ORDER BY link.created_at, parent_user.id
			LIMIT 1
		) AS parent ON true
		WHERE analysis.lesson_id = $1 AND analysis.created_at = $2 AND lesson.status = 'completed'
		  AND ($3 OR NOT EXISTS (SELECT 1 FROM lesson_reports AS report WHERE report.lesson_id = lesson.id))
		  AND EXISTS (
		      SELECT 1 FROM consents AS consent
		      WHERE consent.student_id = student.id AND consent.type = 'processing' AND consent.revoked_at IS NULL
		  )
	`, lessonID, analyzedAt, rewrite).Scan(
		&task.Analysis.Summary, &outsideMaterial, &recommendations, &task.LessonIndex,
		&task.ReaderLanguages.Teacher, &task.ReaderLanguages.Student, &task.ReaderLanguages.Parent,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return processing.WriteReportsJob{}, models.ErrNotFound
	}
	if err != nil {
		return processing.WriteReportsJob{}, fmt.Errorf("read analysis for reports: %w", err)
	}
	if err := json.Unmarshal(outsideMaterial, &task.Analysis.OutsideMaterial); err != nil {
		return processing.WriteReportsJob{}, fmt.Errorf("decode outside material for reports: %w", err)
	}
	if err := json.Unmarshal(recommendations, &task.Analysis.Recommendations); err != nil {
		return processing.WriteReportsJob{}, fmt.Errorf("decode recommendations for reports: %w", err)
	}

	rows, err := p.pool.Query(ctx, `
		SELECT topic_id::text, title, status, discussed, reason, repeated_explanations, fragments, evidence, score, colour
		FROM lesson_topic_analyses
		WHERE lesson_id = $1
		ORDER BY title, topic_id
	`, lessonID)
	if err != nil {
		return processing.WriteReportsJob{}, fmt.Errorf("list topics for reports: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var topic processing.AnalyzedTopic
		var fragments, evidence []byte
		var score pgtype.Float8
		var colour pgtype.Text
		if err := rows.Scan(&topic.TopicID, &topic.Title, &topic.Status, &topic.Discussed, &topic.Reason,
			&topic.RepeatedExplanations, &fragments, &evidence, &score, &colour); err != nil {
			return processing.WriteReportsJob{}, fmt.Errorf("scan topic for reports: %w", err)
		}
		if err := json.Unmarshal(fragments, &topic.Fragments); err != nil {
			return processing.WriteReportsJob{}, fmt.Errorf("decode topic fragments for reports: %w", err)
		}
		if err := json.Unmarshal(evidence, &topic.Evidence); err != nil {
			return processing.WriteReportsJob{}, fmt.Errorf("decode topic evidence for reports: %w", err)
		}
		task.Analysis.Topics = append(task.Analysis.Topics, topic)
		// The contract has no place for a topic that was not assessed.
		if score.Valid {
			task.Topics = append(task.Topics, processing.TopicScore{
				TopicID: topic.TopicID, Index: score.Float64, Colour: colour.String,
			})
		}
	}
	if err := rows.Err(); err != nil {
		return processing.WriteReportsJob{}, fmt.Errorf("iterate topics for reports: %w", err)
	}
	return task, nil
}

func saveLessonReports(ctx context.Context, tx pgx.Tx, event processing.Event) error {
	if event.LessonID == nil || event.Result == nil || event.Result.Reports == nil {
		return fmt.Errorf("%w: reports result requires a lesson", processing.ErrPermanentEvent)
	}
	if err := ensureMLEntity(ctx, tx, `SELECT EXISTS (SELECT 1 FROM lessons WHERE id = $1)`, *event.LessonID, "lesson"); err != nil {
		return err
	}
	if err := ensureActiveLessonConsent(ctx, tx, *event.LessonID); err != nil {
		return err
	}
	isLatest, err := isLatestLessonRun(ctx, tx, *event.LessonID, event.CreatedAt)
	if err != nil || !isLatest {
		return err
	}
	reports := event.Result.Reports
	topics := reports.Student.Topics
	if topics == nil {
		topics = []processing.TopicAdvice{}
	}
	advice, err := marshalJSON(topics)
	if err != nil {
		return fmt.Errorf("%w: encode report advice: %v", processing.ErrPermanentEvent, err)
	}
	var parent *string
	if reports.Parent != nil && strings.TrimSpace(*reports.Parent) != "" {
		parent = reports.Parent
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO lesson_reports (
			lesson_id, teacher_text, student_title, student_summary, student_advice, parent_text,
			model_version, prompt_version, created_at
		)
		VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
		ON CONFLICT (lesson_id) DO UPDATE
		SET teacher_text = EXCLUDED.teacher_text,
		    student_title = EXCLUDED.student_title,
		    student_summary = EXCLUDED.student_summary,
		    student_advice = EXCLUDED.student_advice,
		    parent_text = EXCLUDED.parent_text,
		    model_version = EXCLUDED.model_version,
		    prompt_version = EXCLUDED.prompt_version,
		    created_at = EXCLUDED.created_at
		WHERE lesson_reports.created_at <= EXCLUDED.created_at
	`, *event.LessonID, reports.Teacher, reports.Student.Title, reports.Student.Summary, advice, parent,
		event.Result.ModelVersion, event.Result.PromptVersion, event.CreatedAt); err != nil {
		return fmt.Errorf("save lesson reports: %w", err)
	}
	return nil
}

// GetLessonReport returns the report for a student or a parent. The indexes are the current ones,
// so they include the corrections of the teacher.
func (p *Postgres) GetLessonReport(ctx context.Context, lessonID string, user models.User) (models.LessonReport, error) {
	report := models.LessonReport{Topics: []models.LessonReportTopic{}}
	var advice []byte
	var teacherName, studentName string
	err := p.pool.QueryRow(ctx, `
		SELECT report.student_title,
		       CASE WHEN $4 = 'parent' THEN report.parent_text ELSE report.student_summary END,
		       CASE WHEN $4 = 'parent' THEN '[]'::jsonb ELSE report.student_advice END,
		       transcript.duration_ms, teacher_user.full_name, student.full_name
		FROM lesson_reports AS report
		JOIN lessons AS lesson ON lesson.id = report.lesson_id
		JOIN lesson_transcripts AS transcript ON transcript.lesson_id = lesson.id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN users AS teacher_user ON teacher_user.id = enrollment.teacher_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE lesson.id = $3 AND student.organization_id = $2 AND lesson.status = 'completed'
		  AND ($4 <> 'parent' OR report.parent_text IS NOT NULL)
		  AND (`+ownLessonOfStudentOrParent+`)
	`, user.ID, user.OrganizationID, lessonID, user.Role).Scan(
		&report.Title, &report.Summary, &advice, &report.DurationMS, &teacherName, &studentName,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.LessonReport{}, models.ErrNotFound
	}
	if err != nil {
		return models.LessonReport{}, fmt.Errorf("read lesson report: %w", err)
	}
	var topicAdvice []processing.TopicAdvice
	if err := json.Unmarshal(advice, &topicAdvice); err != nil {
		return models.LessonReport{}, fmt.Errorf("decode report advice: %w", err)
	}
	adviceByTopic := make(map[string]string, len(topicAdvice))
	for _, topic := range topicAdvice {
		adviceByTopic[strings.ToLower(topic.TopicID)] = topic.Advice
	}

	rows, err := p.pool.Query(ctx, `
		SELECT topic_id::text, title, score
		FROM lesson_topic_analyses
		WHERE lesson_id = $1
		ORDER BY title, topic_id
	`, lessonID)
	if err != nil {
		return models.LessonReport{}, fmt.Errorf("list report topics: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var topic models.LessonReportTopic
		if err := rows.Scan(&topic.TopicID, &topic.Title, &topic.Index); err != nil {
			return models.LessonReport{}, fmt.Errorf("scan report topic: %w", err)
		}
		topic.Advice = adviceByTopic[topic.TopicID]
		report.Topics = append(report.Topics, topic)
	}
	if err := rows.Err(); err != nil {
		return models.LessonReport{}, fmt.Errorf("iterate report topics: %w", err)
	}
	report.RestoreNames(teacherName, studentName)
	return report, nil
}
