package backendtests

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"knowledge-control/backend/handlers"
	"knowledge-control/backend/models"
	"knowledge-control/backend/services"
)

func TestAuthenticationRoutesAndOpenAPI(t *testing.T) {
	cases := []struct {
		method        string
		path          string
		body          string
		cookie        string
		authorization string
		status        int
		cookieValue   string
		openAPIRoute  string
		errorCode     string
	}{
		{
			method: http.MethodPost, path: "/auth/register-org",
			body:   `{"organization_name":"School","full_name":"Admin","email":"admin@example.com","password":"password123"}`,
			status: http.StatusCreated, cookieValue: "secret-refresh-token",
			openAPIRoute: "  /auth/register-org:\n    post:",
		},
		{
			method: http.MethodPost, path: "/auth/login",
			body:   `{"email":"admin@example.com","password":"password123"}`,
			status: http.StatusOK, cookieValue: "secret-refresh-token",
			openAPIRoute: "  /auth/login:\n    post:",
		},
		{
			method: http.MethodPost, path: "/auth/refresh", cookie: "refresh_token=old-token",
			status: http.StatusOK, cookieValue: "rotated-refresh-token",
			openAPIRoute: "  /auth/refresh:\n    post:",
		},
		{
			method: http.MethodPost, path: "/auth/logout", cookie: "refresh_token=old-token",
			status: http.StatusNoContent, openAPIRoute: "  /auth/logout:\n    post:",
		},
		{
			method: http.MethodGet, path: "/me", authorization: "Bearer access-token",
			status: http.StatusOK, openAPIRoute: "  /me:\n    get:",
		},
		{
			method: http.MethodPatch, path: "/me",
			body:          `{"full_name":"Updated Name","report_language":"en"}`,
			authorization: "Bearer access-token",
			status:        http.StatusOK, openAPIRoute: "operationId: updateCurrentUserProfile",
		},
		{
			method: http.MethodPatch, path: "/me",
			body:          `{"email":"new@example.com"}`,
			authorization: "Bearer access-token",
			status:        http.StatusBadRequest, openAPIRoute: "operationId: updateCurrentUserProfile",
		},
		{
			method: http.MethodGet, path: "/organization/settings",
			authorization: "Bearer access-token",
			status:        http.StatusOK, openAPIRoute: "  /organization/settings:\n    get:",
		},
		{
			method: http.MethodPatch, path: "/organization/settings",
			body:          `{"name":"New Name","type":"language_school","student_pause_seconds":4.5}`,
			authorization: "Bearer access-token",
			status:        http.StatusOK, openAPIRoute: "operationId: updateOrganizationSettings",
		},
		{
			method: http.MethodPost, path: "/invites",
			body:          `{"email":"teacher@example.com","full_name":"Teacher","role":"teacher"}`,
			authorization: "Bearer access-token",
			status:        http.StatusCreated,
			openAPIRoute:  "      operationId: createInvitation",
		},
		{
			method: http.MethodGet, path: "/invites", authorization: "Bearer access-token",
			status: http.StatusOK, openAPIRoute: "  /invites:\n    get:",
		},
		{
			method: http.MethodGet, path: "/team", authorization: "Bearer access-token",
			status: http.StatusOK, openAPIRoute: "  /team:\n    get:",
		},
		{
			method: http.MethodGet, path: "/subjects", authorization: "Bearer access-token",
			status: http.StatusOK, openAPIRoute: "      operationId: listSubjects",
		},
		{
			method: http.MethodPost, path: "/subjects",
			body: `{"name":"Biology"}`, authorization: "Bearer access-token",
			status: http.StatusCreated, openAPIRoute: "      operationId: createSubject",
		},
		{
			method: http.MethodPost, path: "/enrollments",
			body:          `{"student_id":"student-id","teacher_id":"teacher-id","subject_id":"subject-id","teaching_language":"en"}`,
			authorization: "Bearer access-token", status: http.StatusCreated,
			openAPIRoute: "      operationId: createEnrollment",
		},
		{
			method: http.MethodPost, path: "/invites/invitation-id/resend",
			authorization: "Bearer access-token", status: http.StatusCreated,
			openAPIRoute: "  /invites/{invitation_id}/resend:\n    post:",
		},
		{
			method: http.MethodGet, path: "/students", authorization: "Bearer access-token",
			status: http.StatusOK, openAPIRoute: "  /students:\n    get:",
		},
		{
			method: http.MethodPost, path: "/students",
			body:          `{"full_name":"Student","birth_date":"2010-01-01"}`,
			authorization: "Bearer access-token", status: http.StatusCreated,
			openAPIRoute: "      operationId: createStudent",
		},
		{
			method: http.MethodGet, path: "/invites/invitation-token",
			status: http.StatusOK, openAPIRoute: "  /invites/{token}:\n    get:",
		},
		{
			method: http.MethodPost, path: "/invites/invitation-token/accept",
			body:         `{"password":"password123","report_language":"ru"}`,
			status:       http.StatusCreated,
			cookieValue:  "secret-refresh-token",
			openAPIRoute: "  /invites/{token}/accept:\n    post:",
		},
		{
			method: http.MethodGet, path: "/invites/expired-token",
			status: http.StatusGone, openAPIRoute: "  /invites/{token}:\n    get:",
			errorCode: "invitation_unavailable",
		},
		{
			method: http.MethodPost, path: "/invites/used-token/accept",
			body:         `{"password":"password123","report_language":"ru"}`,
			status:       http.StatusGone,
			openAPIRoute: "  /invites/{token}/accept:\n    post:",
			errorCode:    "invitation_unavailable",
		},
		{
			method: http.MethodGet, path: "/students/student-id",
			authorization: "Bearer student-token",
			status:        http.StatusOK,
			openAPIRoute:  "  /students/{student_id}:\n    get:",
		},
		{
			method: http.MethodGet, path: "/students",
			authorization: "Bearer parent-token",
			status:        http.StatusOK,
			openAPIRoute:  "operationId: listStudents",
		},
	}

	for _, test := range cases {
		t.Run(test.method+" "+test.path, func(t *testing.T) {
			authService := testAuthService{}
			if test.errorCode != "" {
				authService.invitationError = services.ErrInvitationUnavailable
			}
			request := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
			if test.cookie != "" {
				request.Header.Set("Cookie", test.cookie)
			}
			if test.authorization != "" {
				request.Header.Set("Authorization", test.authorization)
			}
			response := httptest.NewRecorder()
			handlers.NewRouter(
				testHealthService{},
				authService,
				testStudentService{},
				testLearningService{},
				nil,
				nil,
				nil,
				slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
				"",
				true,
			).ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("expected status %d, got %d: %s", test.status, response.Code, response.Body.String())
			}
			if test.errorCode != "" && !strings.Contains(response.Body.String(), `"code":"`+test.errorCode+`"`) {
				t.Errorf("expected JSON error code %q, got %s", test.errorCode, response.Body.String())
			}

			specRequest := httptest.NewRequest(http.MethodGet, "/openapi.yaml", nil)
			specResponse := httptest.NewRecorder()
			handlers.NewRouter(
				testHealthService{},
				authService,
				testStudentService{},
				nil,
				nil,
				nil,
				nil,
				slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
				"",
				true,
			).ServeHTTP(specResponse, specRequest)
			spec := strings.ReplaceAll(specResponse.Body.String(), "\r\n", "\n")
			if !strings.Contains(spec, test.openAPIRoute) {
				t.Errorf("OpenAPI specification is missing route/method %q; response starts with %q",
					test.openAPIRoute, spec[:min(200, len(spec))])
			}
			if test.cookieValue != "" {
				cookie := response.Result().Cookies()
				if len(cookie) != 1 ||
					cookie[0].Name != "refresh_token" ||
					cookie[0].Value != test.cookieValue ||
					cookie[0].Path != "/api/auth" ||
					cookie[0].SameSite != http.SameSiteLaxMode ||
					cookie[0].MaxAge <= 0 ||
					!cookie[0].HttpOnly ||
					!cookie[0].Secure {
					t.Errorf("expected secure HttpOnly refresh cookie, got %#v", cookie)
				}
			}
			if test.status == http.StatusNoContent {
				cookie := response.Result().Cookies()
				if len(cookie) != 1 || cookie[0].Name != "refresh_token" || cookie[0].MaxAge != -1 {
					t.Errorf("expected refresh cookie to be cleared, got %#v", cookie)
				}
			}
		})
	}
}

func TestAuthenticationResponseDoesNotExposeRefreshToken(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{},
		testAuthService{},
		testStudentService{},
		nil,
		nil,
		nil,
		nil,
		slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
		"",
		false,
	)
	request := httptest.NewRequest(http.MethodPost, "/auth/login", strings.NewReader(
		`{"email":"admin@example.com","password":"password123"}`,
	))
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if strings.Contains(response.Body.String(), "secret-refresh-token") {
		t.Fatal("refresh token was exposed in the JSON response")
	}
	var body struct {
		AccessToken string `json:"access_token"`
		TokenType   string `json:"token_type"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode authentication response: %v", err)
	}
	if body.AccessToken != "access-token" || body.TokenType != "Bearer" || body.ExpiresIn != 900 {
		t.Fatalf("unexpected authentication response: %+v", body)
	}
}

func TestInvitationTokenIsRedactedFromRequestLogs(t *testing.T) {
	var logOutput bytes.Buffer
	handler := handlers.NewRouter(
		testHealthService{},
		testAuthService{},
		testStudentService{},
		nil,
		nil,
		nil,
		nil,
		slog.New(slog.NewJSONHandler(&logOutput, nil)),
		"",
		false,
	)
	request := httptest.NewRequest(http.MethodGet, "/invites/one-time-secret", nil)
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if strings.Contains(logOutput.String(), "one-time-secret") {
		t.Fatal("invitation token was written to request logs")
	}
	if !strings.Contains(logOutput.String(), `"/invites/{token}"`) {
		t.Fatalf("expected redacted invitation path in request logs, got %s", logOutput.String())
	}
}

func TestStudentProfileHidesUnlinkedStudentAndRequiresBearerToken(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{},
		testAuthService{},
		testStudentService{},
		nil,
		nil,
		nil,
		nil,
		slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
		"",
		false,
	)

	for _, test := range []struct {
		name          string
		authorization string
		studentID     string
		status        int
	}{
		{name: "missing token", studentID: "student-id", status: http.StatusUnauthorized},
		{name: "unrelated student", authorization: "Bearer student-token", studentID: "other-student", status: http.StatusNotFound},
	} {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/students/"+test.studentID, nil)
			if test.authorization != "" {
				request.Header.Set("Authorization", test.authorization)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("expected status %d, got %d: %s", test.status, response.Code, response.Body.String())
			}
		})
	}
}

func TestConsentRoutes(t *testing.T) {
	tests := []struct {
		method string
		path   string
		body   string
		status int
	}{
		{method: http.MethodGet, path: "/students/student-id/consents", status: http.StatusOK},
		{
			method: http.MethodPost, path: "/students/student-id/consents",
			body: `{"language":"ru","type":"processing","text_version":"web-1.0"}`, status: http.StatusCreated,
		},
		{method: http.MethodDelete, path: "/students/student-id/consents/processing", status: http.StatusNoContent},
	}

	for _, test := range tests {
		t.Run(test.method+" "+test.path, func(t *testing.T) {
			handler := handlers.NewRouter(
				testHealthService{},
				testAuthService{},
				testStudentService{},
				nil,
				testConsentService{},
				testConsentTextService{},
				testLessonService{},
				slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
				"",
				false,
			)
			request := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
			request.Header.Set("Authorization", "Bearer parent-token")
			response := httptest.NewRecorder()

			handler.ServeHTTP(response, request)

			if response.Code != test.status {
				t.Fatalf("expected status %d, got %d: %s", test.status, response.Code, response.Body.String())
			}
		})
	}
}

func TestConsentTextEndpointServesSelectedLanguageAndRole(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{},
		testAuthService{},
		testStudentService{},
		nil,
		testConsentService{},
		testConsentTextService{},
		testLessonService{},
		slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
		"",
		false,
	)
	request := httptest.NewRequest(http.MethodGet, "/consents/text?language=kk&role=student", nil)
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d: %s", response.Code, response.Body.String())
	}
	var body services.ConsentText
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode localized consent response: %v", err)
	}
	if body.Version != "kk-web-1.0" || body.Language != "kk" || body.Role != "student" {
		t.Fatalf("unexpected localized consent response: %+v", body)
	}

	request = httptest.NewRequest(http.MethodGet, "/consents/text?language=fr&role=student", nil)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusBadRequest || !strings.Contains(response.Body.String(), `"code":"invalid_request"`) {
		t.Fatalf("expected invalid language to be rejected, got %d: %s", response.Code, response.Body.String())
	}
}

func TestLessonUploadRequiresProcessingConsent(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{},
		testAuthService{},
		testStudentService{},
		nil,
		testConsentService{},
		testConsentTextService{},
		testLessonService{err: models.ErrConsentRequired},
		slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
		"",
		false,
	)
	request := httptest.NewRequest(http.MethodPost, "/lessons", strings.NewReader(
		`{"enrollment_id":"enrollment-id","lesson_date":"2026-12-22","language":"en","file_name":"lesson.mp4","file_size":1024}`,
	))
	request.Header.Set("Authorization", "Bearer teacher-token")
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusForbidden || !strings.Contains(response.Body.String(), `"code":"consent_required"`) {
		t.Fatalf("expected consent-required response, got %d: %s", response.Code, response.Body.String())
	}
}

func TestLessonRouteRegistersLessonMetadata(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{},
		testAuthService{},
		testStudentService{},
		nil,
		testConsentService{},
		testConsentTextService{},
		testLessonService{},
		slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
		"",
		false,
	)
	request := httptest.NewRequest(http.MethodPost, "/lessons", strings.NewReader(
		`{"enrollment_id":"enrollment-id","lesson_date":"2026-12-22","language":"en","file_name":"lesson.mp4","file_size":1024}`,
	))
	request.Header.Set("Authorization", "Bearer teacher-token")
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusCreated || !strings.Contains(response.Body.String(), `"status":"uploaded"`) {
		t.Fatalf("expected lesson metadata response, got %d: %s", response.Code, response.Body.String())
	}
}

type testAuthService struct {
	invitationError error
}

func (testAuthService) RegisterOrg(context.Context, services.RegisterOrgInput) (services.AuthSession, error) {
	return testSession(), nil
}

func (testAuthService) Login(context.Context, string, string) (services.AuthSession, error) {
	return testSession(), nil
}

func (testAuthService) Refresh(context.Context, string) (services.AuthSession, error) {
	session := testSession()
	session.RefreshToken = "rotated-refresh-token"
	return session, nil
}

func (testAuthService) Logout(context.Context, string) error {
	return nil
}

func (testAuthService) Me(context.Context, string) (models.User, error) {
	return testSession().User, nil
}

func (testAuthService) UpdateProfile(_ context.Context, _ string, input services.UpdateProfileInput) (models.User, error) {
	user := testSession().User
	if input.FullName != nil {
		user.FullName = *input.FullName
	}
	if input.ReportLanguage != nil {
		user.ReportLanguage = *input.ReportLanguage
	}
	return user, nil
}

func (testAuthService) GetOrganizationSettings(context.Context, string) (models.OrganizationSettings, error) {
	return models.OrganizationSettings{
		ID: "organization-id", Name: "School", Type: "tutoring_center", StudentPauseSeconds: 5,
	}, nil
}

func (testAuthService) UpdateOrganizationSettings(
	context.Context,
	string,
	models.OrganizationSettingsPatch,
) (models.OrganizationSettings, error) {
	return models.OrganizationSettings{
		ID: "organization-id", Name: "New Name", Type: "language_school", StudentPauseSeconds: 4.5,
	}, nil
}

func (testAuthService) CreateInvitation(context.Context, string, services.CreateInvitationInput) (services.InvitationLink, error) {
	return services.InvitationLink{ID: "invitation-id", InviteURL: "/invite/example-token", ExpiresAt: time.Date(2026, 12, 29, 0, 0, 0, 0, time.UTC)}, nil
}

func (testAuthService) ListTeam(context.Context, string) ([]models.TeamMember, error) {
	return []models.TeamMember{}, nil
}

func (testAuthService) ListInvitations(context.Context, string) ([]models.InvitationSummary, error) {
	return []models.InvitationSummary{}, nil
}

func (testAuthService) ResendInvitation(context.Context, string, string) (services.InvitationLink, error) {
	return services.InvitationLink{ID: "invitation-id", InviteURL: "/invite/new-token"}, nil
}

func (s testAuthService) GetInvitation(context.Context, string) (models.InvitationInfo, error) {
	if s.invitationError != nil {
		return models.InvitationInfo{}, s.invitationError
	}
	return models.InvitationInfo{
		Email: "teacher@example.com", Role: "teacher", Organization: "School", InviterName: "Admin",
	}, nil
}

func (s testAuthService) AcceptInvitation(context.Context, string, services.AcceptInvitationInput) (services.AuthSession, error) {
	if s.invitationError != nil {
		return services.AuthSession{}, s.invitationError
	}
	return testSession(), nil
}

type testStudentService struct{}

func (testStudentService) GetStudent(_ context.Context, _, studentID string) (models.StudentProfile, error) {
	if studentID != "student-id" {
		return models.StudentProfile{}, models.ErrNotFound
	}
	return models.StudentProfile{
		ID: "student-id", FullName: "Student", BirthDate: "2010-01-01",
	}, nil
}

func (testStudentService) CreateStudent(_ context.Context, _ string, input services.CreateStudentInput) (models.StudentProfile, error) {
	return models.StudentProfile{ID: "new-student", FullName: input.FullName, BirthDate: input.BirthDate}, nil
}

func (testStudentService) ListStudents(context.Context, string) ([]models.StudentListItem, error) {
	return []models.StudentListItem{}, nil
}

type testLearningService struct{}

func (testLearningService) CreateSubject(_ context.Context, _ string, input services.CreateSubjectInput) (models.Subject, error) {
	return models.Subject{ID: "subject-id", OrganizationID: "organization-id", Name: input.Name}, nil
}

func (testLearningService) ListSubjects(context.Context, string) ([]models.Subject, error) {
	return []models.Subject{}, nil
}

func (testLearningService) CreateEnrollment(_ context.Context, _ string, input services.CreateEnrollmentInput) (models.Enrollment, error) {
	return models.Enrollment{
		ID: "enrollment-id", StudentID: input.StudentID, TeacherID: input.TeacherID,
		SubjectID: input.SubjectID, TeachingLanguage: input.TeachingLanguage,
	}, nil
}

type testConsentService struct{}

func (testConsentService) List(context.Context, string, string) ([]models.Consent, error) {
	return []models.Consent{}, nil
}

func (testConsentService) Give(context.Context, string, string, string, string, string) (models.Consent, error) {
	return models.Consent{ID: "consent-id", Type: "processing", TextVersion: "web-1.0"}, nil
}

func (testConsentService) Revoke(context.Context, string, string, string) error {
	return nil
}

type testConsentTextService struct{}

func (testConsentTextService) Get(language, role string) (services.ConsentText, error) {
	if language != "ru" && language != "kk" && language != "en" {
		return services.ConsentText{}, services.ErrInvalidConsentTextRequest
	}
	if role != "parent" && role != "student" && role != "teacher" {
		return services.ConsentText{}, services.ErrInvalidConsentTextRequest
	}
	return services.ConsentText{
		Version: language + "-web-1.0", Language: language, Role: role,
		Content: map[string]any{"screen": map[string]any{"title": "Consent"}},
	}, nil
}

type testLessonService struct {
	err error
}

func (s testLessonService) Create(_ context.Context, _ string, input services.CreateLessonInput) (models.LessonUploadResponse, error) {
	if s.err != nil {
		return models.LessonUploadResponse{}, s.err
	}
	return models.LessonUploadResponse{Lesson: models.Lesson{
		ID: "lesson-id", EnrollmentID: input.EnrollmentID, LessonDate: input.LessonDate,
		Language: input.Language, Status: "uploaded",
	}, UploadURL: "https://minio.test/upload", Method: "PUT"}, nil
}

func (s testLessonService) CompleteUpload(context.Context, string, string) (models.Lesson, error) {
	if s.err != nil {
		return models.Lesson{}, s.err
	}
	return models.Lesson{ID: "lesson-id", Status: "queued"}, nil
}

func (s testLessonService) List(context.Context, string, string) ([]models.Lesson, error) {
	if s.err != nil {
		return nil, s.err
	}
	return []models.Lesson{}, nil
}

func (s testLessonService) Get(context.Context, string, string) (models.Lesson, error) {
	if s.err != nil {
		return models.Lesson{}, s.err
	}
	return models.Lesson{ID: "lesson-id", Status: "queued"}, nil
}

func testSession() services.AuthSession {
	return services.AuthSession{
		AccessToken:  "access-token",
		RefreshToken: "secret-refresh-token",
		User: models.User{
			ID:             "user-id",
			OrganizationID: "organization-id",
			Email:          "admin@example.com",
			FullName:       "Admin",
			ReportLanguage: "ru",
			Role:           "org_admin",
		},
	}
}

func (testLessonService) Transcript(context.Context, string, string) (models.LessonTranscript, error) {
	return models.LessonTranscript{}, nil
}

func (testLessonService) Analysis(context.Context, string, string) (models.LessonAnalysis, error) {
	return models.LessonAnalysis{}, nil
}

func (testLessonService) UpdateTopicAssessment(context.Context, string, string, string, string) (models.LessonAnalysis, error) {
	return models.LessonAnalysis{}, nil
}

func (testLessonService) RetryReport(context.Context, string, string) (models.Lesson, error) {
	return models.Lesson{}, nil
}

func (testLessonService) CorrectSpeakers(context.Context, string, string, services.CorrectSpeakersInput) (models.Lesson, error) {
	return models.Lesson{}, nil
}

func (testLessonService) Report(context.Context, string, string) (models.LessonReport, error) {
	return models.LessonReport{}, nil
}

func (testLessonService) AudioURL(context.Context, string, string) (services.LessonAudioResponse, error) {
	return services.LessonAudioResponse{}, nil
}

func (testLessonService) Retry(context.Context, string, string) (models.Lesson, error) {
	return models.Lesson{}, nil
}
