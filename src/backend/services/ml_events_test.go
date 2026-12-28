package services

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
)

type fakeMLEventStore struct {
	handleErr error
	allowed   bool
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
			service, err := NewMLEventService(&test.store, media)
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
	service, err := NewMLEventService(&fakeMLEventStore{handleErr: noConsent}, media)
	if err != nil {
		t.Fatal(err)
	}
	if err := service.HandleMLEvent(context.Background(), result); err == nil || errors.Is(err, processing.ErrPermanentEvent) {
		t.Fatalf("a failed cleanup must be repeated, got %v", err)
	}
}
