package handlers

import (
	"errors"
	"log/slog"
	"net/http"

	"knowledge-control/backend/services"
)

type consentTextService interface {
	Get(language, role string) (services.ConsentText, error)
}

type consentTextHandlers struct {
	service consentTextService
	logger  *slog.Logger
}

func newConsentTextHandlers(service consentTextService, logger *slog.Logger) *consentTextHandlers {
	return &consentTextHandlers{service: service, logger: logger}
}

func (h *consentTextHandlers) Get(w http.ResponseWriter, r *http.Request) {
	text, err := h.service.Get(r.URL.Query().Get("language"), r.URL.Query().Get("role"))
	switch {
	case errors.Is(err, services.ErrInvalidConsentTextRequest):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "supported language and role are required")
	case errors.Is(err, services.ErrConsentTextUnavailable):
		h.logger.ErrorContext(r.Context(), "consent text is unavailable",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "consent_text_unavailable", "consent text is not configured")
	case err != nil:
		h.logger.ErrorContext(r.Context(), "consent text request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	default:
		writeJSON(w, r, h.logger, http.StatusOK, text)
	}
}
