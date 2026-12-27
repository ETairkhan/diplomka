package services

import (
	"context"
	"errors"
	"fmt"

	"knowledge-control/backend/processing"
)

type MLEventStore interface {
	processing.EventHandler
	LessonProcessingAllowed(context.Context, string) (bool, error)
}

type CheckpointCleaner interface {
	RemovePrefix(context.Context, string) error
}

// MLEventService saves ML events. The worker may still be busy with a lesson when its
// consent is withdrawn and write new checkpoints after the cleanup, so they are removed
// again when the results of that lesson arrive.
type MLEventService struct {
	store       MLEventStore
	checkpoints CheckpointCleaner
}

func NewMLEventService(store MLEventStore, checkpoints CheckpointCleaner) (*MLEventService, error) {
	if store == nil || checkpoints == nil {
		return nil, errors.New("ML event dependencies are required")
	}
	return &MLEventService{store: store, checkpoints: checkpoints}, nil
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
	}
	return handleErr
}

func (s *MLEventService) RejectMLEvent(ctx context.Context, event processing.Event, cause error) error {
	return s.store.RejectMLEvent(ctx, event, cause)
}
