package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/services"

	"github.com/go-chi/chi/v5"
)

const refreshCookieName = "refresh_token"

type AuthService interface {
	RegisterOrg(context.Context, services.RegisterOrgInput) (services.AuthSession, error)
	Login(context.Context, string, string) (services.AuthSession, error)
	Refresh(context.Context, string) (services.AuthSession, error)
	Logout(context.Context, string) error
	Me(context.Context, string) (models.User, error)
	UpdateProfile(context.Context, string, services.UpdateProfileInput) (models.User, error)
	GetOrganizationSettings(context.Context, string) (models.OrganizationSettings, error)
	UpdateOrganizationSettings(context.Context, string, models.OrganizationSettingsPatch) (models.OrganizationSettings, error)
	CreateInvitation(context.Context, string, services.CreateInvitationInput) (services.InvitationLink, error)
	GetInvitation(context.Context, string) (models.InvitationInfo, error)
	AcceptInvitation(context.Context, string, services.AcceptInvitationInput) (services.AuthSession, error)
	ListTeam(context.Context, string) ([]models.TeamMember, error)
	ListInvitations(context.Context, string) ([]models.InvitationSummary, error)
	ResendInvitation(context.Context, string, string) (services.InvitationLink, error)
}

type authHandlers struct {
	service       AuthService
	logger        *slog.Logger
	secureCookies bool
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type tokenResponse struct {
	AccessToken string      `json:"access_token"`
	TokenType   string      `json:"token_type"`
	ExpiresIn   int64       `json:"expires_in"`
	User        models.User `json:"user"`
}

func newAuthHandlers(service AuthService, logger *slog.Logger, secureCookies bool) *authHandlers {
	return &authHandlers{service: service, logger: logger, secureCookies: secureCookies}
}

func (h *authHandlers) RegisterOrg(w http.ResponseWriter, r *http.Request) {
	var input services.RegisterOrgInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	session, err := h.service.RegisterOrg(r.Context(), input)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	h.setRefreshCookie(w, session.RefreshToken)
	writeJSON(w, r, h.logger, http.StatusCreated, newTokenResponse(session))
}

func (h *authHandlers) Login(w http.ResponseWriter, r *http.Request) {
	var input loginRequest
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	session, err := h.service.Login(r.Context(), input.Email, input.Password)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	h.setRefreshCookie(w, session.RefreshToken)
	writeJSON(w, r, h.logger, http.StatusOK, newTokenResponse(session))
}

func (h *authHandlers) Refresh(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(refreshCookieName)
	if err != nil {
		writeError(w, r, h.logger, http.StatusUnauthorized, "invalid_refresh_token", "refresh token is missing or invalid")
		return
	}
	session, err := h.service.Refresh(r.Context(), cookie.Value)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	h.setRefreshCookie(w, session.RefreshToken)
	writeJSON(w, r, h.logger, http.StatusOK, newTokenResponse(session))
}

func (h *authHandlers) Logout(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(refreshCookieName)
	if err == nil {
		if err := h.service.Logout(r.Context(), cookie.Value); err != nil {
			h.writeServiceError(w, r, err)
			return
		}
	} else if !errors.Is(err, http.ErrNoCookie) {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid refresh cookie")
		return
	}
	h.clearRefreshCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (h *authHandlers) Me(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	user, err := h.service.Me(r.Context(), token)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, user)
}

func (h *authHandlers) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.UpdateProfileInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid profile request")
		return
	}
	user, err := h.service.UpdateProfile(r.Context(), token, input)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, user)
}

func (h *authHandlers) GetOrganizationSettings(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	settings, err := h.service.GetOrganizationSettings(r.Context(), token)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, settings)
}

func (h *authHandlers) UpdateOrganizationSettings(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input models.OrganizationSettingsPatch
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid organization settings request")
		return
	}
	settings, err := h.service.UpdateOrganizationSettings(r.Context(), token, input)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, settings)
}

func (h *authHandlers) CreateInvitation(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	var input services.CreateInvitationInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	invitation, err := h.service.CreateInvitation(r.Context(), token, input)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, invitation)
}

func (h *authHandlers) ListTeam(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	members, err := h.service.ListTeam(r.Context(), token)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, members)
}

func (h *authHandlers) ListInvitations(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	invitations, err := h.service.ListInvitations(r.Context(), token)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, invitations)
}

func (h *authHandlers) ResendInvitation(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid bearer token required")
		return
	}
	invitation, err := h.service.ResendInvitation(r.Context(), token, chi.URLParam(r, "invitation_id"))
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusCreated, invitation)
}

func (h *authHandlers) GetInvitation(w http.ResponseWriter, r *http.Request) {
	invitation, err := h.service.GetInvitation(r.Context(), chi.URLParam(r, "token"))
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	writeJSON(w, r, h.logger, http.StatusOK, invitation)
}

func (h *authHandlers) AcceptInvitation(w http.ResponseWriter, r *http.Request) {
	var input services.AcceptInvitationInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "invalid JSON request")
		return
	}
	session, err := h.service.AcceptInvitation(r.Context(), chi.URLParam(r, "token"), input)
	if err != nil {
		h.writeServiceError(w, r, err)
		return
	}
	h.setRefreshCookie(w, session.RefreshToken)
	writeJSON(w, r, h.logger, http.StatusCreated, newTokenResponse(session))
}

func (h *authHandlers) writeServiceError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, services.ErrInvalidInput):
		writeError(w, r, h.logger, http.StatusBadRequest, "invalid_request", "request fields are invalid")
	case errors.Is(err, services.ErrForbidden):
		writeError(w, r, h.logger, http.StatusForbidden, "forbidden", "organization administrator role required")
	case errors.Is(err, services.ErrEmailAlreadyExists):
		writeError(w, r, h.logger, http.StatusConflict, "email_already_registered", "email is already registered")
	case errors.Is(err, services.ErrInvitationUnavailable):
		writeError(w, r, h.logger, http.StatusGone, "invitation_unavailable", "invitation is expired or already used")
	case errors.Is(err, services.ErrInvitationNotResendable):
		writeError(w, r, h.logger, http.StatusConflict, "invitation_not_resendable", "accepted invitation cannot be resent")
	case errors.Is(err, models.ErrNotFound):
		writeError(w, r, h.logger, http.StatusNotFound, "not_found", "requested resource not found")
	case errors.Is(err, services.ErrInvalidCredentials):
		writeError(w, r, h.logger, http.StatusUnauthorized, "invalid_credentials", "email or password is incorrect")
	case errors.Is(err, services.ErrLoginLocked):
		var locked *services.LoginLockedError
		if errors.As(err, &locked) {
			seconds := int(locked.RetryAfter.Round(time.Second).Seconds())
			if seconds < 1 {
				seconds = 1
			}
			w.Header().Set("Retry-After", strconv.Itoa(seconds))
		}
		writeError(w, r, h.logger, http.StatusTooManyRequests, "login_locked", "too many failed login attempts; try again later")
	case errors.Is(err, services.ErrInvalidRefreshToken):
		h.clearRefreshCookie(w)
		writeError(w, r, h.logger, http.StatusUnauthorized, "invalid_refresh_token", "refresh token is missing or invalid")
	case errors.Is(err, services.ErrUnauthorized):
		writeError(w, r, h.logger, http.StatusUnauthorized, "unauthorized", "valid access token required")
	case errors.Is(err, services.ErrAuthDependency):
		h.logger.ErrorContext(r.Context(), "authentication dependency failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusServiceUnavailable, "service_unavailable", "authentication service unavailable")
	default:
		h.logger.ErrorContext(r.Context(), "authentication request failed",
			"request_id", requestIDFromContext(r.Context()),
			"error", err,
		)
		writeError(w, r, h.logger, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}

func bearerToken(r *http.Request) (string, bool) {
	fields := strings.Fields(r.Header.Get("Authorization"))
	if len(fields) != 2 || !strings.EqualFold(fields[0], "Bearer") {
		return "", false
	}
	return fields[1], true
}

func (h *authHandlers) setRefreshCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     refreshCookieName,
		Value:    token,
		Path:     "/api/auth",
		HttpOnly: true,
		Secure:   h.secureCookies,
		SameSite: http.SameSiteLaxMode,
		Expires:  time.Now().Add(services.RefreshTokenLifetime),
		MaxAge:   int(services.RefreshTokenLifetime.Seconds()),
	})
}

func (h *authHandlers) clearRefreshCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     refreshCookieName,
		Value:    "",
		Path:     "/api/auth",
		HttpOnly: true,
		Secure:   h.secureCookies,
		SameSite: http.SameSiteLaxMode,
		Expires:  time.Unix(1, 0),
		MaxAge:   -1,
	})
}

func newTokenResponse(session services.AuthSession) tokenResponse {
	return tokenResponse{
		AccessToken: session.AccessToken,
		TokenType:   "Bearer",
		ExpiresIn:   int64(services.AccessTokenLifetime.Seconds()),
		User:        session.User,
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		return fmt.Errorf("decode JSON body: %w", err)
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return errors.New("request must contain one JSON value")
	}
	return nil
}
