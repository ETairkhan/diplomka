package services

import (
	"context"
	"errors"
	"fmt"
	"strings"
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

func TestInvitationCreatesAndAcceptsSingleUseAccount(t *testing.T) {
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	admin := models.User{
		ID:             "admin-id",
		OrganizationID: "organization-id",
		Email:          "admin@example.com",
		FullName:       "Admin",
		ReportLanguage: "ru",
		Role:           "org_admin",
		IsActive:       true,
	}
	users := &fakeAuthUsers{user: admin, now: func() time.Time { return now }}
	store := &fakeAuthStore{now: func() time.Time { return now }}
	service, err := newAuthService(users, store, "a-long-test-secret-that-is-at-least-32-bytes", func() time.Time { return now })
	if err != nil {
		t.Fatalf("create auth service: %v", err)
	}
	adminToken, err := service.tokens.Issue(admin)
	if err != nil {
		t.Fatalf("issue administrator token: %v", err)
	}

	link, err := service.CreateInvitation(context.Background(), adminToken, CreateInvitationInput{
		Email:    "new.teacher@example.com",
		FullName: "New Teacher",
		Role:     "teacher",
	})
	if err != nil {
		t.Fatalf("create invitation: %v", err)
	}
	if !strings.HasPrefix(link.InviteURL, "/invite/") || !link.ExpiresAt.Equal(now.Add(InvitationLifetime)) {
		t.Fatalf("unexpected invitation link: %+v", link)
	}
	token := strings.TrimPrefix(link.InviteURL, "/invite/")
	tokenHash := hashRefreshToken(token)
	stored, ok := users.invitations[tokenHash]
	if !ok || stored.record.TokenHash == token {
		t.Fatal("expected only the invitation token hash to be stored")
	}

	info, err := service.GetInvitation(context.Background(), token)
	if err != nil || info.Email != "new.teacher@example.com" || info.Role != "teacher" {
		t.Fatalf("read invitation: info=%+v err=%v", info, err)
	}
	session, err := service.AcceptInvitation(context.Background(), token, AcceptInvitationInput{
		Password:       "strong-password-123",
		ReportLanguage: "en",
	})
	if err != nil {
		t.Fatalf("accept invitation: %v", err)
	}
	if session.User.Email != info.Email || session.User.Role != info.Role || session.User.ReportLanguage != "en" {
		t.Fatalf("unexpected invited account: %+v", session.User)
	}
	if _, err := service.AcceptInvitation(context.Background(), token, AcceptInvitationInput{
		Password:       "strong-password-123",
		ReportLanguage: "en",
	}); !errors.Is(err, ErrInvitationUnavailable) {
		t.Fatalf("replayed invitation was accepted: %v", err)
	}
}

func TestInvitationRequiresAdministratorAndRejectsExpiry(t *testing.T) {
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	user := models.User{
		ID:             "teacher-id",
		OrganizationID: "organization-id",
		Role:           "teacher",
		IsActive:       true,
	}
	users := &fakeAuthUsers{user: user, now: func() time.Time { return now }}
	store := &fakeAuthStore{now: func() time.Time { return now }}
	service, err := newAuthService(users, store, "a-long-test-secret-that-is-at-least-32-bytes", func() time.Time { return now })
	if err != nil {
		t.Fatalf("create auth service: %v", err)
	}
	accessToken, err := service.tokens.Issue(user)
	if err != nil {
		t.Fatalf("issue access token: %v", err)
	}
	if _, err := service.CreateInvitation(context.Background(), accessToken, CreateInvitationInput{
		Email: "new.teacher@example.com", FullName: "New Teacher", Role: "teacher",
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("non-admin was allowed to invite: %v", err)
	}

	admin := user
	admin.Role = "org_admin"
	users.user = admin
	accessToken, err = service.tokens.Issue(admin)
	if err != nil {
		t.Fatalf("issue administrator token: %v", err)
	}
	link, err := service.CreateInvitation(context.Background(), accessToken, CreateInvitationInput{
		Email: "new.teacher@example.com", FullName: "New Teacher", Role: "teacher",
	})
	if err != nil {
		t.Fatalf("create invitation: %v", err)
	}
	token := strings.TrimPrefix(link.InviteURL, "/invite/")
	now = now.Add(InvitationLifetime + time.Second)
	if _, err := service.GetInvitation(context.Background(), token); !errors.Is(err, ErrInvitationUnavailable) {
		t.Fatalf("expired invitation was returned: %v", err)
	}
	if _, err := service.AcceptInvitation(context.Background(), token, AcceptInvitationInput{
		Password: "strong-password-123", ReportLanguage: "ru",
	}); !errors.Is(err, ErrInvitationUnavailable) {
		t.Fatalf("expired invitation was accepted: %v", err)
	}
}

func TestInvitationInputValidatesAllowedRolesAndStudentLink(t *testing.T) {
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	admin := models.User{
		ID:             "admin-id",
		OrganizationID: "organization-id",
		Role:           "org_admin",
		IsActive:       true,
	}
	users := &fakeAuthUsers{user: admin, now: func() time.Time { return now }}
	service, err := newAuthService(
		users,
		&fakeAuthStore{now: func() time.Time { return now }},
		"a-long-test-secret-that-is-at-least-32-bytes",
		func() time.Time { return now },
	)
	if err != nil {
		t.Fatalf("create auth service: %v", err)
	}
	accessToken, err := service.tokens.Issue(admin)
	if err != nil {
		t.Fatalf("issue administrator token: %v", err)
	}

	for _, input := range []CreateInvitationInput{
		{Email: "student@example.com", Role: "student"},
		{Email: "parent@example.com", FullName: "Parent", Role: "parent"},
		{Email: "admin@example.com", FullName: "Admin", Role: "org_admin"},
		{Email: "teacher@example.com", FullName: "Teacher", Role: "teacher", StudentID: "unexpected"},
	} {
		if _, err := service.CreateInvitation(context.Background(), accessToken, input); !errors.Is(err, ErrInvalidInput) {
			t.Errorf("expected invalid invitation input for %+v, got %v", input, err)
		}
	}
}

func TestInvitationListingAndResendingAreOrganizationScoped(t *testing.T) {
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	admin := models.User{
		ID: "admin-id", OrganizationID: "organization-id", Role: "org_admin", IsActive: true,
	}
	users := &fakeAuthUsers{user: admin, now: func() time.Time { return now }}
	service, err := newAuthService(
		users, &fakeAuthStore{now: func() time.Time { return now }},
		"a-long-test-secret-that-is-at-least-32-bytes", func() time.Time { return now },
	)
	if err != nil {
		t.Fatalf("create auth service: %v", err)
	}
	adminToken, err := service.tokens.Issue(admin)
	if err != nil {
		t.Fatalf("issue administrator token: %v", err)
	}
	created, err := service.CreateInvitation(context.Background(), adminToken, CreateInvitationInput{
		Email: "teacher@example.com", FullName: "Teacher", Role: "teacher",
	})
	if err != nil {
		t.Fatalf("create invitation: %v", err)
	}
	if created.ID == "" {
		t.Fatal("invitation response did not contain its ID")
	}
	pending, err := service.ListInvitations(context.Background(), adminToken)
	if err != nil || len(pending) != 1 || pending[0].ID != created.ID || pending[0].Status != "pending" {
		t.Fatalf("unexpected invitation list: %+v err=%v", pending, err)
	}

	resent, err := service.ResendInvitation(context.Background(), adminToken, created.ID)
	if err != nil || resent.ID != created.ID || resent.InviteURL == created.InviteURL ||
		!resent.ExpiresAt.Equal(now.Add(InvitationLifetime)) {
		t.Fatalf("unexpected resent invitation: %+v err=%v", resent, err)
	}
	oldToken := strings.TrimPrefix(created.InviteURL, "/invite/")
	newToken := strings.TrimPrefix(resent.InviteURL, "/invite/")
	if _, err := service.GetInvitation(context.Background(), oldToken); !errors.Is(err, ErrInvitationUnavailable) {
		t.Fatalf("old invitation token still worked after resend: %v", err)
	}
	if _, err := service.GetInvitation(context.Background(), newToken); err != nil {
		t.Fatalf("new invitation token is unavailable: %v", err)
	}
	if _, err := service.AcceptInvitation(context.Background(), newToken, AcceptInvitationInput{
		Password: "strong-password-123", ReportLanguage: "en",
	}); err != nil {
		t.Fatalf("accept resent invitation: %v", err)
	}
	if _, err := service.ResendInvitation(context.Background(), adminToken, created.ID); !errors.Is(err, ErrInvitationNotResendable) {
		t.Fatalf("accepted invitation was resent: %v", err)
	}

	teacher := admin
	teacher.Role = "teacher"
	users.user = teacher
	teacherToken, err := service.tokens.Issue(teacher)
	if err != nil {
		t.Fatalf("issue teacher token: %v", err)
	}
	if _, err := service.ListInvitations(context.Background(), teacherToken); !errors.Is(err, ErrForbidden) {
		t.Fatalf("teacher could list invitations: %v", err)
	}
	if _, err := service.ListTeam(context.Background(), teacherToken); !errors.Is(err, ErrForbidden) {
		t.Fatalf("teacher could list organization team: %v", err)
	}
	if _, err := service.ResendInvitation(context.Background(), teacherToken, created.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("teacher could resend invitation: %v", err)
	}
}

func TestUpdateProfileChangesNameAndReportLanguageWithoutChangingEmail(t *testing.T) {
	user := models.User{
		ID: "user-id", OrganizationID: "organization-id", Email: "account@example.com",
		FullName: "Original Name", ReportLanguage: "ru", Role: "teacher", IsActive: true,
	}
	users := &fakeAuthUsers{user: user}
	service, err := newAuthService(
		users,
		&fakeAuthStore{},
		"a-long-test-secret-that-is-at-least-32-bytes",
		time.Now,
	)
	if err != nil {
		t.Fatal(err)
	}
	token, err := service.tokens.Issue(user)
	if err != nil {
		t.Fatal(err)
	}
	fullName, language := "  Updated Name  ", "en"

	updated, err := service.UpdateProfile(context.Background(), token, UpdateProfileInput{
		FullName: &fullName, ReportLanguage: &language,
	})
	if err != nil {
		t.Fatalf("update profile: %v", err)
	}
	if updated.FullName != "Updated Name" || updated.ReportLanguage != "en" ||
		updated.Email != "account@example.com" || users.profileEmail != "account@example.com" {
		t.Fatalf("profile update changed unexpected fields: updated=%+v email=%q", updated, users.profileEmail)
	}

	invalidLanguage := "kk"
	if _, err := service.UpdateProfile(context.Background(), token, UpdateProfileInput{ReportLanguage: &invalidLanguage}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("unsupported report language accepted: %v", err)
	}
}

func TestOrganizationSettingsAreScopedAndAdminOnlyForUpdates(t *testing.T) {
	now := time.Now
	teacher := models.User{
		ID: "teacher-id", OrganizationID: "organization-id",
		Email: "teacher@example.com", Role: "teacher", IsActive: true,
	}
	users := &fakeAuthUsers{
		user: teacher,
		organizationSettings: models.OrganizationSettings{
			ID: "organization-id", Name: "School", Type: "tutoring_center", StudentPauseSeconds: 5,
		},
	}
	service, err := newAuthService(
		users,
		&fakeAuthStore{},
		"a-long-test-secret-that-is-at-least-32-bytes",
		now,
	)
	if err != nil {
		t.Fatal(err)
	}
	teacherToken, err := service.tokens.Issue(teacher)
	if err != nil {
		t.Fatal(err)
	}
	settings, err := service.GetOrganizationSettings(context.Background(), teacherToken)
	if err != nil || settings.ID != teacher.OrganizationID {
		t.Fatalf("get own organization's settings: settings=%+v err=%v", settings, err)
	}
	name := "Updated School"
	if _, err := service.UpdateOrganizationSettings(context.Background(), teacherToken, models.OrganizationSettingsPatch{Name: &name}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("teacher was allowed to update organization settings: %v", err)
	}
	if users.organizationUpdateCalls != 0 {
		t.Fatal("repository called for non-admin organization update")
	}

	admin := teacher
	admin.ID = "admin-id"
	admin.Role = "org_admin"
	users.user = admin
	adminToken, err := service.tokens.Issue(admin)
	if err != nil {
		t.Fatal(err)
	}
	orgType := "language_school"
	pauseSeconds := 3.5
	settings, err = service.UpdateOrganizationSettings(context.Background(), adminToken, models.OrganizationSettingsPatch{
		Name: &name, Type: &orgType, StudentPauseSeconds: &pauseSeconds,
	})
	if err != nil {
		t.Fatalf("admin update organization settings: %v", err)
	}
	if settings.Name != name || settings.Type != orgType || settings.StudentPauseSeconds != pauseSeconds ||
		users.organizationUpdateID != admin.OrganizationID {
		t.Fatalf("organization settings update not applied to caller's organization: %+v", settings)
	}

	invalidPause := 0.0
	if _, err := service.UpdateOrganizationSettings(context.Background(), adminToken, models.OrganizationSettingsPatch{
		StudentPauseSeconds: &invalidPause,
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("non-positive pause threshold accepted: %v", err)
	}
}

type fakeAuthUsers struct {
	user                    models.User
	err                     error
	now                     func() time.Time
	invitations             map[string]fakeInvitation
	nextUserID              int
	profileEmail            string
	organizationSettings    models.OrganizationSettings
	organizationUpdateID    string
	organizationUpdateCalls int
}

type fakeInvitation struct {
	id       string
	record   models.NewInvitation
	accepted bool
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

func (f *fakeAuthUsers) UpdateProfile(_ context.Context, userID string, fullName, reportLanguage *string) (models.User, error) {
	if f.user.ID != userID {
		return models.User{}, models.ErrNotFound
	}
	if fullName != nil {
		f.user.FullName = *fullName
	}
	if reportLanguage != nil {
		f.user.ReportLanguage = *reportLanguage
	}
	f.profileEmail = f.user.Email
	return f.user, f.err
}

func (f *fakeAuthUsers) OrganizationSettings(_ context.Context, organizationID string) (models.OrganizationSettings, error) {
	if f.organizationSettings.ID != organizationID {
		return models.OrganizationSettings{}, models.ErrNotFound
	}
	return f.organizationSettings, f.err
}

func (f *fakeAuthUsers) UpdateOrganizationSettings(
	_ context.Context,
	organizationID string,
	patch models.OrganizationSettingsPatch,
) (models.OrganizationSettings, error) {
	f.organizationUpdateCalls++
	f.organizationUpdateID = organizationID
	if f.organizationSettings.ID != organizationID {
		return models.OrganizationSettings{}, models.ErrNotFound
	}
	if patch.Name != nil {
		f.organizationSettings.Name = *patch.Name
	}
	if patch.Type != nil {
		f.organizationSettings.Type = *patch.Type
	}
	if patch.StudentPauseSeconds != nil {
		f.organizationSettings.StudentPauseSeconds = *patch.StudentPauseSeconds
	}
	return f.organizationSettings, f.err
}

func (f *fakeAuthUsers) CreateInvitation(_ context.Context, invitation models.NewInvitation) (string, error) {
	if f.invitations == nil {
		f.invitations = make(map[string]fakeInvitation)
	}
	id := fmt.Sprintf("invitation-%d", len(f.invitations)+1)
	f.invitations[invitation.TokenHash] = fakeInvitation{id: id, record: invitation}
	return id, f.err
}

func (f *fakeAuthUsers) ListTeam(context.Context, string) ([]models.TeamMember, error) {
	return []models.TeamMember{}, f.err
}

func (f *fakeAuthUsers) ListInvitations(_ context.Context, organizationID string) ([]models.InvitationSummary, error) {
	invitations := make([]models.InvitationSummary, 0)
	for _, invitation := range f.invitations {
		if invitation.record.OrganizationID != organizationID {
			continue
		}
		status := "pending"
		if invitation.accepted {
			status = "accepted"
		} else if !invitation.record.ExpiresAt.After(f.clock()) {
			status = "expired"
		}
		invitations = append(invitations, models.InvitationSummary{
			ID: invitation.id, Email: invitation.record.Email, FullName: invitation.record.FullName,
			Role: invitation.record.Role, Status: status, ExpiresAt: invitation.record.ExpiresAt,
		})
	}
	return invitations, f.err
}

func (f *fakeAuthUsers) ResendInvitation(_ context.Context, invitationID, organizationID, tokenHash string, expiresAt time.Time) error {
	for oldHash, invitation := range f.invitations {
		if invitation.id != invitationID || invitation.record.OrganizationID != organizationID {
			continue
		}
		if invitation.accepted {
			return models.ErrInvitationNotResendable
		}
		delete(f.invitations, oldHash)
		invitation.record.TokenHash = tokenHash
		invitation.record.ExpiresAt = expiresAt
		f.invitations[tokenHash] = invitation
		return f.err
	}
	return models.ErrNotFound
}

func (f *fakeAuthUsers) InvitationByToken(_ context.Context, tokenHash string) (models.InvitationInfo, error) {
	invitation, ok := f.invitations[tokenHash]
	if !ok || invitation.accepted || !invitation.record.ExpiresAt.After(f.clock()) {
		return models.InvitationInfo{}, models.ErrInvitationUnavailable
	}
	return models.InvitationInfo{
		OrganizationID: invitation.record.OrganizationID,
		Email:          invitation.record.Email,
		Role:           invitation.record.Role,
		Organization:   "School",
		InviterName:    "Admin",
	}, nil
}

func (f *fakeAuthUsers) AcceptInvitation(_ context.Context, input models.AcceptInvitation) (models.User, error) {
	invitation, ok := f.invitations[input.TokenHash]
	if !ok || invitation.accepted || !invitation.record.ExpiresAt.After(f.clock()) {
		return models.User{}, models.ErrInvitationUnavailable
	}
	if f.user.ID != "" && strings.EqualFold(f.user.Email, invitation.record.Email) {
		return models.User{}, models.ErrEmailAlreadyUsed
	}
	invitation.accepted = true
	f.invitations[input.TokenHash] = invitation
	f.nextUserID++
	return models.User{
		ID:             fmt.Sprintf("invited-user-%d", f.nextUserID),
		OrganizationID: invitation.record.OrganizationID,
		Email:          invitation.record.Email,
		FullName:       invitation.record.FullName,
		ReportLanguage: input.ReportLanguage,
		Role:           invitation.record.Role,
		IsActive:       true,
	}, nil
}

func (f *fakeAuthUsers) LinkInvitedParent(_ context.Context, tokenHash, parentID string) error {
	invitation := f.invitations[tokenHash]
	if invitation.accepted || parentID != f.user.ID {
		return models.ErrInvitationUnavailable
	}
	invitation.accepted = true
	f.invitations[tokenHash] = invitation
	return f.err
}

func TestInvitationLinksSecondChildOnlyWithTheCurrentPassword(t *testing.T) {
	const password = "current-password"
	hash, err := hashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	parent := models.User{ID: "parent-id", OrganizationID: "org", Email: "p@example.com", PasswordHash: hash, Role: "parent", IsActive: true}
	accept := func(user models.User, password string) (AuthSession, bool, int, error) {
		users := &fakeAuthUsers{user: user, invitations: map[string]fakeInvitation{hashRefreshToken("token"): {record: models.NewInvitation{
			OrganizationID: "org", Email: "p@example.com", Role: "parent", StudentID: "second-child", ExpiresAt: time.Now().Add(time.Hour),
		}}}}
		store := &fakeAuthStore{}
		service, err := NewAuthService(users, store, "a-long-test-secret-that-is-at-least-32-bytes")
		if err != nil {
			t.Fatal(err)
		}
		session, err := service.AcceptInvitation(context.Background(), "token", AcceptInvitationInput{Password: password, ReportLanguage: "ru"})
		return session, users.invitations[hashRefreshToken("token")].accepted, store.failedLogins, err
	}
	if session, accepted, _, err := accept(parent, password); err != nil || !accepted || session.User.ID != "parent-id" {
		t.Fatalf("session = %+v, accepted = %v, error = %v", session, accepted, err)
	}
	if _, accepted, failed, err := accept(parent, "another-password"); !errors.Is(err, ErrInvalidCredentials) || accepted || failed != 1 {
		t.Fatalf("wrong password: accepted = %v, failed = %d, error = %v", accepted, failed, err)
	}
	teacher, foreign, blocked := parent, parent, parent
	teacher.Role, foreign.OrganizationID, blocked.IsActive = "teacher", "other", false
	for _, user := range []models.User{teacher, foreign, blocked} {
		if _, accepted, _, err := accept(user, password); !errors.Is(err, ErrEmailAlreadyExists) || accepted {
			t.Fatalf("%+v: accepted = %v, error = %v", user, accepted, err)
		}
	}
}

func (f *fakeAuthUsers) clock() time.Time {
	if f.now == nil {
		return time.Now()
	}
	return f.now()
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
