package services

import (
	"context"
	"errors"
	"fmt"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"

	"github.com/google/uuid"
)

type MLEventStore interface {
	processing.EventHandler
	LessonProcessingAllowed(context.Context, string) (bool, error)
	LessonReportsTask(context.Context, string, time.Time) (processing.WriteReportsJob, error)
}

type ReportsTaskPublisher interface {
	PublishWriteReports(context.Context, processing.WriteReportsJob) error
}

type CheckpointCleaner interface {
	RemovePrefix(context.Context, string) error
}

// MLEventService saves ML events and orders the reports when an analysis is saved. The worker may still be busy with a lesson when its
// consent is withdrawn and write new checkpoints after the cleanup, so they are removed
// again when the results of that lesson arrive.
type MLEventService struct {
	store       MLEventStore
	checkpoints CheckpointCleaner
	publisher   ReportsTaskPublisher
}

func NewMLEventService(
	store MLEventStore, checkpoints CheckpointCleaner, publisher ReportsTaskPublisher,
) (*MLEventService, error) {
	if store == nil || checkpoints == nil || publisher == nil {
		return nil, errors.New("ML event dependencies are required")
	}
	return &MLEventService{store: store, checkpoints: checkpoints, publisher: publisher}, nil
}

func (s *MLEventService) HandleMLEvent(ctx context.Context, event processing.Event) error {
	handleErr := s.store.HandleMLEvent(ctx, event)
	if handleErr != nil && !errors.Is(handleErr, processing.ErrPermanentEvent) {
		return handleErr
	}
	mayLeaveCheckpoints := event.Type == "result" || event.Status != nil && event.Status.State == "failed"
	if event.LessonID != nil && mayLeaveCheckpoints {
		allowed, err := s.store.LessonProcessingAllowed(ctx, *event.LessonID)
		if err != nil {
			return err
		}
		if !allowed {
			if err := s.checkpoints.RemovePrefix(ctx, "checkpoints/"+*event.LessonID+"/"); err != nil {
				return fmt.Errorf("remove checkpoints of a lesson without consent: %w", err)
			}
		}
		if allowed && handleErr == nil && event.Result != nil && event.Result.Kind == "analysis" {
			return s.orderReports(ctx, event)
		}
	}
	return handleErr
}

// orderReports runs after the analysis is committed. An error returns the event to the queue, and
// the next delivery sends the task again. Its id and time come from the event, so the worker and
// the API recognise a task that was sent twice.
func (s *MLEventService) orderReports(ctx context.Context, event processing.Event) error {
	job, err := s.store.LessonReportsTask(ctx, *event.LessonID, event.CreatedAt)
	if errors.Is(err, models.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	analysisID, err := uuid.Parse(event.MessageID)
	if err != nil {
		return fmt.Errorf("%w: analysis message id: %v", processing.ErrPermanentEvent, err)
	}
	job.MessageID = uuid.NewSHA1(analysisID, []byte("write_reports")).String()
	job.SchemaVersion = "1.2"
	job.CreatedAt = event.CreatedAt.UTC()
	job.Type = "write_reports"
	job.LessonID = *event.LessonID
	if err := s.publisher.PublishWriteReports(ctx, job); err != nil {
		return fmt.Errorf("publish lesson reports task: %w", err)
	}
	return nil
}

func (s *MLEventService) RejectMLEvent(ctx context.Context, event processing.Event, cause error) error {
	return s.store.RejectMLEvent(ctx, event, cause)
}
