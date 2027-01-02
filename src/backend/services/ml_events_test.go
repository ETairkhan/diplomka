package services

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
)

type fakeMLEventStore struct {
	handleErr error
	allowed   bool
	task      *processing.WriteReportsJob
	taskErr   error
}

func (f *fakeMLEventStore) LessonReportsTask(context.Context, string, time.Time) (processing.WriteReportsJob, error) {
	if f.task == nil && f.taskErr == nil {
		return processing.WriteReportsJob{}, models.ErrNotFound
	}
	if f.taskErr != nil {
		return processing.WriteReportsJob{}, f.taskErr
	}
	return *f.task, nil
}

type fakeReportsPublisher struct {
	jobs []processing.WriteReportsJob
	err  error
}

func (f *fakeReportsPublisher) PublishWriteReports(_ context.Context, job processing.WriteReportsJob) error {
	f.jobs = append(f.jobs, job)
	return f.err
}

func (f *fakeMLEventStore) HandleMLEvent(context.Context, processing.Event) error { return f.handleErr }

func (*fakeMLEventStore) RejectMLEvent(context.Context, processing.Event, error) error { return nil }

func (f *fakeMLEventStore) LessonProcessingAllowed(context.Context, string) (bool, error) {
	return f.allowed, nil
}

func TestMLEventServiceRemovesCheckpointsWrittenAfterConsentWithdrawal(t *testing.T) {
	lessonID := "lesson-id"
	noConsent := fmt.Errorf("%w: %w", processing.ErrPermanentEvent, models.ErrConsentRequired)
	result := processing.Event{Type: "result", LessonID: &lessonID}
	failed := processing.Event{Type: "status", LessonID: &lessonID, Status: &processing.StatusEvent{State: "failed"}}
	running := processing.Event{Type: "status", LessonID: &lessonID, Status: &processing.StatusEvent{State: "processing"}}
	temporary := errors.New("database is down")
	tests := []struct {
		name    string
		event   processing.Event
		store   fakeMLEventStore
		removed int
	}{
		{"result without consent", result, fakeMLEventStore{handleErr: noConsent}, 1},
		{"failed stage without consent", failed, fakeMLEventStore{}, 1},
		{"running stage", running, fakeMLEventStore{}, 0},
		{"result with consent", result, fakeMLEventStore{allowed: true}, 0},
		{"temporary error", result, fakeMLEventStore{handleErr: temporary}, 0},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			media := &fakeConsentMedia{}
			service, err := NewMLEventService(&test.store, media, &fakeReportsPublisher{})
			if err != nil {
				t.Fatal(err)
			}
			if err := service.HandleMLEvent(context.Background(), test.event); !errors.Is(err, test.store.handleErr) {
				t.Fatalf("error = %v, want %v", err, test.store.handleErr)
			}
			if len(media.removedPrefixes) != test.removed {
				t.Fatalf("removed prefixes = %v, want %d", media.removedPrefixes, test.removed)
			}
		})
	}

	media := &fakeConsentMedia{err: errors.New("storage is down")}
	service, err := NewMLEventService(&fakeMLEventStore{handleErr: noConsent}, media, &fakeReportsPublisher{})
	if err != nil {
		t.Fatal(err)
	}
	if err := service.HandleMLEvent(context.Background(), result); err == nil || errors.Is(err, processing.ErrPermanentEvent) {
		t.Fatalf("a failed cleanup must be repeated, got %v", err)
	}
}

func TestMLEventServiceOrdersReportsAfterTheAnalysis(t *testing.T) {
	lessonID := "9c0e0126-55c1-4478-9403-000ed8e4c6a0"
	event := func(kind string) processing.Event {
		return processing.Event{
			MessageID: "6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924", CreatedAt: time.Date(2027, 1, 2, 10, 0, 0, 0, time.UTC),
			Type: "result", LessonID: &lessonID, Result: &processing.ResultEvent{Kind: kind},
		}
	}
	task := &processing.WriteReportsJob{LessonIndex: 50}
	handle := func(store fakeMLEventStore, publisher *fakeReportsPublisher, event processing.Event) error {
		t.Helper()
		service, err := NewMLEventService(&store, &fakeConsentMedia{}, publisher)
		if err != nil {
			t.Fatal(err)
		}
		return service.HandleMLEvent(context.Background(), event)
	}

	// The same event gives the same task, so a repeated delivery is recognised by the worker and the API.
	publisher := &fakeReportsPublisher{}
	for range 2 {
		if err := handle(fakeMLEventStore{allowed: true, task: task}, publisher, event("analysis")); err != nil {
			t.Fatal(err)
		}
	}
	if len(publisher.jobs) != 2 {
		t.Fatalf("published %d tasks", len(publisher.jobs))
	}
	job := publisher.jobs[0]
	if job.MessageID == "" || job.MessageID == event("").MessageID || job.MessageID != publisher.jobs[1].MessageID ||
		!job.CreatedAt.Equal(event("").CreatedAt) || job.Type != "write_reports" || job.SchemaVersion != "1.2" ||
		job.LessonID != lessonID || job.LessonIndex != 50 {
		t.Fatalf("unexpected task: %+v", job)
	}

	permanent := fmt.Errorf("%w: broken", processing.ErrPermanentEvent)
	for name, test := range map[string]struct {
		store fakeMLEventStore
		event processing.Event
	}{
		"transcript":         {fakeMLEventStore{allowed: true, task: task}, event("transcript")},
		"reports":            {fakeMLEventStore{allowed: true, task: task}, event("reports")},
		"no consent":         {fakeMLEventStore{task: task}, event("analysis")},
		"nothing to report":  {fakeMLEventStore{allowed: true}, event("analysis")},
		"analysis not saved": {fakeMLEventStore{allowed: true, task: task, handleErr: permanent}, event("analysis")},
	} {
		publisher := &fakeReportsPublisher{}
		if err := handle(test.store, publisher, test.event); !errors.Is(err, test.store.handleErr) || len(publisher.jobs) != 0 {
			t.Fatalf("%s: error = %v, tasks = %d", name, err, len(publisher.jobs))
		}
	}

	// A temporary failure returns the event to the queue, and the task is sent later.
	down := errors.New("queue is down")
	if err := handle(fakeMLEventStore{allowed: true, task: task}, &fakeReportsPublisher{err: down}, event("analysis")); !errors.Is(err, down) {
		t.Fatalf("a failed publish was lost: %v", err)
	}
	if err := handle(fakeMLEventStore{allowed: true, taskErr: down}, &fakeReportsPublisher{}, event("analysis")); !errors.Is(err, down) {
		t.Fatalf("a failed read was lost: %v", err)
	}
}
