package services

import "context"

type HealthRepository interface {
	Ping(context.Context) error
}

type Health struct {
	repository HealthRepository
}

func NewHealth(repository HealthRepository) *Health {
	return &Health{repository: repository}
}

func (h *Health) Check(ctx context.Context) error {
	return h.repository.Ping(ctx)
}
