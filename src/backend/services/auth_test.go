package services

import (
	"context"
	"errors"
	"testing"
	"time"

	"knowledge-control/backend/models"
)

func TestPasswordHashVerification(t *testing.T) {
	password := "correct horse battery staple"
	hash, err := hashPassword(password)
	if err != nil {
		t.Fatalf("hash password: %v", err)
	}
	if hash == password {
		t.Fatal("password was stored without hashing")
	}
	if !verifyPassword(hash, password) {
		t.Fatal("password hash did not verify")
	}
	if verifyPassword(hash, "incorrect password") {
		t.Fatal("incorrect password verified")
	}
}

func TestAccessTokenIssueAndValidation(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	tokens := accessTokens{
		secret: []byte("a-long-test-secret-that-is-at-least-32-bytes"),
		now:    func() time.Time { return now },
	}
	user := models.User{
		ID:             "user-id",
		OrganizationID: "organization-id",
		Role:           "org_admin",
	}

	token, err := tokens.Issue(user)
	if err != nil {
		t.Fatalf("issue access token: %v", err)
	}
	claims, err := tokens.Parse(token)
	if err != nil {
		t.Fatalf("validate access token: %v", err)
	}
	if claims.Subject != user.ID || claims.OrganizationID != user.OrganizationID || claims.Role != user.Role {
		t.Fatalf("unexpected token claims: %+v", claims)
	}

	now = now.Add(AccessTokenLifetime + time.Second)
	if _, err := tokens.Parse(token); err == nil {
		t.Fatal("expired access token was accepted")
	}
}

func TestLoginLocksAfterFiveFailedAttempts(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	store := &fakeAuthStore{now: func() time.Time { return now }}
	users := &fakeAuthUsers{}
	service, err := newAuthService(users, store, "a-long-test-secret-that-is-at-least-32-bytes", func() time.Time { return now })
	if err != nil {
		t.Fatalf("create auth service: %v", err)
	}

	for attempt := 1; attempt <= 5; attempt++ {
		_, err := service.Login(context.Background(), "person@example.com", "wrong password")
		if !errors.Is(err, ErrInvalidCredentials) {
			t.Fatalf("attempt %d: expected invalid credentials, got %v", attempt, err)
		}
	}
	_, err = service.Login(context.Background(), "person@example.com", "wrong password")
	var locked *LoginLockedError
	if !errors.As(err, &locked) || locked.RetryAfter != 15*time.Minute {
		t.Fatalf("expected 15-minute lockout, got %v", err)
	}
	if store.failedLogins != 5 {
		t.Fatalf("expected 5 recorded failures, got %d", store.failedLogins)
	}
}

func TestRefreshRotatesTokenAndRejectsReplay(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	users := &fakeAuthUsers{
		user: models.User{
			ID:             "user-id",
			OrganizationID: "organization-id",
			Email:          "person@example.com",
			Role:           "org_admin",
			IsActive:       true,
		},
	}
	store := &fakeAuthStore{now: func() time.Time { return now }}
	service, err := newAuthService(users, store, "a-long-test-secret-that-is-at-least-32-bytes", func() time.Time { return now })
	if err != nil {
		t.Fatalf("create auth service: %v", err)
	}
	first, err := service.issueSession(context.Background(), users.user)
	if err != nil {
		t.Fatalf("issue initial session: %v", err)
	}
	second, err := service.Refresh(context.Background(), first.RefreshToken)
	if err != nil {
		t.Fatalf("refresh session: %v", err)
	}
	if second.RefreshToken == first.RefreshToken {
		t.Fatal("refresh token was not rotated")
	}
	if _, err := service.Refresh(context.Background(), first.RefreshToken); !errors.Is(err, ErrInvalidRefreshToken) {
		t.Fatalf("replayed refresh token was accepted: %v", err)
	}
}

type fakeAuthUsers struct {
	user models.User
	err  error
}

func (f *fakeAuthUsers) CreateOrganizationUser(_ context.Context, input models.NewOrganizationUser) (models.User, error) {
	user := f.user
	user.Email = input.Email
	user.FullName = input.FullName
	user.PasswordHash = input.PasswordHash
	user.ReportLanguage = input.ReportLanguage
	user.Role = "org_admin"
	user.IsActive = true
	return user, f.err
}

func (f *fakeAuthUsers) UserByEmail(context.Context, string) (models.User, error) {
	if f.user.ID == "" {
		return models.User{}, models.ErrNotFound
	}
	return f.user, f.err
}

func (f *fakeAuthUsers) UserByID(context.Context, string) (models.User, error) {
	if f.user.ID == "" {
		return models.User{}, models.ErrNotFound
	}
	return f.user, f.err
}

type fakeAuthStore struct {
	now          func() time.Time
	failures     int
	failedLogins int
	refreshUsers map[string]string
}

func (f *fakeAuthStore) LoginLockTTL(context.Context, string) (time.Duration, error) {
	if f.failures >= 5 {
		return 15 * time.Minute, nil
	}
	return 0, nil
}

func (f *fakeAuthStore) RecordFailedLogin(context.Context, string) (bool, error) {
	f.failures++
	f.failedLogins++
	return f.failures >= 5, nil
}

func (f *fakeAuthStore) ClearFailedLogins(context.Context, string) error {
	f.failures = 0
	return nil
}

func (f *fakeAuthStore) StoreRefreshToken(_ context.Context, tokenHash, userID string, _ time.Duration) error {
	if f.refreshUsers == nil {
		f.refreshUsers = make(map[string]string)
	}
	f.refreshUsers[tokenHash] = userID
	return nil
}

func (f *fakeAuthStore) RefreshTokenUser(_ context.Context, tokenHash string) (string, error) {
	userID, ok := f.refreshUsers[tokenHash]
	if !ok {
		return "", models.ErrNotFound
	}
	return userID, nil
}

func (f *fakeAuthStore) ConsumeRefreshToken(ctx context.Context, tokenHash string) (string, error) {
	userID, err := f.RefreshTokenUser(ctx, tokenHash)
	if err != nil {
		return "", err
	}
	delete(f.refreshUsers, tokenHash)
	return userID, nil
}

func (f *fakeAuthStore) DeleteRefreshToken(_ context.Context, tokenHash string) error {
	delete(f.refreshUsers, tokenHash)
	return nil
}
