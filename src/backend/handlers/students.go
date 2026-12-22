package handlers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"knowledge-control/backend/models"
	"knowledge-control/backend/services"

	"github.com/go-chi/chi/v5"
)

type StudentService interface {
	GetStudent(context.Context, string, string) (models.StudentProfile, error)
}

type studentHandlers struct {
	service StudentService
	logger  *slog.Logger
}

func newStudentHandlers(service StudentService, logger *slog.Logger) *studentHandlers {
	return &studentHandlers{service: service, logger: logger}
}

func (h *studentHandlers) Get(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	student, err := h.service.GetStudent(r.Context(), token, chi.URLParam(r, "student_id"))
	if errors.Is(err, models.ErrNotFound) {
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "student not found")
		return
	}
	if errors.Is(err, services.ErrUnauthorized) {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
		return
	}
	if errors.Is(err, services.ErrAuthDependency) {
		h.logger.ErrorContext(r.Context(), "student access check failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "student service unavailable")
		return
	}
	if err != nil {
		h.logger.ErrorContext(r.Context(), "student request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, student)
}
