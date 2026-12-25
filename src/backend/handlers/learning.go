package handlers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"knowledge-control/backend/models"
	"knowledge-control/backend/services"
)

type LearningService interface {
	CreateSubject(context.Context, string, services.CreateSubjectInput) (models.Subject, error)
	ListSubjects(context.Context, string) ([]models.Subject, error)
	CreateEnrollment(context.Context, string, services.CreateEnrollmentInput) (models.Enrollment, error)
}

type learningHandlers struct {
	service LearningService
	logger  *slog.Logger
}

func newLearningHandlers(service LearningService, logger *slog.Logger) *learningHandlers {
	return &learningHandlers{service: service, logger: logger}
}

func (h *learningHandlers) CreateSubject(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.CreateSubjectInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	subject, err := h.service.CreateSubject(r.Context(), token, input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, subject)
}

func (h *learningHandlers) ListSubjects(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	subjects, err := h.service.ListSubjects(r.Context(), token)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, subjects)
}

func (h *learningHandlers) CreateEnrollment(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.CreateEnrollmentInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	enrollment, err := h.service.CreateEnrollment(r.Context(), token, input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, enrollment)
}

func (h *learningHandlers) writeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, services.ErrUnauthorized):
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
	case errors.Is(err, services.ErrForbidden):
		writeError(w, r, h.logger, http.StatusForbidden, "forbidden", "role is not allowed to perform this operation")
	case errors.Is(err, services.ErrInvalidInput):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid subject or enrollment input")
	case errors.Is(err, models.ErrSubjectAlreadyExists):
		writeError(w, r, h.logger, http.StatusConflict, "subject_already_exists", "subject already exists in organization")
	case errors.Is(err, models.ErrNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "student, teacher or subject not found in organization")
	case errors.Is(err, services.ErrAuthDependency):
		h.logger.ErrorContext(r.Context(), "learning structure request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "learning structure service unavailable")
	default:
		h.logger.ErrorContext(r.Context(), "learning structure request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}
