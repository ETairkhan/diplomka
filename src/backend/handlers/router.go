package handlers

import (
	"log/slog"
	"net/http"

	"knowledge-control/backend/api"

	"github.com/go-chi/chi/v5"
)

func NewRouter(health HealthService, auth AuthService, students StudentService, logger *slog.Logger, corsOrigin string, secureCookies bool) http.Handler {
	router := chi.NewRouter()
	router.Get("/health", Health(health, logger))
	router.Get("/openapi.yaml", api.OpenAPISpec)
	router.Get("/docs", api.SwaggerUI)
	authHandlers := newAuthHandlers(auth, logger, secureCookies)
	router.Post("/auth/register-org", authHandlers.RegisterOrg)
	router.Post("/auth/login", authHandlers.Login)
	router.Post("/auth/refresh", authHandlers.Refresh)
	router.Post("/auth/logout", authHandlers.Logout)
	router.Get("/me", authHandlers.Me)
	router.Post("/invites", authHandlers.CreateInvitation)
	router.Get("/invites/{token}", authHandlers.GetInvitation)
	router.Post("/invites/{token}/accept", authHandlers.AcceptInvitation)
	router.Get("/students/{student_id}", newStudentHandlers(students, logger).Get)
	router.NotFound(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, r, logger, http.StatusNotFound, "not_found", "resource not found")
	})
	router.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, r, logger, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
	})

	return withRequestID(logger, CORS(corsOrigin, router))
}
