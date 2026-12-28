package repository

import (
	"context"
	"os"
	"testing"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestHandleMLEventPersistsResultsAndDeduplicates(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TEST_DATABASE_URL to run the PostgreSQL ML event integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatalf("connect to test database: %v", err)
	}
	defer pool.Close()

	var organizationID, teacherID, studentID, subjectID, enrollmentID, lessonID, topicID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO organizations (name, type, report_publish_mode)
		VALUES ('ML event integration test', 'other', 'immediate')
		RETURNING id::text
	`).Scan(&organizationID); err != nil {
		t.Fatalf("create organization: %v", err)
	}
	messageIDs := make([]string, 3)
	for i := range messageIDs {
		if err := pool.QueryRow(ctx, `SELECT gen_random_uuid()::text`).Scan(&messageIDs[i]); err != nil {
			t.Fatalf("generate event message ID: %v", err)
		}
	}
	cleanup := func() {
		_, _ = pool.Exec(context.Background(), `
			DELETE FROM ml_event_receipts
			WHERE message_id IN ($1::uuid, $2::uuid, $3::uuid)
		`, messageIDs[0], messageIDs[1], messageIDs[2])
		_, _ = pool.Exec(context.Background(), `DELETE FROM lessons WHERE id = $1`, lessonID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM topics WHERE id = $1`, topicID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM enrollments WHERE id = $1`, enrollmentID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM students WHERE id = $1`, studentID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM user_roles WHERE user_id = $1`, teacherID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, teacherID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM subjects WHERE id = $1`, subjectID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM organizations WHERE id = $1`, organizationID)
	}
	defer cleanup()

	if err := pool.QueryRow(ctx, `
		INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
		VALUES ($1, $2, 'test-hash', 'ML Test Teacher', 'en') RETURNING id::text
	`, organizationID, "ml-events-"+time.Now().Format("150405.000000000")+"@example.test").Scan(&teacherID); err != nil {
		t.Fatalf("create teacher: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, 'teacher')`, teacherID); err != nil {
		t.Fatalf("assign teacher role: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO students (organization_id, full_name, birth_date)
		VALUES ($1, 'ML Test Student', DATE '2012-01-01') RETURNING id::text
	`, organizationID).Scan(&studentID); err != nil {
		t.Fatalf("create student: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO consents (student_id, type, text_version)
		VALUES ($1, 'processing', 'test-version')
	`, studentID); err != nil {
		t.Fatalf("create processing consent: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO subjects (organization_id, name)
		VALUES ($1, 'ML Test Subject') RETURNING id::text
	`, organizationID).Scan(&subjectID); err != nil {
		t.Fatalf("create subject: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO enrollments (student_id, teacher_id, subject_id, teaching_language)
		VALUES ($1, $2, $3, 'en') RETURNING id::text
	`, studentID, teacherID, subjectID).Scan(&enrollmentID); err != nil {
		t.Fatalf("create enrollment: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO lessons (enrollment_id, lesson_date, language, status)
		VALUES ($1, CURRENT_DATE, 'en', 'processing') RETURNING id::text
	`, enrollmentID).Scan(&lessonID); err != nil {
		t.Fatalf("create lesson: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO topics (subject_id, name, status)
		VALUES ($1, 'ML Test Topic', 'confirmed') RETURNING id::text
	`, subjectID).Scan(&topicID); err != nil {
		t.Fatalf("create topic: %v", err)
	}

	repository := &Postgres{pool: pool}
	now := time.Now().UTC()
	status := processing.Event{
		MessageID: messageIDs[0], SchemaVersion: "1.2",
		CreatedAt: now, Type: "status", LessonID: &lessonID,
		Status: &processing.StatusEvent{Stage: "transcription", State: "processing", Attempt: 1},
	}
	for i := 0; i < 2; i++ {
		if err := repository.HandleMLEvent(ctx, status); err != nil {
			t.Fatalf("handle status event (delivery %d): %v", i+1, err)
		}
	}
	var statusCount int
	if err := pool.QueryRow(ctx, `
		SELECT count(*) FROM processing_events WHERE lesson_id = $1 AND stage = 'transcription'
	`, lessonID).Scan(&statusCount); err != nil {
		t.Fatalf("count status events: %v", err)
	}
	if statusCount != 1 {
		t.Fatalf("duplicate status event was persisted %d times", statusCount)
	}

	language := "en"
	transcript := processing.Event{
		MessageID: messageIDs[1], SchemaVersion: "1.2",
		CreatedAt: now.Add(time.Second), Type: "result", LessonID: &lessonID,
		Result: &processing.ResultEvent{
			ModelVersion: "test-model", Kind: "transcript",
			Transcript: &processing.TranscriptResult{
				Language: "en", DurationMS: 1200,
				Speakers: []processing.TranscriptSpeaker{{Label: "Teacher", Role: "teacher"}},
				Segments: []processing.TranscriptSegment{{
					Speaker: "Teacher", StartMS: 100, EndMS: 900, Language: &language,
					Text: "Hello", Words: []processing.TranscriptWord{{Text: "Hello", StartMS: 100, EndMS: 900, Probability: 0.99}},
				}},
			},
		},
	}
	if err := repository.HandleMLEvent(ctx, transcript); err != nil {
		t.Fatalf("handle transcript result: %v", err)
	}

	analysis := processing.Event{
		MessageID: messageIDs[2], SchemaVersion: "1.2",
		CreatedAt: now.Add(2 * time.Second), Type: "result", LessonID: &lessonID,
		Result: &processing.ResultEvent{
			ModelVersion: "test-model", Kind: "analysis",
			Analysis: &processing.AnalysisResult{
				Summary: "A test lesson",
				Topics: []processing.AnalyzedTopic{{
					TopicID: topicID, Title: "ML Test Topic", Status: "learned", Discussed: true,
				}},
			},
		},
	}
	if err := repository.HandleMLEvent(ctx, analysis); err != nil {
		t.Fatalf("handle analysis result: %v", err)
	}
	user := models.User{ID: teacherID, OrganizationID: organizationID, Role: "teacher"}
	gotTranscript, err := repository.GetLessonTranscript(ctx, lessonID, user)
	if err != nil {
		t.Fatalf("read persisted transcript: %v", err)
	}
	if len(gotTranscript.Segments) != 1 || gotTranscript.Segments[0].Language == nil ||
		*gotTranscript.Segments[0].Language != "en" || gotTranscript.Segments[0].Text != "Hello" {
		t.Fatalf("unexpected persisted transcript: %+v", gotTranscript)
	}
	gotAnalysis, err := repository.GetLessonAnalysis(ctx, lessonID, user)
	if err != nil {
		t.Fatalf("read persisted analysis: %v", err)
	}
	if gotAnalysis.LessonIndex == nil || *gotAnalysis.LessonIndex != 100 ||
		gotAnalysis.Colour == nil || *gotAnalysis.Colour != "green" ||
		len(gotAnalysis.Topics) != 1 || gotAnalysis.Topics[0].Index == nil || *gotAnalysis.Topics[0].Index != 100 {
		t.Fatalf("unexpected persisted analysis indices: %+v", gotAnalysis)
	}
}
