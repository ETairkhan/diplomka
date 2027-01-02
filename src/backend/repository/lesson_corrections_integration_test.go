package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"knowledge-control/backend/models"
)

func TestCorrectedSpeakersSurviveTheNextRuns(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	repository, teacher := example.repository, example.teacher
	example.deliver(ctx, t)
	example.exec(ctx, t, `INSERT INTO audio_files (lesson_id, kind, object_key, duration_sec) VALUES ($1, 'original', 'lessons/a.mp4', 0)`, exampleLessonID)
	transcript, err := repository.GetLessonTranscript(ctx, exampleLessonID, teacher)
	if err != nil || len(transcript.Speakers) != 2 {
		t.Fatalf("speakers = %+v, error = %v", transcript.Speakers, err)
	}
	swapped := make([]models.TranscriptSpeaker, 2)
	for i, speaker := range transcript.Speakers {
		role := map[string]string{"teacher": "student", "student": "teacher"}[speaker.Role]
		swapped[i] = models.TranscriptSpeaker{Label: speaker.Label, Role: role}
	}
	for name, speakers := range map[string][]models.TranscriptSpeaker{
		"nothing changed": transcript.Speakers,
		"unknown label":   {{Label: "SPEAKER_99", Role: "teacher"}},
		"two teachers":    {{Label: "SPEAKER_00", Role: "teacher"}, {Label: "SPEAKER_01", Role: "teacher"}},
	} {
		if _, err := repository.CorrectLessonSpeakers(ctx, exampleLessonID, speakers, teacher); !errors.Is(err, models.ErrInvalidSpeakers) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	stranger := teacher
	stranger.ID = "00000000-0000-4000-8000-000000000001"
	if _, err := repository.CorrectLessonSpeakers(ctx, exampleLessonID, swapped, stranger); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("another teacher: %v", err)
	}
	if status := example.lessonStatus(ctx, t); status != "completed" {
		t.Fatalf("a refused correction made the lesson %s", status)
	}

	data, err := repository.CorrectLessonSpeakers(ctx, exampleLessonID, swapped, teacher)
	if err != nil || data.Lesson.Status != "queued" || len(data.Speakers) != 2 || data.Speakers[0] != swapped[0] {
		t.Fatalf("data = %+v, error = %v", data, err)
	}
	if _, err := repository.CorrectLessonSpeakers(ctx, exampleLessonID, transcript.Speakers, teacher); !errors.Is(err, models.ErrLessonUploadUnavailable) {
		t.Fatalf("correction during processing: %v", err)
	}

	// The next transcript has the automatic roles; then the run fails and the teacher restarts it.
	next := example.transcriptEvent(t)
	next.MessageID, next.CreatedAt = example.newID(ctx, t), time.Now().Add(time.Minute)
	if err := repository.HandleMLEvent(ctx, next); err != nil {
		t.Fatal(err)
	}
	if transcript, err = repository.GetLessonTranscript(ctx, exampleLessonID, teacher); err != nil || transcript.Speakers[0] != swapped[0] {
		t.Fatalf("the correction was lost: %+v, %v", transcript.Speakers, err)
	}
	example.exec(ctx, t, `UPDATE lessons SET status = 'failed' WHERE id = $1`, exampleLessonID)
	if data, err = repository.RetryLesson(ctx, exampleLessonID, teacher); err != nil || len(data.Speakers) != 2 || data.Speakers[0] != swapped[0] {
		t.Fatalf("retry data = %+v, error = %v", data.Speakers, err)
	}

	// Other labels mean other people, so the correction is dropped.
	other := example.transcriptEvent(t)
	other.MessageID, other.CreatedAt = example.newID(ctx, t), time.Now().Add(2*time.Minute)
	other.Result.Transcript.Speakers[0].Label = "SPEAKER_07"
	for i := range other.Result.Transcript.Segments {
		if other.Result.Transcript.Segments[i].Speaker == "SPEAKER_00" {
			other.Result.Transcript.Segments[i].Speaker = "SPEAKER_07"
		}
	}
	if err := repository.HandleMLEvent(ctx, other); err != nil {
		t.Fatal(err)
	}
	if count := example.value(ctx, t, `SELECT count(*)::text FROM speakers WHERE lesson_id = $1 AND is_corrected`, exampleLessonID); count != "0" {
		t.Fatalf("corrected speakers = %s", count)
	}
}

func TestReportIsOrderedAgain(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	repository, teacher := example.repository, example.teacher
	retry := func(user models.User, want error) {
		t.Helper()
		if job, err := repository.RetryLessonReport(ctx, exampleLessonID, user); !errors.Is(err, want) || want == nil && len(job.Analysis.Topics) != 3 {
			t.Fatalf("topics = %d, error = %v, want %v", len(job.Analysis.Topics), err, want)
		}
	}
	retry(teacher, models.ErrReportNotRetryable) // no analysis yet
	example.deliver(ctx, t)
	retry(teacher, nil)
	stranger := teacher
	stranger.ID = "00000000-0000-4000-8000-000000000001"
	retry(stranger, models.ErrNotFound)

	if err := repository.RecordReportQueued(ctx, exampleLessonID, time.Now()); err != nil {
		t.Fatal(err)
	}
	if status := example.lessonStatus(ctx, t); status != "completed" {
		t.Fatalf("lesson status = %s", status)
	}
	retry(teacher, models.ErrReportNotRetryable) // it is being written
	example.exec(ctx, t, `UPDATE processing_events SET state = 'failed' WHERE lesson_id = $1 AND stage = 'report_generation'`, exampleLessonID)
	retry(teacher, nil)
	example.setConsent(ctx, t, false)
	retry(teacher, models.ErrConsentRequired)
	example.setConsent(ctx, t, true)

	if err := repository.HandleMLEvent(ctx, example.reportsEvent(ctx, t, nil)); err != nil {
		t.Fatal(err)
	}
	retry(teacher, models.ErrReportNotRetryable) // it is ready
	parent := example.newUser(ctx, t, "parent", "ru")
	example.exec(ctx, t, `INSERT INTO parent_students (parent_id, student_id) SELECT $1, id FROM students WHERE organization_id = $2`, parent.ID, parent.OrganizationID)
	retry(teacher, nil) // the new parent has no text
}
