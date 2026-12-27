package backendtests

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
	"knowledge-control/backend/handlers"
)

type testHealthService struct {
	err error
}

func (s testHealthService) Check(context.Context) error {
	return s.err
}

func TestHealth(t *testing.T) {
	var logOutput bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logOutput, nil))
	handler := handlers.NewRouter(testHealthService{}, nil, nil, nil, nil, nil, nil, logger, "http://localhost:5173", false)
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Errorf("expected status 200, got %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"status":"ok"`) {
		t.Errorf("unexpected body: %s", rec.Body.String())
	}
	requestID := rec.Header().Get("X-Request-ID")
	if requestID == "" {
		t.Fatal("expected X-Request-ID response header")
	}
	if !strings.Contains(logOutput.String(), `"request_id":"`+requestID+`"`) {
		t.Errorf("request ID missing from structured log: %s", logOutput.String())
	}
}

func TestHealthFailureUsesJSONError(t *testing.T) {
	handler := handlers.NewRouter(testHealthService{err: errors.New("database unavailable")}, nil, nil, nil, nil, nil, nil, slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)), "", false)
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected status 503, got %d", rec.Code)
	}
	var body struct {
		Error struct {
			Code      string `json:"code"`
			Message   string `json:"message"`
			RequestID string `json:"request_id"`
		} `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode error response: %v", err)
	}
	if body.Error.Code != "service_unavailable" || body.Error.RequestID == "" {
		t.Errorf("unexpected error response: %+v", body.Error)
	}
}

func TestOpenAPIRoutes(t *testing.T) {
	handler := handlers.NewRouter(testHealthService{}, nil, nil, nil, nil, nil, nil, slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)), "", false)
	for _, path := range []string{"/health", "/openapi.yaml", "/docs"} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Errorf("GET %s returned status %d", path, rec.Code)
		}
	}

	req := httptest.NewRequest(http.MethodGet, "/openapi.yaml", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	for _, route := range []string{
		"/health:",
		"/openapi.yaml:",
		"/docs:",
		"/auth/register-org:",
		"/auth/login:",
		"/auth/refresh:",
		"/auth/logout:",
		"/me:",
		"/invites:",
		"/invites/{invitation_id}/resend:",
		"/invites/{token}:",
		"/invites/{token}/accept:",
		"/team:",
		"/students:",
		"/subjects:",
		"/enrollments:",
		"/students/{student_id}:",
		"/students/{student_id}/consents:",
		"/students/{student_id}/consents/{type}:",
		"/lessons:",
		"/lessons/{lesson_id}:",
		"/lessons/{lesson_id}/upload-complete:",
		"/consents/text:",
	} {
		if !strings.Contains(rec.Body.String(), route) {
			t.Errorf("OpenAPI document missing route %s", route)
		}
	}
	for _, operation := range []string{
		"operationId: listLessons",
		"operationId: registerLesson",
		"operationId: getLesson",
		"operationId: confirmLessonUpload",
		"operationId: listStudents",
		"LessonUploadResponse:",
	} {
		if !strings.Contains(rec.Body.String(), operation) {
			t.Errorf("OpenAPI document missing lesson API contract %q", operation)
		}
	}

	var spec struct {
		Paths map[string]map[string]struct {
			OperationID string `yaml:"operationId"`
		} `yaml:"paths"`
		Components struct {
			Schemas map[string]struct{} `yaml:"schemas"`
		} `yaml:"components"`
	}
	if err := yaml.Unmarshal(rec.Body.Bytes(), &spec); err != nil {
		t.Fatalf("parse OpenAPI YAML: %v", err)
	}
	if spec.Paths["/lessons"]["get"].OperationID != "listLessons" ||
		spec.Paths["/students"]["get"].OperationID != "listStudents" ||
		spec.Paths["/lessons"]["post"].OperationID != "registerLesson" ||
		spec.Paths["/lessons/{lesson_id}"]["get"].OperationID != "getLesson" ||
		spec.Paths["/lessons/{lesson_id}/upload-complete"]["post"].OperationID != "confirmLessonUpload" {
		t.Fatalf("OpenAPI lesson operations are missing or incorrectly mapped")
	}
	if _, ok := spec.Components.Schemas["LessonUploadResponse"]; !ok {
		t.Fatal("OpenAPI is missing LessonUploadResponse schema")
	}
}

func TestUnknownRouteUsesJSONError(t *testing.T) {
	handler := handlers.NewRouter(testHealthService{}, nil, nil, nil, nil, nil, nil, slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)), "", false)
	req := httptest.NewRequest(http.MethodGet, "/missing", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), `"code":"not_found"`) {
		t.Errorf("unexpected not-found response: %d %s", rec.Code, rec.Body.String())
	}
}

func TestMethodNotAllowedUsesJSONError(t *testing.T) {
	handler := handlers.NewRouter(testHealthService{}, nil, nil, nil, nil, nil, nil, slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)), "", false)
	req := httptest.NewRequest(http.MethodPost, "/health", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusMethodNotAllowed || !strings.Contains(rec.Body.String(), `"code":"method_not_allowed"`) {
		t.Errorf("unexpected method-not-allowed response: %d %s", rec.Code, rec.Body.String())
	}
}

func TestCORSPreflight(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{},
		nil,
		nil,
		nil,
		nil,
		nil,
		nil,
		slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
		"http://localhost:5173",
		false,
	)
	req := httptest.NewRequest(http.MethodOptions, "/health", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Errorf("expected status 204, got %d", rec.Code)
	}
	if rec.Header().Get("Access-Control-Allow-Origin") != "http://localhost:5173" {
		t.Errorf("unexpected allowed origin: %q", rec.Header().Get("Access-Control-Allow-Origin"))
	}
	if rec.Header().Get("Access-Control-Allow-Credentials") != "true" {
		t.Errorf("expected credentials to be allowed, got %q", rec.Header().Get("Access-Control-Allow-Credentials"))
	}
	if methods := rec.Header().Get("Access-Control-Allow-Methods"); !strings.Contains(methods, "PATCH") {
		t.Errorf("expected PATCH to be allowed, got %q", methods)
	}
}
