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
	CreateStudent(context.Context, string, services.CreateStudentInput) (models.StudentProfile, error)
	ListStudents(context.Context, string) ([]models.StudentListItem, error)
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
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, student)
}

func (h *studentHandlers) Create(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.CreateStudentInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	student, err := h.service.CreateStudent(r.Context(), token, input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, student)
}

func (h *studentHandlers) List(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	students, err := h.service.ListStudents(r.Context(), token)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, students)
}

func (h *studentHandlers) writeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, models.ErrNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "student not found")
	case errors.Is(err, services.ErrUnauthorized):
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
	case errors.Is(err, services.ErrForbidden):
		writeError(w, r, h.logger, http.StatusForbidden, "forbidden", "role is not allowed to perform this operation")
	case errors.Is(err, services.ErrInvalidInput):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid student input")
	case errors.Is(err, services.ErrAuthDependency):
		h.logger.ErrorContext(r.Context(), "student access check failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "student service unavailable")
	default:
		h.logger.ErrorContext(r.Context(), "student request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}
