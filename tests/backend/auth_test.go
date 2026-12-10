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

	"knowledge-control/backend/handlers"
	"knowledge-control/backend/models"
	"knowledge-control/backend/services"
)

func TestAuthenticationRoutesAndOpenAPI(t *testing.T) {
	handler := handlers.NewRouter(
		testHealthService{},
		testAuthService{},
		slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil)),
		"",
		true,
	)

	cases := []struct {
		method        string
		path          string
		body          string
		cookie        string
		authorization string
		status        int
		cookieValue   string
		openAPIRoute  string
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
	}

	for _, test := range cases {
		t.Run(test.method+" "+test.path, func(t *testing.T) {
			request := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
			if test.cookie != "" {
				request.Header.Set("Cookie", test.cookie)
			}
			if test.authorization != "" {
				request.Header.Set("Authorization", test.authorization)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("expected status %d, got %d: %s", test.status, response.Code, response.Body.String())
			}

			specRequest := httptest.NewRequest(http.MethodGet, "/openapi.yaml", nil)
			specResponse := httptest.NewRecorder()
			handler.ServeHTTP(specResponse, specRequest)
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

type testAuthService struct{}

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
