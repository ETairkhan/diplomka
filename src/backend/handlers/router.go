package handlers

import (
	"log/slog"
	"net/http"

	"knowledge-control/backend/api"

	"github.com/go-chi/chi/v5"
)

func NewRouter(
	health HealthService,
	auth AuthService,
	students StudentService,
	learning LearningService,
	consents ConsentService,
	consentTexts consentTextService,
	lessons LessonService,
	logger *slog.Logger,
	corsOrigin string,
	secureCookies bool,
	materialsTopics ...MaterialsTopicsService,
) http.Handler {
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
	router.Patch("/me", authHandlers.UpdateProfile)
	router.Get("/organization/settings", authHandlers.GetOrganizationSettings)
	router.Patch("/organization/settings", authHandlers.UpdateOrganizationSettings)
	router.Post("/invites", authHandlers.CreateInvitation)
	router.Get("/invites", authHandlers.ListInvitations)
	router.Get("/invites/{token}", authHandlers.GetInvitation)
	router.Post("/invites/{token}/accept", authHandlers.AcceptInvitation)
	router.Post("/invites/{invitation_id}/resend", authHandlers.ResendInvitation)
	router.Get("/team", authHandlers.ListTeam)
	learningHandlers := newLearningHandlers(learning, logger)
	router.Get("/subjects", learningHandlers.ListSubjects)
	router.Post("/subjects", learningHandlers.CreateSubject)
	router.Post("/enrollments", learningHandlers.CreateEnrollment)
	studentHandlers := newStudentHandlers(students, logger)
	router.Get("/students", studentHandlers.List)
	router.Post("/students", studentHandlers.Create)
	router.Get("/students/{student_id}", studentHandlers.Get)
	consentHandlers := newConsentHandlers(consents, logger)
	router.Get("/students/{student_id}/consents", consentHandlers.List)
	router.Post("/students/{student_id}/consents", consentHandlers.Give)
	router.Delete("/students/{student_id}/consents/{type}", consentHandlers.Revoke)
	lessonHandlers := newLessonHandlers(lessons, logger)
	router.Get("/lessons", lessonHandlers.List)
	router.Post("/lessons", lessonHandlers.Create)
	router.Get("/lessons/{lesson_id}", lessonHandlers.Get)
	router.Post("/lessons/{lesson_id}/upload-complete", lessonHandlers.CompleteUpload)
	router.Get("/lessons/{lesson_id}/transcript", lessonHandlers.Transcript)
	router.Get("/lessons/{lesson_id}/analysis", lessonHandlers.Analysis)
	router.Get("/lessons/{lesson_id}/report", lessonHandlers.Report)
	router.Patch("/lessons/{lesson_id}/topics/{topic_id}", lessonHandlers.UpdateTopicAssessment)
	router.Get("/lessons/{lesson_id}/audio", lessonHandlers.AudioURL)
	router.Post("/lessons/{lesson_id}/retry", lessonHandlers.Retry)
	router.Post("/lessons/{lesson_id}/report/retry", lessonHandlers.RetryReport)
	router.Patch("/lessons/{lesson_id}/speakers", lessonHandlers.CorrectSpeakers)
	router.Get("/consents/text", newConsentTextHandlers(consentTexts, logger).Get)
	if len(materialsTopics) > 0 && materialsTopics[0] != nil {
		materialHandlers := newMaterialsTopicsHandlers(materialsTopics[0], logger)
		router.Get("/subjects/{subject_id}/materials", materialHandlers.ListMaterials)
		router.Post("/subjects/{subject_id}/materials", materialHandlers.Upload)
		router.Get("/materials/{material_id}", materialHandlers.GetMaterial)
		router.Put("/materials/{material_id}", materialHandlers.Replace)
		router.Get("/subjects/{subject_id}/topics", materialHandlers.ListTopics)
		router.Post("/subjects/{subject_id}/topics", materialHandlers.CreateTopic)
		router.Post("/topics/{topic_id}/confirm", materialHandlers.ConfirmTopic)
		router.Patch("/topics/{topic_id}", materialHandlers.RenameTopic)
		router.Post("/topics/{topic_id}/merge", materialHandlers.MergeTopic)
		router.Delete("/topics/{topic_id}", materialHandlers.DeleteTopic)
	}
	router.NotFound(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, r, logger, http.StatusNotFound, "not_found", "resource not found")
	})
	router.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, r, logger, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
	})

	return withRequestID(logger, CORS(corsOrigin, router))
}
