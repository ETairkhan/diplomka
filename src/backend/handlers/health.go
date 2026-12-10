package handlers

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
)

type HealthService interface {
	Check(context.Context) error
}

func Health(service HealthService, logger *slog.Logger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := service.Check(r.Context()); err != nil {
			logger.ErrorContext(r.Context(), "health check failed",
				"request_id", requestIDFromContext(r.Context()),
				"error", err,
			)
			writeError(w, r, logger, http.StatusServiceUnavailable, "service_unavailable", "service unavailable")
			return
		}

		writeJSON(w, r, logger, http.StatusOK, map[string]string{
			"status":     "ok",
			"request_id": requestIDFromContext(r.Context()),
		})
	}
}

func writeJSON(w http.ResponseWriter, r *http.Request, logger *slog.Logger, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		logger.ErrorContext(r.Context(), "failed to write JSON response",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
	}
}
