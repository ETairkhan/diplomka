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

type ConsentService interface {
	List(context.Context, string, string) ([]models.Consent, error)
	Give(context.Context, string, string, string, string, string) (models.Consent, error)
	Revoke(context.Context, string, string, string) error
}

type consentHandlers struct {
	service ConsentService
	logger  *slog.Logger
}

type giveConsentRequest struct {
	Language    string `json:"language"`
	Type        string `json:"type"`
	TextVersion string `json:"text_version"`
}

func newConsentHandlers(service ConsentService, logger *slog.Logger) *consentHandlers {
	return &consentHandlers{service: service, logger: logger}
}

func (h *consentHandlers) List(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	consents, err := h.service.List(r.Context(), token, chi.URLParam(r, "student_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, consents)
}

func (h *consentHandlers) Give(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input giveConsentRequest
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	consent, err := h.service.Give(
		r.Context(),
		token,
		chi.URLParam(r, "student_id"),
		input.Language,
		input.Type,
		input.TextVersion,
	)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, consent)
}

func (h *consentHandlers) Revoke(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	err := h.service.Revoke(
		r.Context(),
		token,
		chi.URLParam(r, "student_id"),
		chi.URLParam(r, "type"),
	)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *consentHandlers) writeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, services.ErrUnauthorized):
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
	case errors.Is(err, services.ErrForbidden):
		writeError(w, r, h.logger, http.StatusForbidden, "forbidden", "parent or adult student role required")
	case errors.Is(err, services.ErrInvalidInput):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid consent type or text version")
	case errors.Is(err, models.ErrNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "student not found")
	case errors.Is(err, models.ErrConsentNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "consent_not_found", "active consent not found")
	case errors.Is(err, services.ErrAuthDependency) || errors.Is(err, services.ErrConsentDependency):
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "consent service unavailable")
	default:
		h.logger.ErrorContext(r.Context(), "consent request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}
