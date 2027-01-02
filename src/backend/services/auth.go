package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"net/mail"
	"net/url"
	"strings"
	"time"

	"knowledge-control/backend/models"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)

const (
	AccessTokenLifetime  = 15 * time.Minute
	RefreshTokenLifetime = 30 * 24 * time.Hour
	InvitationLifetime   = 7 * 24 * time.Hour
)

var (
	ErrInvalidInput            = errors.New("invalid request")
	ErrEmailAlreadyExists      = errors.New("email already registered")
	ErrInvalidCredentials      = errors.New("invalid email or password")
	ErrLoginLocked             = errors.New("login temporarily locked")
	ErrInvalidRefreshToken     = errors.New("invalid refresh token")
	ErrUnauthorized            = errors.New("unauthorized")
	ErrForbidden               = errors.New("forbidden")
	ErrInvitationUnavailable   = models.ErrInvitationUnavailable
	ErrInvitationNotResendable = models.ErrInvitationNotResendable
	ErrAuthDependency          = errors.New("authentication dependency unavailable")
	ErrMaterialsDependency     = errors.New("materials and topics dependency unavailable")
	ErrFileTooLarge            = errors.New("material file exceeds the size limit")
	ErrUnsupportedFile         = errors.New("unsupported material file")
	ErrLessonDependency        = errors.New("lesson service dependency unavailable")
	ErrLessonFileTooLarge      = errors.New("lesson file exceeds the size limit")
	ErrUnsupportedLessonFile   = errors.New("unsupported lesson file")
	ErrLessonUploadIncomplete  = errors.New("lesson upload is not complete")
	ErrLessonUploadMismatch    = errors.New("uploaded lesson does not match the declared metadata")
	ErrInvalidAssessmentStatus = errors.New("invalid topic assessment status")
	ErrLessonNotRetryable      = errors.New("lesson is not failed and cannot be retried")
)

type RegisterOrgInput struct {
	OrganizationName string `json:"organization_name"`
	FullName         string `json:"full_name"`
	Email            string `json:"email"`
	Password         string `json:"password"`
	ReportLanguage   string `json:"report_language,omitempty"`
}

type CreateInvitationInput struct {
	Email     string `json:"email"`
	FullName  string `json:"full_name"`
	Role      string `json:"role"`
	StudentID string `json:"student_id,omitempty"`
}

type AcceptInvitationInput struct {
	Password       string `json:"password"`
	ReportLanguage string `json:"report_language"`
}

type UpdateProfileInput struct {
	FullName       *string `json:"full_name,omitempty"`
	ReportLanguage *string `json:"report_language,omitempty"`
}

type InvitationLink struct {
	ID        string    `json:"id"`
	InviteURL string    `json:"invite_url"`
	ExpiresAt time.Time `json:"expires_at"`
}

type AuthSession struct {
	AccessToken  string
	RefreshToken string
	User         models.User
}

type AuthUserRepository interface {
	CreateOrganizationUser(context.Context, models.NewOrganizationUser) (models.User, error)
	UserByEmail(context.Context, string) (models.User, error)
	UserByID(context.Context, string) (models.User, error)
	UpdateProfile(context.Context, string, *string, *string) (models.User, error)
	OrganizationSettings(context.Context, string) (models.OrganizationSettings, error)
	UpdateOrganizationSettings(context.Context, string, models.OrganizationSettingsPatch) (models.OrganizationSettings, error)
	CreateInvitation(context.Context, models.NewInvitation) (string, error)
	ListTeam(context.Context, string) ([]models.TeamMember, error)
	ListInvitations(context.Context, string) ([]models.InvitationSummary, error)
	ResendInvitation(context.Context, string, string, string, time.Time) error
	InvitationByToken(context.Context, string) (models.InvitationInfo, error)
	AcceptInvitation(context.Context, models.AcceptInvitation) (models.User, error)
	LinkInvitedParent(context.Context, string, string) error
}

type AuthStore interface {
	LoginLockTTL(context.Context, string) (time.Duration, error)
	RecordFailedLogin(context.Context, string) (bool, error)
	ClearFailedLogins(context.Context, string) error
	StoreRefreshToken(context.Context, string, string, time.Duration) error
	RefreshTokenUser(context.Context, string) (string, error)
	ConsumeRefreshToken(context.Context, string) (string, error)
	DeleteRefreshToken(context.Context, string) error
}

type LoginLockedError struct {
	RetryAfter time.Duration
}

func (e *LoginLockedError) Error() string {
	return ErrLoginLocked.Error()
}

func (e *LoginLockedError) Unwrap() error {
	return ErrLoginLocked
}

type AuthService struct {
	users  AuthUserRepository
	store  AuthStore
	tokens *accessTokens
	now    func() time.Time
}

func NewAuthService(users AuthUserRepository, store AuthStore, jwtSecret string) (*AuthService, error) {
	return newAuthService(users, store, jwtSecret, time.Now)
}

func newAuthService(users AuthUserRepository, store AuthStore, jwtSecret string, now func() time.Time) (*AuthService, error) {
	if len(jwtSecret) < 32 {
		return nil, errors.New("JWT_SECRET must contain at least 32 bytes")
	}
	if users == nil || store == nil {
		return nil, errors.New("auth repositories are required")
	}
	return &AuthService{
		users:  users,
		store:  store,
		tokens: &accessTokens{secret: []byte(jwtSecret), now: now},
		now:    now,
	}, nil
}

func (s *AuthService) RegisterOrg(ctx context.Context, input RegisterOrgInput) (AuthSession, error) {
	input.OrganizationName = strings.TrimSpace(input.OrganizationName)
	input.FullName = strings.TrimSpace(input.FullName)
	email, err := normalizeEmail(input.Email)
	if err != nil ||
		input.OrganizationName == "" ||
		len(input.OrganizationName) > 200 ||
		input.FullName == "" ||
		len(input.FullName) > 200 ||
		len(input.Password) < 8 ||
		len(input.Password) > 72 {
		return AuthSession{}, ErrInvalidInput
	}

	language := strings.TrimSpace(input.ReportLanguage)
	if language == "" {
		language = "ru"
	}
	if language != "ru" && language != "en" {
		return AuthSession{}, ErrInvalidInput
	}

	passwordHash, err := hashPassword(input.Password)
	if err != nil {
		return AuthSession{}, fmt.Errorf("hash password: %w", err)
	}
	user, err := s.users.CreateOrganizationUser(ctx, models.NewOrganizationUser{
		OrganizationName: input.OrganizationName,
		Email:            email,
		PasswordHash:     passwordHash,
		FullName:         input.FullName,
		ReportLanguage:   language,
	})
	if errors.Is(err, models.ErrEmailAlreadyUsed) {
		return AuthSession{}, ErrEmailAlreadyExists
	}
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: create organization: %v", ErrAuthDependency, err)
	}
	return s.issueSession(ctx, user)
}

func (s *AuthService) Login(ctx context.Context, emailInput, password string) (AuthSession, error) {
	email, err := normalizeEmail(emailInput)
	if err != nil || password == "" || len(password) > 72 {
		return AuthSession{}, ErrInvalidInput
	}

	lockTTL, err := s.store.LoginLockTTL(ctx, email)
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: check login lock: %v", ErrAuthDependency, err)
	}
	if lockTTL > 0 {
		return AuthSession{}, &LoginLockedError{RetryAfter: lockTTL}
	}

	user, err := s.users.UserByEmail(ctx, email)
	if errors.Is(err, models.ErrNotFound) {
		return AuthSession{}, s.recordFailedLogin(ctx, email)
	}
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: find user: %v", ErrAuthDependency, err)
	}
	if !user.IsActive || !verifyPassword(user.PasswordHash, password) {
		return AuthSession{}, s.recordFailedLogin(ctx, email)
	}
	if err := s.store.ClearFailedLogins(ctx, email); err != nil {
		return AuthSession{}, fmt.Errorf("%w: clear failed attempts: %v", ErrAuthDependency, err)
	}
	return s.issueSession(ctx, user)
}

func (s *AuthService) Refresh(ctx context.Context, refreshToken string) (AuthSession, error) {
	if refreshToken == "" {
		return AuthSession{}, ErrInvalidRefreshToken
	}
	tokenHash := hashRefreshToken(refreshToken)
	userID, err := s.store.RefreshTokenUser(ctx, tokenHash)
	if errors.Is(err, models.ErrNotFound) {
		return AuthSession{}, ErrInvalidRefreshToken
	}
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: read refresh token: %v", ErrAuthDependency, err)
	}

	user, err := s.users.UserByID(ctx, userID)
	if errors.Is(err, models.ErrNotFound) {
		if deleteErr := s.store.DeleteRefreshToken(ctx, tokenHash); deleteErr != nil {
			return AuthSession{}, fmt.Errorf("%w: revoke invalid refresh token: %v", ErrAuthDependency, deleteErr)
		}
		return AuthSession{}, ErrInvalidRefreshToken
	}
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: find refresh-token user: %v", ErrAuthDependency, err)
	}
	if !user.IsActive {
		if deleteErr := s.store.DeleteRefreshToken(ctx, tokenHash); deleteErr != nil {
			return AuthSession{}, fmt.Errorf("%w: revoke inactive user refresh token: %v", ErrAuthDependency, deleteErr)
		}
		return AuthSession{}, ErrInvalidRefreshToken
	}

	consumedUserID, err := s.store.ConsumeRefreshToken(ctx, tokenHash)
	if errors.Is(err, models.ErrNotFound) || (err == nil && consumedUserID != userID) {
		return AuthSession{}, ErrInvalidRefreshToken
	}
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: rotate refresh token: %v", ErrAuthDependency, err)
	}
	return s.issueSession(ctx, user)
}

func (s *AuthService) Logout(ctx context.Context, refreshToken string) error {
	if refreshToken == "" {
		return nil
	}
	if err := s.store.DeleteRefreshToken(ctx, hashRefreshToken(refreshToken)); err != nil {
		return fmt.Errorf("%w: revoke refresh token: %v", ErrAuthDependency, err)
	}
	return nil
}

func (s *AuthService) Me(ctx context.Context, accessToken string) (models.User, error) {
	claims, err := s.tokens.Parse(accessToken)
	if err != nil {
		return models.User{}, ErrUnauthorized
	}
	user, err := s.users.UserByID(ctx, claims.Subject)
	if errors.Is(err, models.ErrNotFound) || (err == nil && !user.IsActive) {
		return models.User{}, ErrUnauthorized
	}
	if err != nil {
		return models.User{}, fmt.Errorf("%w: load authenticated user: %v", ErrAuthDependency, err)
	}
	return user, nil
}

func (s *AuthService) UpdateProfile(ctx context.Context, accessToken string, input UpdateProfileInput) (models.User, error) {
	user, err := s.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if input.FullName == nil && input.ReportLanguage == nil {
		return models.User{}, ErrInvalidInput
	}

	var fullName *string
	if input.FullName != nil {
		value := strings.TrimSpace(*input.FullName)
		if value == "" || len(value) > 200 {
			return models.User{}, ErrInvalidInput
		}
		fullName = &value
	}
	var reportLanguage *string
	if input.ReportLanguage != nil {
		value := strings.TrimSpace(*input.ReportLanguage)
		if value != "ru" && value != "en" {
			return models.User{}, ErrInvalidInput
		}
		reportLanguage = &value
	}

	updated, err := s.users.UpdateProfile(ctx, user.ID, fullName, reportLanguage)
	if errors.Is(err, models.ErrNotFound) {
		return models.User{}, ErrUnauthorized
	}
	if err != nil {
		return models.User{}, fmt.Errorf("%w: update user profile: %v", ErrAuthDependency, err)
	}
	return updated, nil
}

func (s *AuthService) GetOrganizationSettings(ctx context.Context, accessToken string) (models.OrganizationSettings, error) {
	user, err := s.Me(ctx, accessToken)
	if err != nil {
		return models.OrganizationSettings{}, err
	}
	settings, err := s.users.OrganizationSettings(ctx, user.OrganizationID)
	if errors.Is(err, models.ErrNotFound) {
		return models.OrganizationSettings{}, models.ErrNotFound
	}
	if err != nil {
		return models.OrganizationSettings{}, fmt.Errorf("%w: read organization settings: %v", ErrAuthDependency, err)
	}
	return settings, nil
}

func (s *AuthService) UpdateOrganizationSettings(
	ctx context.Context,
	accessToken string,
	input models.OrganizationSettingsPatch,
) (models.OrganizationSettings, error) {
	admin, err := s.organizationAdmin(ctx, accessToken)
	if err != nil {
		return models.OrganizationSettings{}, err
	}
	if input.Name == nil && input.Type == nil && input.StudentPauseSeconds == nil {
		return models.OrganizationSettings{}, ErrInvalidInput
	}
	if input.Name != nil {
		name := strings.TrimSpace(*input.Name)
		if name == "" || len(name) > 200 {
			return models.OrganizationSettings{}, ErrInvalidInput
		}
		input.Name = &name
	}
	if input.Type != nil {
		orgType := strings.TrimSpace(*input.Type)
		switch orgType {
		case "tutoring_center", "language_school", "online_school", "other":
		default:
			return models.OrganizationSettings{}, ErrInvalidInput
		}
		input.Type = &orgType
	}
	if input.StudentPauseSeconds != nil &&
		(*input.StudentPauseSeconds <= 0 ||
			math.IsNaN(*input.StudentPauseSeconds) ||
			math.IsInf(*input.StudentPauseSeconds, 0)) {
		return models.OrganizationSettings{}, ErrInvalidInput
	}

	settings, err := s.users.UpdateOrganizationSettings(ctx, admin.OrganizationID, input)
	if errors.Is(err, models.ErrNotFound) {
		return models.OrganizationSettings{}, models.ErrNotFound
	}
	if err != nil {
		return models.OrganizationSettings{}, fmt.Errorf("%w: update organization settings: %v", ErrAuthDependency, err)
	}
	return settings, nil
}

func (s *AuthService) CreateInvitation(ctx context.Context, accessToken string, input CreateInvitationInput) (InvitationLink, error) {
	admin, err := s.organizationAdmin(ctx, accessToken)
	if err != nil {
		return InvitationLink{}, err
	}

	email, err := normalizeEmail(input.Email)
	if err != nil {
		return InvitationLink{}, ErrInvalidInput
	}
	input.FullName = strings.TrimSpace(input.FullName)
	if input.Role != "teacher" && input.Role != "student" && input.Role != "parent" {
		return InvitationLink{}, ErrInvalidInput
	}
	if input.Role != "student" && (input.FullName == "" || len(input.FullName) > 200) {
		return InvitationLink{}, ErrInvalidInput
	}
	if (input.Role == "student" || input.Role == "parent") && input.StudentID == "" {
		return InvitationLink{}, ErrInvalidInput
	}
	if input.Role == "teacher" && input.StudentID != "" {
		return InvitationLink{}, ErrInvalidInput
	}

	token, err := newRefreshToken()
	if err != nil {
		return InvitationLink{}, fmt.Errorf("generate invitation token: %w", err)
	}
	expiresAt := s.now().Add(InvitationLifetime)
	invitationID, err := s.users.CreateInvitation(ctx, models.NewInvitation{
		OrganizationID: admin.OrganizationID,
		Email:          email,
		FullName:       input.FullName,
		Role:           input.Role,
		StudentID:      input.StudentID,
		TokenHash:      hashRefreshToken(token),
		CreatedBy:      admin.ID,
		ExpiresAt:      expiresAt,
	})
	if errors.Is(err, models.ErrStudentUnavailable) {
		return InvitationLink{}, ErrInvalidInput
	}
	if err != nil {
		return InvitationLink{}, fmt.Errorf("%w: create invitation: %v", ErrAuthDependency, err)
	}

	return InvitationLink{
		ID:        invitationID,
		InviteURL: "/invite/" + url.PathEscape(token),
		ExpiresAt: expiresAt,
	}, nil
}

func (s *AuthService) ListTeam(ctx context.Context, accessToken string) ([]models.TeamMember, error) {
	admin, err := s.organizationAdmin(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	members, err := s.users.ListTeam(ctx, admin.OrganizationID)
	if err != nil {
		return nil, fmt.Errorf("%w: list organization team: %v", ErrAuthDependency, err)
	}
	return members, nil
}

func (s *AuthService) ListInvitations(ctx context.Context, accessToken string) ([]models.InvitationSummary, error) {
	admin, err := s.organizationAdmin(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	invitations, err := s.users.ListInvitations(ctx, admin.OrganizationID)
	if err != nil {
		return nil, fmt.Errorf("%w: list organization invitations: %v", ErrAuthDependency, err)
	}
	return invitations, nil
}

func (s *AuthService) ResendInvitation(ctx context.Context, accessToken, invitationID string) (InvitationLink, error) {
	admin, err := s.organizationAdmin(ctx, accessToken)
	if err != nil {
		return InvitationLink{}, err
	}
	invitationID = strings.TrimSpace(invitationID)
	if invitationID == "" {
		return InvitationLink{}, ErrInvalidInput
	}
	token, err := newRefreshToken()
	if err != nil {
		return InvitationLink{}, fmt.Errorf("generate invitation token: %w", err)
	}
	expiresAt := s.now().Add(InvitationLifetime)
	if err := s.users.ResendInvitation(ctx, invitationID, admin.OrganizationID, hashRefreshToken(token), expiresAt); err != nil {
		if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrInvitationNotResendable) {
			return InvitationLink{}, err
		}
		return InvitationLink{}, fmt.Errorf("%w: resend invitation: %v", ErrAuthDependency, err)
	}
	return InvitationLink{
		ID:        invitationID,
		InviteURL: "/invite/" + url.PathEscape(token),
		ExpiresAt: expiresAt,
	}, nil
}

func (s *AuthService) organizationAdmin(ctx context.Context, accessToken string) (models.User, error) {
	admin, err := s.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if admin.Role != "org_admin" {
		return models.User{}, ErrForbidden
	}
	return admin, nil
}

func (s *AuthService) GetInvitation(ctx context.Context, token string) (models.InvitationInfo, error) {
	if token == "" {
		return models.InvitationInfo{}, ErrInvitationUnavailable
	}
	info, err := s.users.InvitationByToken(ctx, hashRefreshToken(token))
	if errors.Is(err, models.ErrInvitationUnavailable) || errors.Is(err, models.ErrNotFound) {
		return models.InvitationInfo{}, ErrInvitationUnavailable
	}
	if err != nil {
		return models.InvitationInfo{}, fmt.Errorf("%w: read invitation: %v", ErrAuthDependency, err)
	}
	return info, nil
}

func (s *AuthService) AcceptInvitation(ctx context.Context, token string, input AcceptInvitationInput) (AuthSession, error) {
	if token == "" || len(input.Password) < 8 || len(input.Password) > 72 ||
		(input.ReportLanguage != "ru" && input.ReportLanguage != "en") {
		return AuthSession{}, ErrInvalidInput
	}
	info, err := s.GetInvitation(ctx, token)
	if err != nil {
		return AuthSession{}, err
	}
	if info.Role == "parent" {
		parent, err := s.users.UserByEmail(ctx, info.Email)
		if err == nil {
			return s.linkExistingParent(ctx, token, info, parent, input.Password)
		}
		if !errors.Is(err, models.ErrNotFound) {
			return AuthSession{}, fmt.Errorf("%w: find invited parent: %v", ErrAuthDependency, err)
		}
	}
	passwordHash, err := hashPassword(input.Password)
	if err != nil {
		return AuthSession{}, fmt.Errorf("hash invitation password: %w", err)
	}
	user, err := s.users.AcceptInvitation(ctx, models.AcceptInvitation{
		TokenHash:      hashRefreshToken(token),
		PasswordHash:   passwordHash,
		ReportLanguage: input.ReportLanguage,
	})
	if errors.Is(err, models.ErrInvitationUnavailable) || errors.Is(err, models.ErrNotFound) {
		return AuthSession{}, ErrInvitationUnavailable
	}
	if errors.Is(err, models.ErrEmailAlreadyUsed) {
		return AuthSession{}, ErrEmailAlreadyExists
	}
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: accept invitation: %v", ErrAuthDependency, err)
	}
	return s.issueSession(ctx, user)
}

// linkExistingParent adds a child to the account of the parent. The link alone does not prove who
// opened it, so the current password is checked with the same limits as in Login.
func (s *AuthService) linkExistingParent(
	ctx context.Context, token string, info models.InvitationInfo, parent models.User, password string,
) (AuthSession, error) {
	if parent.Role != "parent" || !parent.IsActive || parent.OrganizationID != info.OrganizationID {
		return AuthSession{}, ErrEmailAlreadyExists
	}
	session, err := s.Login(ctx, parent.Email, password)
	if err != nil {
		return AuthSession{}, err
	}
	err = s.users.LinkInvitedParent(ctx, hashRefreshToken(token), parent.ID)
	if errors.Is(err, models.ErrInvitationUnavailable) {
		return AuthSession{}, ErrInvitationUnavailable
	}
	if err != nil {
		return AuthSession{}, fmt.Errorf("%w: link invited parent: %v", ErrAuthDependency, err)
	}
	return session, nil
}

func (s *AuthService) recordFailedLogin(ctx context.Context, email string) error {
	if _, err := s.store.RecordFailedLogin(ctx, email); err != nil {
		return fmt.Errorf("%w: record failed login: %v", ErrAuthDependency, err)
	}
	return ErrInvalidCredentials
}

func (s *AuthService) issueSession(ctx context.Context, user models.User) (AuthSession, error) {
	accessToken, err := s.tokens.Issue(user)
	if err != nil {
		return AuthSession{}, fmt.Errorf("issue access token: %w", err)
	}
	refreshToken, err := newRefreshToken()
	if err != nil {
		return AuthSession{}, fmt.Errorf("generate refresh token: %w", err)
	}
	if err := s.store.StoreRefreshToken(ctx, hashRefreshToken(refreshToken), user.ID, RefreshTokenLifetime); err != nil {
		return AuthSession{}, fmt.Errorf("%w: store refresh token: %v", ErrAuthDependency, err)
	}
	return AuthSession{AccessToken: accessToken, RefreshToken: refreshToken, User: user}, nil
}

func normalizeEmail(value string) (string, error) {
	value = strings.ToLower(strings.TrimSpace(value))
	address, err := mail.ParseAddress(value)
	if err != nil || address.Address != value || len(value) > 254 {
		return "", ErrInvalidInput
	}
	return value, nil
}

func hashPassword(password string) (string, error) {
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(hash), nil
}

func verifyPassword(hash, password string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}

func newRefreshToken() (string, error) {
	value := make([]byte, 32)
	if _, err := rand.Read(value); err != nil {
		return "", fmt.Errorf("read random bytes: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(value), nil
}

func hashRefreshToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

type accessClaims struct {
	OrganizationID string `json:"organization_id"`
	Role           string `json:"role"`
	jwt.RegisteredClaims
}

type accessTokens struct {
	secret []byte
	now    func() time.Time
}

func (t *accessTokens) Issue(user models.User) (string, error) {
	now := t.now()
	claims := accessClaims{
		OrganizationID: user.OrganizationID,
		Role:           user.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    "datera-edu-api",
			Subject:   user.ID,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(AccessTokenLifetime)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	value, err := token.SignedString(t.secret)
	if err != nil {
		return "", fmt.Errorf("sign JWT: %w", err)
	}
	return value, nil
}

func (t *accessTokens) Parse(value string) (*accessClaims, error) {
	claims := &accessClaims{}
	token, err := jwt.ParseWithClaims(
		value,
		claims,
		func(token *jwt.Token) (any, error) {
			if token.Method == nil || token.Method.Alg() != jwt.SigningMethodHS256.Alg() {
				return nil, errors.New("unexpected JWT signing method")
			}
			return t.secret, nil
		},
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithIssuer("datera-edu-api"),
		jwt.WithTimeFunc(t.now),
	)
	if err != nil {
		return nil, fmt.Errorf("validate access token: %w", err)
	}
	if !token.Valid {
		return nil, errors.New("invalid access token")
	}
	return claims, nil
}
