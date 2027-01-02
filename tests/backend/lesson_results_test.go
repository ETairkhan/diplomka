package backendtests

import (
	"bytes"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"knowledge-control/backend/handlers"
	"knowledge-control/backend/models"
	"knowledge-control/backend/services"
)

type lessonResults struct {
	testLessonService
	err error
}

func (s lessonResults) Transcript(context.Context, string, string) (models.LessonTranscript, error) {
	language := "ru"
	return models.LessonTranscript{
		Speakers: []models.TranscriptSpeaker{{Label: "SPEAKER_00", Role: "teacher"}},
		Segments: []models.TranscriptSegment{
			{Speaker: "SPEAKER_00", StartMS: 100, EndMS: 900, Text: "Привет", Language: &language},
			{Speaker: "SPEAKER_00", StartMS: 1000, EndMS: 1500, Text: "Сәлем"},
		},
	}, s.err
}

func (s lessonResults) Report(context.Context, string, string) (models.LessonReport, error) {
	index := 50.0
	return models.LessonReport{Title: "Past Simple", Summary: "Text", DurationMS: 3734000, Topics: []models.LessonReportTopic{
		{TopicID: "topic-1", Title: "Verbs", Index: &index, Advice: "Repeat."}, {TopicID: "topic-2", Title: "Travel"},
	}}, s.err
}

func (s lessonResults) AudioURL(context.Context, string, string) (services.LessonAudioResponse, error) {
	return services.LessonAudioResponse{URL: "https://minio.test/signed"}, s.err
}

func (s lessonResults) Retry(context.Context, string, string) (models.Lesson, error) {
	return models.Lesson{ID: "lesson-id", Status: "queued"}, s.err
}

func TestLessonTranscriptAudioAndRetryRoutes(t *testing.T) {
	const transcript, audio, retry = "/lessons/lesson-id/transcript", "/lessons/lesson-id/audio", "/lessons/lesson-id/retry"
	const report = "/lessons/lesson-id/report"
	tests := []struct {
		name, method, path string
		err                error
		noToken            bool
		status             int
		body               string
	}{
		{name: "transcript", method: http.MethodGet, path: transcript, status: http.StatusOK,
			body: `"speaker":"SPEAKER_00","start_ms":100,"end_ms":900,"language":"ru","text":"Привет"`},
		{name: "phrase in another language", method: http.MethodGet, path: transcript, status: http.StatusOK, body: `"language":null`},
		{name: "transcript of another teacher", method: http.MethodGet, path: transcript, err: models.ErrNotFound, status: http.StatusNotFound},
		{name: "transcript without token", method: http.MethodGet, path: transcript, noToken: true, status: http.StatusUnauthorized},
		{name: "report", method: http.MethodGet, path: report, status: http.StatusOK,
			body: `{"title":"Past Simple","summary":"Text","duration_ms":3734000,"topics":[{"topic_id":"topic-1","title":"Verbs","index":50,"advice":"Repeat."},{"topic_id":"topic-2","title":"Travel","index":null}]}`},
		{name: "no report yet", method: http.MethodGet, path: report, err: models.ErrNotFound, status: http.StatusNotFound},
		{name: "report for another role", method: http.MethodGet, path: report, err: services.ErrForbidden, status: http.StatusForbidden},
		{name: "report without token", method: http.MethodGet, path: report, noToken: true, status: http.StatusUnauthorized},
		{name: "audio", method: http.MethodGet, path: audio, status: http.StatusOK, body: `"url":"https://minio.test/signed"`},
		{name: "audio without consent", method: http.MethodGet, path: audio, err: models.ErrConsentRequired, status: http.StatusForbidden, body: "consent_required"},
		{name: "audio without token", method: http.MethodGet, path: audio, noToken: true, status: http.StatusUnauthorized},
		{name: "retry", method: http.MethodPost, path: retry, status: http.StatusAccepted, body: `"status":"queued"`},
		{name: "retry of a lesson without an error", method: http.MethodPost, path: retry, err: services.ErrLessonNotRetryable, status: http.StatusConflict, body: "lesson_not_retryable"},
		{name: "retry without consent", method: http.MethodPost, path: retry, err: models.ErrConsentRequired, status: http.StatusForbidden, body: "consent_required"},
		{name: "retry without token", method: http.MethodPost, path: retry, noToken: true, status: http.StatusUnauthorized},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler := handlers.NewRouter(
				testHealthService{}, testAuthService{}, testStudentService{}, nil, testConsentService{}, testConsentTextService{},
				lessonResults{err: test.err}, slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)), "", false,
			)
			request := httptest.NewRequest(test.method, test.path, nil)
			if !test.noToken {
				request.Header.Set("Authorization", "Bearer teacher-token")
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status || !strings.Contains(response.Body.String(), test.body) {
				t.Fatalf("status = %d, want %d; body = %s", response.Code, test.status, response.Body.String())
			}
		})
	}
}
