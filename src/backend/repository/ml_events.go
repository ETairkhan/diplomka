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
	"github.com/jackc/pgx/v5/pgconn"
)

func (p *Postgres) HandleMLEvent(ctx context.Context, event processing.Event) error {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin ML event transaction: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	tag, err := tx.Exec(ctx, `
		INSERT INTO ml_event_receipts (message_id, schema_version, event_type, created_at)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (message_id) DO NOTHING
	`, event.MessageID, event.SchemaVersion, event.Type, event.CreatedAt)
	if err != nil {
		return fmt.Errorf("record ML event receipt: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil
	}

	switch event.Type {
	case "status":
		err = handleMLStatus(ctx, tx, event)
	case "result":
		err = handleMLResult(ctx, tx, event)
	default:
		err = fmt.Errorf("%w: unsupported ML event type %q", processing.ErrPermanentEvent, event.Type)
	}
	if err != nil {
		return classifyMLEventError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit ML event %s: %w", event.MessageID, err)
	}
	return nil
}

func handleMLStatus(ctx context.Context, tx pgx.Tx, event processing.Event) error {
	if event.Status == nil {
		return fmt.Errorf("%w: status event has no status payload", processing.ErrPermanentEvent)
	}
	status := event.Status
	if event.LessonID != nil {
		if err := ensureMLEntity(ctx, tx, `SELECT EXISTS (SELECT 1 FROM lessons WHERE id = $1)`, *event.LessonID, "lesson"); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO processing_events (lesson_id, stage, state, attempt, message, created_at)
			VALUES ($1, $2::pipeline_stage, $3::stage_state, $4, $5, $6)
		`, *event.LessonID, status.Stage, status.State, status.Attempt, status.Error, event.CreatedAt)
		if err != nil {
			return fmt.Errorf("save lesson processing status: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return fmt.Errorf("%w: lesson processing status was not saved", processing.ErrPermanentEvent)
		}
		// The analysis has already completed the lesson. A problem with the reports must not
		// hide it from the teacher.
		if status.Stage == "report_generation" {
			return nil
		}
		_, err = tx.Exec(ctx, `
			UPDATE lessons AS lesson
			SET status = CASE
			        WHEN $2 = 'queued' THEN 'queued'::lesson_status
			        WHEN $2 IN ('processing', 'retrying') THEN 'processing'::lesson_status
			        WHEN $2 = 'failed' THEN 'failed'::lesson_status
			        ELSE lesson.status
			    END,
			    error_message = CASE
			        WHEN $2 = 'failed' THEN $3
			        WHEN $2 IN ('queued', 'processing', 'retrying') OR $2 = 'completed' THEN NULL
			        ELSE lesson.error_message
			    END
			WHERE lesson.id = $1
			  AND NOT EXISTS (
			      SELECT 1 FROM processing_events AS newer
			      WHERE newer.lesson_id = lesson.id AND newer.created_at > $4
			  )
		`, *event.LessonID, status.State, status.Error, event.CreatedAt)
		if err != nil {
			return fmt.Errorf("update lesson processing status: %w", err)
		}
		return nil
	}

	if err := ensureMLEntity(ctx, tx, `SELECT EXISTS (SELECT 1 FROM materials WHERE id = $1)`, *event.MaterialID, "material"); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `
		INSERT INTO processing_events (material_id, stage, state, attempt, message, created_at)
		VALUES ($1, $2::pipeline_stage, $3::stage_state, $4, $5, $6)
	`, *event.MaterialID, status.Stage, status.State, status.Attempt, status.Error, event.CreatedAt)
	if err != nil {
		return fmt.Errorf("save material processing status: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("%w: material processing status was not saved", processing.ErrPermanentEvent)
	}
	materialStatus := ""
	switch status.State {
	case "processing", "retrying":
		materialStatus = "processing"
	case "completed":
		if status.Stage == "topic_generation" {
			materialStatus = "ready"
		}
	case "failed":
		materialStatus = "failed"
	}
	if materialStatus != "" {
		// A material replaced during processing must stay replaced.
		if _, err := tx.Exec(ctx, `
			UPDATE materials AS material
			SET status = $2::material_status
			WHERE material.id = $1 AND material.status <> 'replaced'
			  AND NOT EXISTS (
			      SELECT 1 FROM processing_events AS newer
			      WHERE newer.material_id = material.id AND newer.created_at > $3
			  )
		`, *event.MaterialID, materialStatus, event.CreatedAt); err != nil {
			return fmt.Errorf("update material processing status: %w", err)
		}
	}
	return nil
}

func handleMLResult(ctx context.Context, tx pgx.Tx, event processing.Event) error {
	if event.Result == nil {
		return fmt.Errorf("%w: result event has no result payload", processing.ErrPermanentEvent)
	}
	switch event.Result.Kind {
	case "topics":
		return saveGeneratedTopics(ctx, tx, event)
	case "transcript":
		return saveLessonTranscript(ctx, tx, event)
	case "analysis":
		return saveLessonAnalysis(ctx, tx, event)
	case "reports":
		return saveLessonReports(ctx, tx, event)
	default:
		return fmt.Errorf("%w: result kind %q is not supported by this backend", processing.ErrPermanentEvent, event.Result.Kind)
	}
}

func saveGeneratedTopics(ctx context.Context, tx pgx.Tx, event processing.Event) error {
	if event.MaterialID == nil || event.Result == nil {
		return fmt.Errorf("%w: topics result requires a material", processing.ErrPermanentEvent)
	}
	var subjectID string
	err := tx.QueryRow(ctx, `
		SELECT subject_id::text FROM materials
		WHERE id = $1 AND status <> 'replaced'
		FOR UPDATE
	`, *event.MaterialID).Scan(&subjectID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%w: material does not exist or was replaced", processing.ErrPermanentEvent)
	}
	if err != nil {
		return fmt.Errorf("find material for generated topics: %w", err)
	}
	for _, topic := range event.Result.Topics {
		if _, err := tx.Exec(ctx, `
			INSERT INTO topics (subject_id, name, description, location, status, source_material_id)
			VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), 'suggested', $5)
		`, subjectID, strings.TrimSpace(topic.Title), topic.Description, topic.Location, *event.MaterialID); err != nil {
			return fmt.Errorf("save generated topic: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE materials SET status = 'ready' WHERE id = $1`, *event.MaterialID); err != nil {
		return fmt.Errorf("mark material topic generation complete: %w", err)
	}
	return nil
}

func saveLessonTranscript(ctx context.Context, tx pgx.Tx, event processing.Event) error {
	if event.LessonID == nil || event.Result == nil || event.Result.Transcript == nil {
		return fmt.Errorf("%w: transcript result requires a lesson", processing.ErrPermanentEvent)
	}
	if err := ensureMLEntity(ctx, tx, `SELECT EXISTS (SELECT 1 FROM lessons WHERE id = $1)`, *event.LessonID, "lesson"); err != nil {
		return err
	}
	if err := ensureActiveLessonConsent(ctx, tx, *event.LessonID); err != nil {
		return err
	}
	isLatest, err := isLatestLessonRun(ctx, tx, *event.LessonID, event.CreatedAt)
	if err != nil {
		return err
	}
	if !isLatest {
		return nil
	}
	result := event.Result
	transcript := result.Transcript
	pausesValue := transcript.Pauses
	if pausesValue == nil {
		pausesValue = []processing.TranscriptPause{}
	}
	pauses, err := marshalJSON(pausesValue)
	if err != nil {
		return fmt.Errorf("%w: encode transcript pauses: %v", processing.ErrPermanentEvent, err)
	}
	var applied string
	err = tx.QueryRow(ctx, `
		INSERT INTO lesson_transcripts (
			lesson_id, language, duration_ms, pauses, model_version, prompt_version, created_at
		)
		VALUES ($1, $2::lesson_lang, $3, $4::jsonb, $5, $6, $7)
		ON CONFLICT (lesson_id) DO UPDATE
		SET language = EXCLUDED.language,
		    duration_ms = EXCLUDED.duration_ms,
		    pauses = EXCLUDED.pauses,
		    model_version = EXCLUDED.model_version,
		    prompt_version = EXCLUDED.prompt_version,
		    created_at = EXCLUDED.created_at
		WHERE lesson_transcripts.created_at <= EXCLUDED.created_at
		RETURNING lesson_id::text
	`, *event.LessonID, transcript.Language, transcript.DurationMS, pauses,
		result.ModelVersion, result.PromptVersion, event.CreatedAt).Scan(&applied)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("save lesson transcript: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM transcript_segments WHERE lesson_id = $1`, *event.LessonID); err != nil {
		return fmt.Errorf("replace transcript segments: %w", err)
	}
	corrected, err := correctedSpeakers(ctx, tx, *event.LessonID)
	if err != nil {
		return err
	}
	roles := correctedRoles(transcript.Speakers, corrected)
	if _, err := tx.Exec(ctx, `DELETE FROM speakers WHERE lesson_id = $1`, *event.LessonID); err != nil {
		return fmt.Errorf("replace transcript speakers: %w", err)
	}
	speakerIDs := make(map[string]string, len(transcript.Speakers))
	for _, speaker := range transcript.Speakers {
		var speakerID string
		role, isCorrected := roles[speaker.Label]
		if !isCorrected {
			role = speaker.Role
		}
		err := tx.QueryRow(ctx, `
			INSERT INTO speakers (lesson_id, label, role, is_corrected)
			VALUES ($1, $2, $3::speaker_role, $4)
			RETURNING id::text
		`, *event.LessonID, speaker.Label, role, isCorrected).Scan(&speakerID)
		if err != nil {
			return fmt.Errorf("save transcript speaker: %w", err)
		}
		speakerIDs[speaker.Label] = speakerID
	}
	for segmentNo, segment := range transcript.Segments {
		wordsValue := segment.Words
		if wordsValue == nil {
			wordsValue = []processing.TranscriptWord{}
		}
		words, err := marshalJSON(wordsValue)
		if err != nil {
			return fmt.Errorf("%w: encode transcript words: %v", processing.ErrPermanentEvent, err)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO transcript_segments (lesson_id, speaker_id, segment_no, start_ms, end_ms, language, text, words)
			VALUES ($1, $2, $3, $4, $5, $6::lang_code, $7, $8::jsonb)
		`, *event.LessonID, speakerIDs[segment.Speaker], segmentNo, segment.StartMS, segment.EndMS,
			segment.Language, segment.Text, words); err != nil {
			return fmt.Errorf("save transcript segment: %w", err)
		}
	}
	return nil
}

// correctedRoles keeps the correction of the teacher in a new transcript. It is nil when the
// labels differ: then they may mean other people.
func correctedRoles(found []processing.TranscriptSpeaker, corrected []models.TranscriptSpeaker) map[string]string {
	if len(found) != len(corrected) {
		return nil
	}
	roles := make(map[string]string, len(corrected))
	for _, speaker := range corrected {
		roles[speaker.Label] = speaker.Role
	}
	for _, speaker := range found {
		if _, ok := roles[speaker.Label]; !ok {
			return nil
		}
	}
	return roles
}

func saveLessonAnalysis(ctx context.Context, tx pgx.Tx, event processing.Event) error {
	if event.LessonID == nil || event.Result == nil || event.Result.Analysis == nil {
		return fmt.Errorf("%w: analysis result requires a lesson", processing.ErrPermanentEvent)
	}
	if err := ensureMLEntity(ctx, tx, `SELECT EXISTS (SELECT 1 FROM lessons WHERE id = $1)`, *event.LessonID, "lesson"); err != nil {
		return err
	}
	if err := ensureActiveLessonConsent(ctx, tx, *event.LessonID); err != nil {
		return err
	}
	isLatest, err := isLatestLessonRun(ctx, tx, *event.LessonID, event.CreatedAt)
	if err != nil {
		return err
	}
	if !isLatest {
		return nil
	}
	analysis := event.Result.Analysis
	topics, err := existingAnalysisTopics(ctx, tx, *event.LessonID, analysis.Topics)
	if err != nil {
		return err
	}
	scores := make([]float64, 0, len(topics))
	for _, topic := range topics {
		score, _, ok := models.TopicAssessment(topic.Status)
		if !ok {
			return fmt.Errorf("%w: analysis topic status %q is invalid", processing.ErrPermanentEvent, topic.Status)
		}
		if score != nil {
			scores = append(scores, *score)
		}
	}
	index, colour := models.CalculateLessonAssessment(scores)
	outsideMaterialValue := analysis.OutsideMaterial
	if outsideMaterialValue == nil {
		outsideMaterialValue = []json.RawMessage{}
	}
	outsideMaterial, err := marshalJSON(outsideMaterialValue)
	if err != nil {
		return fmt.Errorf("%w: encode outside material: %v", processing.ErrPermanentEvent, err)
	}
	recommendationsValue := analysis.Recommendations
	if recommendationsValue == nil {
		recommendationsValue = []json.RawMessage{}
	}
	recommendations, err := marshalJSON(recommendationsValue)
	if err != nil {
		return fmt.Errorf("%w: encode recommendations: %v", processing.ErrPermanentEvent, err)
	}
	var applied string
	err = tx.QueryRow(ctx, `
		INSERT INTO lesson_analyses (
			lesson_id, summary, outside_material, recommendations, lesson_index, colour,
			model_version, prompt_version, created_at, updated_at
		)
		VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8, $9, $9)
		ON CONFLICT (lesson_id) DO UPDATE
		SET summary = EXCLUDED.summary,
		    outside_material = EXCLUDED.outside_material,
		    recommendations = EXCLUDED.recommendations,
		    lesson_index = EXCLUDED.lesson_index,
		    colour = EXCLUDED.colour,
		    model_version = EXCLUDED.model_version,
		    prompt_version = EXCLUDED.prompt_version,
		    created_at = EXCLUDED.created_at,
		    updated_at = EXCLUDED.updated_at
		WHERE lesson_analyses.updated_at <= EXCLUDED.updated_at
		RETURNING lesson_id::text
	`, *event.LessonID, analysis.Summary, outsideMaterial, recommendations,
		index, colour, event.Result.ModelVersion, event.Result.PromptVersion, event.CreatedAt).Scan(&applied)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("save lesson analysis: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM lesson_reports WHERE lesson_id = $1`, *event.LessonID); err != nil {
		return fmt.Errorf("remove reports of the previous analysis: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM lesson_topic_analyses WHERE lesson_id = $1`, *event.LessonID); err != nil {
		return fmt.Errorf("replace lesson topic assessments: %w", err)
	}
	for _, topic := range topics {
		score, topicColour, _ := models.TopicAssessment(topic.Status)
		fragmentsValue := topic.Fragments
		if fragmentsValue == nil {
			fragmentsValue = []json.RawMessage{}
		}
		fragments, err := marshalJSON(fragmentsValue)
		if err != nil {
			return fmt.Errorf("%w: encode topic fragments: %v", processing.ErrPermanentEvent, err)
		}
		evidenceValue := topic.Evidence
		if evidenceValue == nil {
			evidenceValue = []json.RawMessage{}
		}
		evidence, err := marshalJSON(evidenceValue)
		if err != nil {
			return fmt.Errorf("%w: encode topic evidence: %v", processing.ErrPermanentEvent, err)
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO lesson_topic_analyses (
				lesson_id, topic_id, title, status, model_status, discussed, reason, repeated_explanations,
				fragments, evidence, score, colour, updated_at
			)
			SELECT $1, topic.id, $3, $4, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12
			FROM topics AS topic
			JOIN enrollments AS enrollment ON enrollment.subject_id = topic.subject_id
			JOIN lessons AS lesson ON lesson.enrollment_id = enrollment.id
			WHERE lesson.id = $1 AND topic.id = $2
			ON CONFLICT (lesson_id, topic_id) DO UPDATE
			SET title = EXCLUDED.title,
			    status = EXCLUDED.status,
			    model_status = EXCLUDED.model_status,
			    confirmed_by = NULL,
			    confirmed_at = NULL,
			    discussed = EXCLUDED.discussed,
			    reason = EXCLUDED.reason,
			    repeated_explanations = EXCLUDED.repeated_explanations,
			    fragments = EXCLUDED.fragments,
			    evidence = EXCLUDED.evidence,
			    score = EXCLUDED.score,
			    colour = EXCLUDED.colour,
			    updated_at = EXCLUDED.updated_at
		`, *event.LessonID, topic.TopicID, topic.Title, topic.Status, topic.Discussed, topic.Reason,
			topic.RepeatedExplanations, fragments, evidence, score, topicColour, event.CreatedAt)
		if err != nil {
			return fmt.Errorf("save lesson topic assessment: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return fmt.Errorf("%w: analysis topic %s does not belong to the lesson subject", processing.ErrPermanentEvent, topic.TopicID)
		}
	}
	if _, err := tx.Exec(ctx, `
		UPDATE lessons SET status = 'completed', error_message = NULL WHERE id = $1
	`, *event.LessonID); err != nil {
		return fmt.Errorf("mark analyzed lesson complete: %w", err)
	}
	return nil
}

func marshalJSON(value any) ([]byte, error) {
	data, err := json.Marshal(value)
	if err != nil {
		return nil, fmt.Errorf("marshal JSON value: %w", err)
	}
	return data, nil
}

func ensureMLEntity(ctx context.Context, tx pgx.Tx, query, id, name string) error {
	var exists bool
	if err := tx.QueryRow(ctx, query, id).Scan(&exists); err != nil {
		return fmt.Errorf("check %s for ML event: %w", name, err)
	}
	if !exists {
		return fmt.Errorf("%w: %s does not exist", processing.ErrPermanentEvent, name)
	}
	return nil
}

func ensureActiveLessonConsent(ctx context.Context, tx pgx.Tx, lessonID string) error {
	var consentID string
	err := tx.QueryRow(ctx, `
		SELECT consent.id::text
		FROM lessons AS lesson
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		JOIN consents AS consent ON consent.student_id = student.id
		WHERE lesson.id = $1 AND consent.type = 'processing' AND consent.revoked_at IS NULL
		FOR SHARE OF student, consent
	`, lessonID).Scan(&consentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%w: %w", processing.ErrPermanentEvent, models.ErrConsentRequired)
	}
	if err != nil {
		return fmt.Errorf("verify active processing consent for ML result: %w", err)
	}
	return nil
}

func isLatestLessonRun(ctx context.Context, tx pgx.Tx, lessonID string, createdAt time.Time) (bool, error) {
	var latest bool
	err := tx.QueryRow(ctx, `
		SELECT NOT EXISTS (
			SELECT 1 FROM processing_events
			WHERE lesson_id = $1 AND stage = 'audio_preparation'
			  AND state = 'queued' AND created_at > $2
		)
	`, lessonID, createdAt).Scan(&latest)
	if err != nil {
		return false, fmt.Errorf("check lesson run freshness: %w", err)
	}
	return latest, nil
}

// RejectMLEvent marks the lesson or material of an unusable result as failed. Without it
// the lesson would stay in processing, and only a failed lesson can be restarted. Unusable
// reports change nothing, because the analysis of the lesson is ready.
func (p *Postgres) RejectMLEvent(ctx context.Context, event processing.Event, cause error) error {
	if event.Type != "result" || event.Result != nil && event.Result.Kind == "reports" {
		return nil
	}
	message := "the processing result could not be saved"
	if errors.Is(cause, models.ErrConsentRequired) {
		message = "processing consent is not active"
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin ML event rejection: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()
	tag, err := tx.Exec(ctx, `
		INSERT INTO ml_event_receipts (message_id, schema_version, event_type, created_at)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (message_id) DO NOTHING
	`, event.MessageID, event.SchemaVersion, event.Type, event.CreatedAt)
	if err != nil {
		return fmt.Errorf("record rejected ML event: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil
	}
	if event.LessonID != nil {
		latest, err := isLatestLessonRun(ctx, tx, *event.LessonID, event.CreatedAt)
		if err != nil {
			return err
		}
		if latest {
			stage := "analysis"
			if event.Result != nil && event.Result.Kind == "transcript" {
				stage = "diarization"
			}
			if _, err := tx.Exec(ctx, `
				WITH failed AS (
					UPDATE lessons SET status = 'failed', error_message = $2::text
					WHERE id = $1 RETURNING id
				)
				INSERT INTO processing_events (lesson_id, stage, state, message, created_at)
				SELECT id, $3::pipeline_stage, 'failed', $2::text, $4 FROM failed
			`, *event.LessonID, message, stage, event.CreatedAt); err != nil {
				return fmt.Errorf("mark lesson with rejected result failed: %w", err)
			}
		}
	} else if event.MaterialID != nil {
		if _, err := tx.Exec(ctx, `
			WITH failed AS (
				UPDATE materials SET status = 'failed'
				WHERE id = $1 AND status <> 'replaced' RETURNING id
			)
			INSERT INTO processing_events (material_id, stage, state, message, created_at)
			SELECT id, 'topic_generation', 'failed', $2::text, $3 FROM failed
		`, *event.MaterialID, message, event.CreatedAt); err != nil {
			return fmt.Errorf("mark material with rejected result failed: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit ML event rejection: %w", err)
	}
	return nil
}

// LessonProcessingAllowed is false when the consent is withdrawn or the lesson is deleted.
func (p *Postgres) LessonProcessingAllowed(ctx context.Context, lessonID string) (bool, error) {
	var allowed bool
	err := p.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM lessons AS lesson
			JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
			JOIN consents AS consent ON consent.student_id = enrollment.student_id
			WHERE lesson.id = $1 AND consent.type = 'processing' AND consent.revoked_at IS NULL
		)
	`, lessonID).Scan(&allowed)
	if err != nil {
		return false, fmt.Errorf("check lesson processing consent: %w", err)
	}
	return allowed, nil
}

// existingAnalysisTopics leaves out topics that the teacher deleted while the lesson was
// processed: one missing topic must not lose the whole analysis.
func existingAnalysisTopics(
	ctx context.Context, tx pgx.Tx, lessonID string, topics []processing.AnalyzedTopic,
) ([]processing.AnalyzedTopic, error) {
	existing := make([]processing.AnalyzedTopic, 0, len(topics))
	for _, topic := range topics {
		var id string
		err := tx.QueryRow(ctx, `
			SELECT topic.id::text
			FROM topics AS topic
			JOIN enrollments AS enrollment ON enrollment.subject_id = topic.subject_id
			JOIN lessons AS lesson ON lesson.enrollment_id = enrollment.id
			WHERE lesson.id = $1 AND topic.id = $2
			FOR KEY SHARE OF topic
		`, lessonID, topic.TopicID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("find analyzed topic: %w", err)
		}
		existing = append(existing, topic)
	}
	return existing, nil
}

// classifyMLEventError makes errors caused by the data itself (SQLSTATE classes 22 and 23)
// permanent. A repeat can not fix them, and one such event would block the queue.
func classifyMLEventError(err error) error {
	var databaseError *pgconn.PgError
	if errors.As(err, &databaseError) &&
		(strings.HasPrefix(databaseError.Code, "22") || strings.HasPrefix(databaseError.Code, "23")) {
		return fmt.Errorf("%w: %w", processing.ErrPermanentEvent, err)
	}
	return err
}
