package handlers

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"strings"

	"knowledge-control/backend/models"
	"knowledge-control/backend/services"

	"github.com/go-chi/chi/v5"
)

type MaterialsTopicsService interface {
	Upload(context.Context, string, services.UploadMaterialInput) (models.Material, error)
	ListMaterials(context.Context, string, string) ([]models.Material, error)
	GetMaterial(context.Context, string, string) (models.Material, error)
	ListTopics(context.Context, string, string) ([]models.Topic, error)
	CreateTopic(context.Context, string, string, services.CreateTopicInput) (models.Topic, error)
	ConfirmTopic(context.Context, string, string) (models.Topic, error)
	RenameTopic(context.Context, string, string, services.RenameTopicInput) (models.Topic, error)
	MergeTopic(context.Context, string, string, services.MergeTopicInput) error
	DeleteTopic(context.Context, string, string) error
}

type materialsTopicsHandlers struct {
	service MaterialsTopicsService
	logger  *slog.Logger
}

func newMaterialsTopicsHandlers(service MaterialsTopicsService, logger *slog.Logger) *materialsTopicsHandlers {
	return &materialsTopicsHandlers{service: service, logger: logger}
}

func (h *materialsTopicsHandlers) Upload(w http.ResponseWriter, r *http.Request) {
	h.upload(w, r, "")
}

func (h *materialsTopicsHandlers) Replace(w http.ResponseWriter, r *http.Request) {
	h.upload(w, r, chi.URLParam(r, "material_id"))
}

func (h *materialsTopicsHandlers) upload(w http.ResponseWriter, r *http.Request, replaceID string) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, services.MaxMaterialSize+(1<<20))
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		var maxBytesError *http.MaxBytesError
		if errors.As(err, &maxBytesError) || errors.Is(err, multipart.ErrMessageTooLarge) {
			h.writeError(w, r, services.ErrFileTooLarge)
		} else {
			writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "expected multipart form with a file")
		}
		return
	}
	if r.MultipartForm != nil {
		defer func() { _ = r.MultipartForm.RemoveAll() }()
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	defer func() {
		if err := file.Close(); err != nil {
			h.logger.ErrorContext(r.Context(), "close uploaded material file",
				"request_id", requestIDFromContext(r.Context()),
				"error", err,
			)
		}
	}()
	size, err := file.Seek(0, io.SeekEnd)
	if err != nil {
		h.logger.ErrorContext(r.Context(), "measure uploaded material file",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
		return
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		h.logger.ErrorContext(r.Context(), "rewind uploaded material file",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
		return
	}
	material, err := h.service.Upload(r.Context(), token, services.UploadMaterialInput{
		SubjectID:        chi.URLParam(r, "subject_id"),
		ReplaceMaterial:  replaceID,
		FileName:         header.Filename,
		TeachingLanguage: strings.TrimSpace(r.FormValue("teaching_language")),
		File:             file,
		Size:             size,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, material)
}

func (h *materialsTopicsHandlers) ListMaterials(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	materials, err := h.service.ListMaterials(r.Context(), token, chi.URLParam(r, "subject_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, materials)
}

func (h *materialsTopicsHandlers) GetMaterial(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	material, err := h.service.GetMaterial(r.Context(), token, chi.URLParam(r, "material_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, material)
}

func (h *materialsTopicsHandlers) ListTopics(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	topics, err := h.service.ListTopics(r.Context(), token, chi.URLParam(r, "subject_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, topics)
}

func (h *materialsTopicsHandlers) CreateTopic(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.CreateTopicInput
	if err := decodeJSON(w, r, &input); err != nil {
		h.writeError(w, r, err)
		return
	}
	topic, err := h.service.CreateTopic(r.Context(), token, chi.URLParam(r, "subject_id"), input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, topic)
}

func (h *materialsTopicsHandlers) ConfirmTopic(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	topic, err := h.service.ConfirmTopic(r.Context(), token, chi.URLParam(r, "topic_id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, topic)
}

func (h *materialsTopicsHandlers) RenameTopic(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.RenameTopicInput
	if err := decodeJSON(w, r, &input); err != nil {
		h.writeError(w, r, err)
		return
	}
	topic, err := h.service.RenameTopic(r.Context(), token, chi.URLParam(r, "topic_id"), input)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, topic)
}

func (h *materialsTopicsHandlers) MergeTopic(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.MergeTopicInput
	if err := decodeJSON(w, r, &input); err != nil {
		h.writeError(w, r, err)
		return
	}
	if err := h.service.MergeTopic(r.Context(), token, chi.URLParam(r, "topic_id"), input); err != nil {
		h.writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *materialsTopicsHandlers) DeleteTopic(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	if err := h.service.DeleteTopic(r.Context(), token, chi.URLParam(r, "topic_id")); err != nil {
		h.writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *materialsTopicsHandlers) writeError(w http.ResponseWriter, r *http.Request, err error) {
	var maxBytesError *http.MaxBytesError
	if errors.As(err, &maxBytesError) {
		writeError(w, r, h.logger, http.StatusRequestEntityTooLarge, "file_too_large", "material file must not exceed 20 MiB")
		return
	}
	switch {
	case errors.Is(err, services.ErrUnauthorized):
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
	case errors.Is(err, services.ErrForbidden):
		writeError(w, r, h.logger, http.StatusForbidden, "forbidden", "role is not allowed to perform this operation")
	case errors.Is(err, services.ErrInvalidInput):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid material or topic input")
	case errors.Is(err, services.ErrFileTooLarge):
		writeError(w, r, h.logger, http.StatusRequestEntityTooLarge, "file_too_large", "material file must not exceed 20 MiB")
	case errors.Is(err, services.ErrUnsupportedFile):
		writeError(w, r, h.logger, http.StatusUnsupportedMediaType, "unsupported_file", "only valid PDF, DOCX, PPTX, TXT, and MD files are accepted")
	case errors.Is(err, models.ErrNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "subject, material or topic not found in organization")
	case errors.Is(err, models.ErrTopicNotConfirmable):
		writeError(w, r, h.logger, http.StatusConflict, "topic_not_confirmable", "only new topics can be confirmed")
	case errors.Is(err, services.ErrMaterialsDependency):
		h.logger.ErrorContext(r.Context(), "materials and topics request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "materials and topics service unavailable")
	case errors.Is(err, http.ErrMissingFile):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "multipart field 'file' is required")
	default:
		h.logger.ErrorContext(r.Context(), "materials and topics request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}
