package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
)

func TestRetryLessonReplacesTranscript(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	repository, teacher := example.repository, example.teacher
	const objectKey = "lessons/example/original.mp4"
	if _, err := example.pool.Exec(ctx, `
		INSERT INTO audio_files (lesson_id, kind, object_key, duration_sec) VALUES ($1, 'original', $2, 0)
	`, exampleLessonID, objectKey); err != nil {
		t.Fatal(err)
	}

	// The first run: the transcript is saved, then the analysis fails.
	transcript := example.transcriptEvent(t)
	if err := repository.HandleMLEvent(ctx, transcript); err != nil {
		t.Fatal(err)
	}
	if _, err := repository.RetryLesson(ctx, exampleLessonID, teacher); !errors.Is(err, models.ErrLessonUploadUnavailable) {
		t.Fatalf("a lesson without an error was restarted: %v", err)
	}
	reason := "the language model is not available"
	if err := repository.HandleMLEvent(ctx, processing.Event{
		MessageID: example.newID(ctx, t), SchemaVersion: "1.2", CreatedAt: transcript.CreatedAt.Add(time.Minute),
		Type: "status", LessonID: transcript.LessonID,
		Status: &processing.StatusEvent{Stage: "analysis", State: "failed", Attempt: 3, Error: &reason},
	}); err != nil {
		t.Fatal(err)
	}

	stranger := teacher
	stranger.ID = "00000000-0000-4000-8000-000000000001"
	if _, err := repository.RetryLesson(ctx, exampleLessonID, stranger); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("another teacher restarts the lesson: %v", err)
	}
	if _, err := repository.GetLessonTranscript(ctx, exampleLessonID, stranger); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("another teacher reads the transcript: %v", err)
	}
	if _, err := repository.LessonAudioObjectKey(ctx, exampleLessonID, stranger); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("another teacher gets the recording: %v", err)
	}

	example.setConsent(ctx, t, false)
	if _, err := repository.RetryLesson(ctx, exampleLessonID, teacher); !errors.Is(err, models.ErrConsentRequired) {
		t.Fatalf("a lesson without consent was restarted: %v", err)
	}
	if _, err := repository.LessonAudioObjectKey(ctx, exampleLessonID, teacher); !errors.Is(err, models.ErrConsentRequired) {
		t.Fatalf("a recording without consent is available: %v", err)
	}
	example.setConsent(ctx, t, true)
	if key, err := repository.LessonAudioObjectKey(ctx, exampleLessonID, teacher); err != nil || key != objectKey {
		t.Fatalf("recording = %q, error = %v", key, err)
	}

	data, err := repository.RetryLesson(ctx, exampleLessonID, teacher)
	if err != nil {
		t.Fatal(err)
	}
	if data.Lesson.Status != "queued" || data.Lesson.ErrorMessage != nil || data.ObjectKey != objectKey ||
		len(data.ConfirmedTopics) != 3 || data.TeacherName == "" || data.StudentName == "" {
		t.Fatalf("unexpected data of the restarted lesson: %+v", data)
	}
	if _, err := repository.RetryLesson(ctx, exampleLessonID, teacher); !errors.Is(err, models.ErrLessonUploadUnavailable) {
		t.Fatalf("the lesson was restarted twice: %v", err)
	}

	// The second run gives the same phrases with new message ids.
	second := transcript
	second.MessageID, second.CreatedAt = example.newID(ctx, t), time.Now().Add(time.Minute)
	if err := repository.HandleMLEvent(ctx, second); err != nil {
		t.Fatal(err)
	}
	// A late result of the first run must not replace the new one.
	late := transcript
	late.MessageID = example.newID(ctx, t)
	late.Result = &processing.ResultEvent{Kind: "transcript", ModelVersion: "old", Transcript: &processing.TranscriptResult{Language: "ru"}}
	if err := repository.HandleMLEvent(ctx, late); err != nil {
		t.Fatal(err)
	}
	saved, err := repository.GetLessonTranscript(ctx, exampleLessonID, teacher)
	if err != nil {
		t.Fatal(err)
	}
	want := transcript.Result.Transcript
	if len(saved.Segments) != len(want.Segments) || len(saved.Speakers) != len(want.Speakers) || saved.Language != want.Language {
		t.Fatalf("segments = %d, want %d; speakers = %d, want %d; language = %s",
			len(saved.Segments), len(want.Segments), len(saved.Speakers), len(want.Speakers), saved.Language)
	}
	first := saved.Segments[0]
	if first.Speaker != "SPEAKER_00" || first.StartMS != 1300 || first.EndMS != 9200 || first.Language == nil || *first.Language != "en" {
		t.Fatalf("unexpected first phrase: %+v", first)
	}
}

func TestListStudentsGivesEnrollmentForLessonUpload(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	students, err := example.repository.ListStudents(ctx, example.teacher)
	if err != nil {
		t.Fatal(err)
	}
	if len(students) != 1 || len(students[0].Subjects) != 1 {
		t.Fatalf("unexpected students: %+v", students)
	}
	subject := students[0].Subjects[0]
	lesson, err := example.repository.CreateLesson(ctx, models.NewLesson{
		EnrollmentID: subject.EnrollmentID, LessonDate: time.Now(), Language: "en", UploadedBy: example.teacher.ID,
		FileName: "lesson.mp4", ContentType: "video/mp4", SizeBytes: 1024, ObjectKey: "lessons/enrollment/original.mp4",
	}, example.teacher)
	if err != nil {
		t.Fatalf("create a lesson for enrollment %q: %v", subject.EnrollmentID, err)
	}
	if lesson.StudentID != students[0].ID || lesson.SubjectID != subject.ID {
		t.Fatalf("the lesson belongs to another enrollment: %+v", lesson)
	}
}

func (e *mlExample) transcriptEvent(t *testing.T) processing.Event {
	t.Helper()
	for _, message := range e.messages {
		event, err := processing.DecodeEvent(message)
		if err != nil {
			t.Fatal(err)
		}
		if event.Result != nil && event.Result.Kind == "transcript" {
			return event
		}
	}
	t.Fatal("the example has no transcript")
	return processing.Event{}
}

// newID returns a message id whose receipt is deleted together with the example.
func (e *mlExample) newID(ctx context.Context, t *testing.T) string {
	t.Helper()
	id := e.value(ctx, t, `SELECT gen_random_uuid()::text`)
	t.Cleanup(func() {
		_, _ = e.pool.Exec(context.Background(), `DELETE FROM ml_event_receipts WHERE message_id = $1`, id)
	})
	return id
}

func (e *mlExample) setConsent(ctx context.Context, t *testing.T, active bool) {
	t.Helper()
	if _, err := e.pool.Exec(ctx, `
		UPDATE consents SET revoked_at = CASE WHEN $2 THEN NULL ELSE now() END
		WHERE student_id IN (SELECT id FROM students WHERE organization_id = $1)
	`, e.teacher.OrganizationID, active); err != nil {
		t.Fatal(err)
	}
}
