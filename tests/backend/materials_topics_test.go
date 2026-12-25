package backendtests

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"knowledge-control/backend/handlers"
	"knowledge-control/backend/models"
	"knowledge-control/backend/services"
)

func TestMaterialsAndTopicsRoutesAndOpenAPI(t *testing.T) {
	service := testMaterialsTopicsService{}
	handler := handlers.NewRouter(
		testHealthService{}, nil, nil, nil, nil, nil, nil,
		slog.New(slog.NewJSONHandler(io.Discard, nil)), "", false, service,
	)
	tests := []struct {
		method string
		path   string
		body   string
		status int
		op     string
	}{
		{method: http.MethodPost, path: "/subjects/subject-id/materials", status: http.StatusCreated, op: "      operationId: uploadSubjectMaterial"},
		{method: http.MethodGet, path: "/subjects/subject-id/materials", status: http.StatusOK, op: "      operationId: listSubjectMaterials"},
		{method: http.MethodGet, path: "/materials/material-id", status: http.StatusOK, op: "      operationId: getMaterial"},
		{method: http.MethodPut, path: "/materials/material-id", status: http.StatusCreated, op: "      operationId: replaceMaterial"},
		{method: http.MethodGet, path: "/subjects/subject-id/topics", status: http.StatusOK, op: "      operationId: listSubjectTopics"},
		{method: http.MethodPost, path: "/subjects/subject-id/topics", body: `{"name":"Fractions"}`, status: http.StatusCreated, op: "      operationId: createSubjectTopic"},
		{method: http.MethodPost, path: "/topics/topic-id/confirm", status: http.StatusOK, op: "      operationId: confirmTopic"},
		{method: http.MethodPatch, path: "/topics/topic-id", body: `{"name":"New name"}`, status: http.StatusOK, op: "      operationId: renameTopic"},
		{method: http.MethodPost, path: "/topics/topic-id/merge", body: `{"target_topic_id":"target-id"}`, status: http.StatusNoContent, op: "      operationId: mergeTopic"},
		{method: http.MethodDelete, path: "/topics/topic-id", status: http.StatusNoContent, op: "      operationId: deleteTopic"},
	}

	for _, test := range tests {
		t.Run(test.method+" "+test.path, func(t *testing.T) {
			var body io.Reader = strings.NewReader(test.body)
			contentType := "application/json"
			if test.method == http.MethodPost && strings.HasSuffix(test.path, "/materials") ||
				test.method == http.MethodPut && strings.HasPrefix(test.path, "/materials/") {
				multipartBody, multipartContentType := testMaterialUpload(t)
				body = multipartBody
				contentType = multipartContentType
			}
			request := httptest.NewRequest(test.method, test.path, body)
			request.Header.Set("Authorization", "Bearer test-token")
			request.Header.Set("Content-Type", contentType)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("expected status %d, got %d: %s", test.status, response.Code, response.Body.String())
			}

			specResponse := httptest.NewRecorder()
			handler.ServeHTTP(specResponse, httptest.NewRequest(http.MethodGet, "/openapi.yaml", nil))
			spec := strings.ReplaceAll(specResponse.Body.String(), "\r\n", "\n")
			if !strings.Contains(spec, test.op) {
				t.Errorf("OpenAPI is missing operation %q", test.op)
			}
		})
	}
}

func TestMaterialUploadRequiresBearerToken(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{}, nil, nil, nil, nil, nil, nil,
		slog.New(slog.NewJSONHandler(io.Discard, nil)), "", false, testMaterialsTopicsService{},
	)
	body, contentType := testMaterialUpload(t)
	request := httptest.NewRequest(http.MethodPost, "/subjects/subject-id/materials", body)
	request.Header.Set("Content-Type", contentType)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("expected unauthorized response, got %d: %s", response.Code, response.Body.String())
	}
}

func testMaterialUpload(t *testing.T) (*bytes.Buffer, string) {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	if err := writer.WriteField("teaching_language", "en"); err != nil {
		t.Fatal(err)
	}
	file, err := writer.CreateFormFile("file", "lesson.pdf")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := file.Write([]byte("%PDF-1.7 fixture")); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return &body, writer.FormDataContentType()
}

type testMaterialsTopicsService struct{}

func (testMaterialsTopicsService) Upload(_ context.Context, _ string, input services.UploadMaterialInput) (models.Material, error) {
	return models.Material{ID: "material-id", SubjectID: input.SubjectID, FileName: input.FileName, Status: "processing"}, nil
}

func (testMaterialsTopicsService) ListMaterials(context.Context, string, string) ([]models.Material, error) {
	return []models.Material{}, nil
}

func (testMaterialsTopicsService) GetMaterial(context.Context, string, string) (models.Material, error) {
	return models.Material{ID: "material-id", Status: "processing"}, nil
}

func (testMaterialsTopicsService) ListTopics(context.Context, string, string) ([]models.Topic, error) {
	return []models.Topic{}, nil
}

func (testMaterialsTopicsService) CreateTopic(context.Context, string, string, services.CreateTopicInput) (models.Topic, error) {
	return models.Topic{ID: "topic-id", Status: "suggested", Source: "material"}, nil
}

func (testMaterialsTopicsService) ConfirmTopic(context.Context, string, string) (models.Topic, error) {
	return models.Topic{ID: "topic-id", Status: "confirmed"}, nil
}

func (testMaterialsTopicsService) RenameTopic(context.Context, string, string, services.RenameTopicInput) (models.Topic, error) {
	return models.Topic{ID: "topic-id", Status: "confirmed"}, nil
}

func (testMaterialsTopicsService) MergeTopic(context.Context, string, string, services.MergeTopicInput) error {
	return nil
}

func (testMaterialsTopicsService) DeleteTopic(context.Context, string, string) error {
	return nil
}
