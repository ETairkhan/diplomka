package handlers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"knowledge-control/backend/models"
	"knowledge-control/backend/services"
)

type LessonService interface {
	Create(context.Context, string, services.CreateLessonInput) (models.Lesson, error)
}

type lessonHandlers struct {
	service LessonService
	logger  *slog.Logger
}

func newLessonHandlers(service LessonService, logger *slog.Logger) *lessonHandlers {
	return &lessonHandlers{service: service, logger: logger}
}

func (h *lessonHandlers) Create(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.CreateLessonInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	lesson, err := h.service.Create(r.Context(), token, input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, lesson)
}

func (h *lessonHandlers) writeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, services.ErrUnauthorized):
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
	case errors.Is(err, services.ErrForbidden):
		writeError(w, r, h.logger, http.StatusForbidden, "forbidden", "teacher role required")
	case errors.Is(err, services.ErrInvalidInput):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid lesson input")
	case errors.Is(err, models.ErrNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "active enrollment not found")
	case errors.Is(err, models.ErrConsentRequired):
		writeError(w, r, h.logger, http.StatusForbidden, "consent_required", "active processing consent is required")
	case errors.Is(err, services.ErrAuthDependency):
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "lesson service unavailable")
	default:
		h.logger.ErrorContext(r.Context(), "lesson creation failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}
