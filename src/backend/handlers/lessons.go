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

type LessonService interface {
	Create(context.Context, string, services.CreateLessonInput) (models.LessonUploadResponse, error)
	CompleteUpload(context.Context, string, string) (models.Lesson, error)
	List(context.Context, string, string) ([]models.Lesson, error)
	Get(context.Context, string, string) (models.Lesson, error)
	Transcript(context.Context, string, string) (models.LessonTranscript, error)
	Analysis(context.Context, string, string) (models.LessonAnalysis, error)
	Report(context.Context, string, string) (models.LessonReport, error)
	UpdateTopicAssessment(context.Context, string, string, string, string) (models.LessonAnalysis, error)
	AudioURL(context.Context, string, string) (services.LessonAudioResponse, error)
	Retry(context.Context, string, string) (models.Lesson, error)
	RetryReport(context.Context, string, string) (models.Lesson, error)
	CorrectSpeakers(context.Context, string, string, services.CorrectSpeakersInput) (models.Lesson, error)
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
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid lesson request")
		return
	}
	upload, err := h.service.Create(r.Context(), token, input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, upload)
}

func (h *lessonHandlers) CompleteUpload(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	lesson, err := h.service.CompleteUpload(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, lesson)
}

func (h *lessonHandlers) List(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	lessons, err := h.service.List(r.Context(), token, r.URL.Query().Get("status"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, lessons)
}

func (h *lessonHandlers) Get(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	lesson, err := h.service.Get(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, lesson)
}

func (h *lessonHandlers) Transcript(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	transcript, err := h.service.Transcript(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, transcript)
}

func (h *lessonHandlers) Analysis(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	analysis, err := h.service.Analysis(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, analysis)
}

func (h *lessonHandlers) Report(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	report, err := h.service.Report(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, report)
}

func (h *lessonHandlers) UpdateTopicAssessment(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.UpdateTopicAssessmentInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid topic assessment request")
		return
	}
	analysis, err := h.service.UpdateTopicAssessment(
		r.Context(), token, chi.URLParam(r, "lesson_id"), chi.URLParam(r, "topic_id"), input.Status,
	)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, analysis)
}

func (h *lessonHandlers) AudioURL(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	audio, err := h.service.AudioURL(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, audio)
}

func (h *lessonHandlers) Retry(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	lesson, err := h.service.Retry(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusAccepted, lesson)
}

func (h *lessonHandlers) RetryReport(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	lesson, err := h.service.RetryReport(r.Context(), token, chi.URLParam(r, "lesson_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusAccepted, lesson)
}

func (h *lessonHandlers) CorrectSpeakers(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.CorrectSpeakersInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid speakers request")
		return
	}
	lesson, err := h.service.CorrectSpeakers(r.Context(), token, chi.URLParam(r, "lesson_id"), input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusAccepted, lesson)
}

func (h *lessonHandlers) writeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, services.ErrUnauthorized):
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
	case errors.Is(err, services.ErrForbidden):
		writeError(w, r, h.logger, http.StatusForbidden, "forbidden", "this role can not use the lesson endpoint")
	case errors.Is(err, services.ErrLessonDependency):
		h.logger.ErrorContext(r.Context(), "lesson request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "lesson service unavailable")
	case errors.Is(err, models.ErrConsentRequired):
		writeError(w, r, h.logger, http.StatusForbidden, "consent_required", "active processing consent is required")
	case errors.Is(err, services.ErrInvalidInput):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid lesson input")
	case errors.Is(err, services.ErrInvalidAssessmentStatus):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "status must be learned, partly_learned, not_learned, or not_assessed")
	case errors.Is(err, models.ErrInvalidSpeakers):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_speakers", "the roles must change and give at least one teacher and one student")
	case errors.Is(err, models.ErrReportNotRetryable):
		writeError(w, r, h.logger, http.StatusConflict, "report_not_retryable", "the report is ready, is being written or has no analysis")
	case errors.Is(err, services.ErrLessonNotRetryable):
		writeError(w, r, h.logger, http.StatusConflict, "lesson_not_retryable", "lesson cannot be processed again in its current state")
	case errors.Is(err, services.ErrLessonFileTooLarge):
		writeError(w, r, h.logger, http.StatusRequestEntityTooLarge, "file_too_large", "lesson file must not exceed 2 GiB")
	case errors.Is(err, services.ErrUnsupportedLessonFile):
		writeError(w, r, h.logger, http.StatusUnsupportedMediaType, "unsupported_file", "only MP4, MOV, MKV, WEBM, MP3, WAV, M4A, and OGG files are accepted")
	case errors.Is(err, services.ErrLessonUploadIncomplete):
		writeError(w, r, h.logger, http.StatusConflict, "upload_incomplete", "the uploaded file is not available in storage")
	case errors.Is(err, services.ErrLessonUploadMismatch):
		writeError(w, r, h.logger, http.StatusBadRequest, "upload_mismatch", "uploaded file size or content type does not match the request")
	case errors.Is(err, models.ErrLessonUploadUnavailable):
		writeError(w, r, h.logger, http.StatusConflict, "upload_unavailable", "lesson is not awaiting upload confirmation")
	case errors.Is(err, models.ErrNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "active enrollment or lesson not found")
	default:
		h.logger.ErrorContext(r.Context(), "lesson request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}
