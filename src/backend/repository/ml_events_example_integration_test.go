package repository

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"

	"github.com/jackc/pgx/v5/pgxpool"
	amqp "github.com/rabbitmq/amqp091-go"
)

const (
	exampleLessonID   = "9c0e0126-55c1-4478-9403-000ed8e4c6a0"
	exampleMaterialID = "773af40e-a17b-4735-8036-bf7f424909ce"
	exampleTopicID    = "b40a507c-a154-47f6-88b3-9e002f871028"
)

type mlExample struct {
	repository *Postgres
	pool       *pgxpool.Pool
	teacher    models.User
	messages   []json.RawMessage
}

// newMLExample creates the lesson, the material and the topics that events-example.json is about.
func newMLExample(ctx context.Context, t *testing.T) *mlExample {
	t.Helper()
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TEST_DATABASE_URL to run the PostgreSQL ML example test")
	}
	data, err := os.ReadFile("../processing/testdata/events-example.json")
	if err != nil {
		t.Fatal(err)
	}
	example := &mlExample{}
	if err := json.Unmarshal(data, &example.messages); err != nil {
		t.Fatal(err)
	}
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	example.pool, example.repository = pool, &Postgres{pool: pool}

	var organizationID, teacherID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO organizations (name, type, report_publish_mode)
		VALUES ('ML example test', 'other', 'immediate') RETURNING id::text
	`).Scan(&organizationID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, query := range []string{
			`DELETE FROM students WHERE organization_id = $1`,
			`DELETE FROM topics WHERE subject_id IN (SELECT id FROM subjects WHERE organization_id = $1)`,
			`DELETE FROM materials WHERE subject_id IN (SELECT id FROM subjects WHERE organization_id = $1)`,
			`DELETE FROM subjects WHERE organization_id = $1`,
			`DELETE FROM users WHERE organization_id = $1`,
			`DELETE FROM organizations WHERE id = $1`,
		} {
			if _, err := pool.Exec(context.Background(), query, organizationID); err != nil {
				t.Errorf("clean up ML example: %v", err)
			}
		}
		for _, message := range example.messages {
			var header struct {
				ID string `json:"message_id"`
			}
			_ = json.Unmarshal(message, &header)
			_, _ = pool.Exec(context.Background(), `DELETE FROM ml_event_receipts WHERE message_id = $1`, header.ID)
		}
	})
	if err := pool.QueryRow(ctx, `
		INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
		VALUES ($1, $2, 'hash', 'Aliya Nurlanova', 'en') RETURNING id::text
	`, organizationID, "ml-example-"+organizationID+"@example.test").Scan(&teacherID); err != nil {
		t.Fatal(err)
	}
	example.teacher = models.User{ID: teacherID, OrganizationID: organizationID, Role: "teacher"}
	if _, err := pool.Exec(ctx, `
		WITH student AS (
			INSERT INTO students (organization_id, full_name, birth_date)
			VALUES ($1, 'Timur Sadykov', DATE '2012-01-01') RETURNING id
		), consent AS (
			INSERT INTO consents (student_id, type, text_version) SELECT id, 'processing', 'test' FROM student
		), subject AS (
			INSERT INTO subjects (organization_id, name) VALUES ($1, 'English') RETURNING id
		), enrollment AS (
			INSERT INTO enrollments (student_id, teacher_id, subject_id, teaching_language)
			SELECT student.id, $2, subject.id, 'en' FROM student, subject RETURNING id
		), material AS (
			INSERT INTO materials (id, subject_id, file_name, object_key, size_bytes)
			SELECT $3, id, 'cap.md', 'materials/cap.md', 1 FROM subject
		), topic AS (
			INSERT INTO topics (id, subject_id, name, status)
			SELECT topic.id::uuid, subject.id, topic.id, 'confirmed'
			FROM subject, unnest(ARRAY[
				'b40a507c-a154-47f6-88b3-9e002f871028',
				'8cd7dc65-6156-49fd-9a3b-fece43a807d1',
				'929748cc-fbd9-41d3-9048-a91cacf53b60'
			]) AS topic(id)
		)
		INSERT INTO lessons (id, enrollment_id, lesson_date, language, status)
		SELECT $4, id, CURRENT_DATE, 'en', 'queued' FROM enrollment
	`, organizationID, teacherID, exampleMaterialID, exampleLessonID); err != nil {
		t.Fatal(err)
	}
	return example
}

// deliver does what the consumer does with every message and returns the number of rejected ones.
func (e *mlExample) deliver(ctx context.Context, t *testing.T) int {
	t.Helper()
	rejected := 0
	for i, message := range e.messages {
		event, err := processing.DecodeEvent(message)
		if err == nil {
			err = e.repository.HandleMLEvent(ctx, event)
		}
		if errors.Is(err, processing.ErrPermanentEvent) {
			rejected++
			err = e.repository.RejectMLEvent(ctx, event, err)
		}
		if err != nil {
			t.Fatalf("message %d: %v", i, err)
		}
	}
	return rejected
}

func (e *mlExample) value(ctx context.Context, t *testing.T, query string, args ...any) string {
	t.Helper()
	var value string
	if err := e.pool.QueryRow(ctx, query, args...).Scan(&value); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
	return value
}

func (e *mlExample) lessonStatus(ctx context.Context, t *testing.T) string {
	t.Helper()
	return e.value(ctx, t, `SELECT status::text FROM lessons WHERE id = $1`, exampleLessonID)
}

func TestMLExampleIsSavedOnce(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	for range 2 {
		if rejected := example.deliver(ctx, t); rejected != 0 {
			t.Fatalf("%d messages were rejected", rejected)
		}
	}
	if status := example.lessonStatus(ctx, t); status != "completed" {
		t.Fatalf("lesson status = %q", status)
	}
	if count := example.value(ctx, t, `
		SELECT count(*)::text FROM topics WHERE source_material_id = $1 AND status = 'suggested'
	`, exampleMaterialID); count != "5" {
		t.Fatalf("suggested topics = %s, want 5", count)
	}
	if status := example.value(ctx, t, `SELECT status::text FROM materials WHERE id = $1`, exampleMaterialID); status != "ready" {
		t.Fatalf("material status = %q", status)
	}
	transcript, err := example.repository.GetLessonTranscript(ctx, exampleLessonID, example.teacher)
	if err != nil {
		t.Fatal(err)
	}
	// The analysis refers to segments by their index.
	if len(transcript.Segments) < 4 || transcript.Segments[3].Text != "We used it for actions that finished in the past." {
		t.Fatalf("segment 3 is not the quoted one, %d segments", len(transcript.Segments))
	}

	analysis, err := example.repository.UpdateLessonTopicAssessment(
		ctx, exampleLessonID, exampleTopicID, "not_learned", example.teacher)
	if err != nil {
		t.Fatal(err)
	}
	if analysis.LessonIndex == nil || *analysis.LessonIndex < 66 || *analysis.LessonIndex > 67 || *analysis.Colour != "yellow" {
		t.Fatalf("lesson index after the change = %v", analysis.LessonIndex)
	}
	for _, topic := range analysis.Topics {
		changed := topic.TopicID == exampleTopicID
		if topic.ModelStatus != "learned" || changed != (topic.ConfirmedAt != nil) || changed != (topic.Status == "not_learned") {
			t.Fatalf("unexpected topic after the change: %+v", topic)
		}
	}

	response, err := json.Marshal(analysis)
	if err != nil {
		t.Fatal(err)
	}
	if text := string(response); strings.Contains(text, "Student 1") || strings.Contains(text, "Teacher") ||
		!strings.Contains(text, "Timur Sadykov") || !strings.Contains(text, "Aliya Nurlanova") {
		t.Fatalf("labels are not replaced by names: %s", text)
	}
	if saved := example.value(ctx, t, `
		SELECT summary || ' ' || model_version || ' ' || prompt_version FROM lesson_analyses WHERE lesson_id = $1
	`, exampleLessonID); strings.Contains(saved, "Timur") || !strings.HasSuffix(saved, "gemini-4-hydrogen analysis-v2") {
		t.Fatalf("saved analysis = %q", saved)
	}

	stranger := example.teacher
	stranger.ID = "00000000-0000-4000-8000-000000000001"
	if _, err := example.repository.GetLessonAnalysis(ctx, exampleLessonID, stranger); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("another teacher reads the analysis: %v", err)
	}
	if _, err := example.repository.UpdateLessonTopicAssessment(
		ctx, exampleLessonID, exampleTopicID, "learned", stranger); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("another teacher changes the status: %v", err)
	}
}

func TestMLExampleWithTopicDeletedAndMaterialReplacedDuringProcessing(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	if _, err := example.pool.Exec(ctx, `DELETE FROM topics WHERE id = $1`, exampleTopicID); err != nil {
		t.Fatal(err)
	}
	if _, err := example.pool.Exec(ctx, `UPDATE materials SET status = 'replaced' WHERE id = $1`, exampleMaterialID); err != nil {
		t.Fatal(err)
	}
	if rejected := example.deliver(ctx, t); rejected != 1 {
		t.Fatalf("rejected = %d, want only the topics of the replaced material", rejected)
	}
	analysis, err := example.repository.GetLessonAnalysis(ctx, exampleLessonID, example.teacher)
	if err != nil {
		t.Fatal(err)
	}
	if len(analysis.Topics) != 2 || example.lessonStatus(ctx, t) != "completed" {
		t.Fatalf("topics = %d, status = %s", len(analysis.Topics), example.lessonStatus(ctx, t))
	}
	if status := example.value(ctx, t, `SELECT status::text FROM materials WHERE id = $1`, exampleMaterialID); status != "replaced" {
		t.Fatalf("replaced material became %q", status)
	}
}

func TestMLExampleThatCanNotBeSavedFailsTheLesson(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	t.Run("consent is withdrawn", func(t *testing.T) {
		example := newMLExample(ctx, t)
		if _, err := example.pool.Exec(ctx, `
			UPDATE consents SET revoked_at = now()
			WHERE student_id IN (SELECT id FROM students WHERE organization_id = $1)
		`, example.teacher.OrganizationID); err != nil {
			t.Fatal(err)
		}
		if rejected := example.deliver(ctx, t); rejected != 2 {
			t.Fatalf("rejected = %d, want transcript and analysis", rejected)
		}
		if status := example.lessonStatus(ctx, t); status != "failed" {
			t.Fatalf("lesson status = %q", status)
		}
		if message := example.value(ctx, t, `SELECT error_message FROM lessons WHERE id = $1`, exampleLessonID); message != "processing consent is not active" {
			t.Fatalf("error message = %q", message)
		}
		if allowed, err := example.repository.LessonProcessingAllowed(ctx, exampleLessonID); err != nil || allowed {
			t.Fatalf("allowed = %t, error = %v", allowed, err)
		}
	})

	t.Run("text is not accepted by the database", func(t *testing.T) {
		example := newMLExample(ctx, t)
		lessonID := exampleLessonID
		event := processing.Event{
			MessageID: "1d76585a-baaf-5ad8-bcd1-9319af509e34", SchemaVersion: "1.1", CreatedAt: time.Now(),
			Type: "result", LessonID: &lessonID,
			Result: &processing.ResultEvent{ModelVersion: "test", Kind: "analysis", Analysis: &processing.AnalysisResult{Summary: "a\x00b"}},
		}
		err := example.repository.HandleMLEvent(ctx, event)
		if !errors.Is(err, processing.ErrPermanentEvent) {
			t.Fatalf("the event would be repeated for ever: %v", err)
		}
		if err := example.repository.RejectMLEvent(ctx, event, err); err != nil {
			t.Fatal(err)
		}
		if status := example.lessonStatus(ctx, t); status != "failed" {
			t.Fatalf("lesson status = %q", status)
		}
	})
}

func TestMLExampleThroughRabbitMQ(t *testing.T) {
	url := os.Getenv("TEST_RABBITMQ_URL")
	if url == "" {
		t.Skip("set TEST_RABBITMQ_URL to an empty broker to run the queue test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	connection, err := amqp.Dial(url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = connection.Close() }()
	channel, err := connection.Channel()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := channel.QueueDeclare("ml.events", true, false, false, false, nil); err != nil {
		t.Fatal(err)
	}
	bodies := [][]byte{[]byte("not json")}
	for _, message := range example.messages {
		bodies = append(bodies, message, message)
	}
	for _, body := range bodies {
		if err := channel.PublishWithContext(ctx, "", "ml.events", true, false, amqp.Publishing{Body: body}); err != nil {
			t.Fatal(err)
		}
	}

	consumerCtx, stop := context.WithCancel(ctx)
	stopped := make(chan error, 1)
	go func() {
		stopped <- processing.NewRabbitMQ(url).RunEventConsumer(consumerCtx, example.repository, slog.New(slog.NewTextHandler(io.Discard, nil)))
	}()
	last := `SELECT count(*)::text FROM topics WHERE source_material_id = $1`
	for example.value(ctx, t, last, exampleMaterialID) != "5" {
		time.Sleep(100 * time.Millisecond)
	}
	time.Sleep(500 * time.Millisecond) // the copy of the last message
	stop()
	if err := <-stopped; err != nil {
		t.Fatal(err)
	}
	time.Sleep(500 * time.Millisecond) // not acknowledged messages would return to the queue
	queue, err := channel.QueueDeclarePassive("ml.events", true, false, false, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	if queue.Messages != 0 || example.lessonStatus(ctx, t) != "completed" {
		t.Fatalf("messages left = %d, lesson = %s", queue.Messages, example.lessonStatus(ctx, t))
	}
}
