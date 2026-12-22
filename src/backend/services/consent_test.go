package services

import (
	"context"
	"errors"
	"testing"

	"knowledge-control/backend/models"
)

func TestParentCanGiveListAndRevokeConsent(t *testing.T) {
	parent := models.User{ID: "parent-id", OrganizationID: "organization-id", Role: "parent"}
	users := fixedCurrentUsers{user: parent}
	repository := &fakeConsentRepository{
		consent: models.Consent{ID: "consent-id", Type: "processing", TextVersion: "v2"},
	}
	service, err := NewConsentService(users, repository)
	if err != nil {
		t.Fatalf("create consent service: %v", err)
	}

	consent, err := service.Give(context.Background(), "parent-token", "student-id", " processing ", " v2 ")
	if err != nil {
		t.Fatalf("give consent: %v", err)
	}
	if consent.ID != "consent-id" {
		t.Fatalf("expected consent id %q, got %q", "consent-id", consent.ID)
	}
	if repository.givenType != "processing" || repository.givenVersion != "v2" {
		t.Fatalf("consent values were not normalized: type=%q version=%q", repository.givenType, repository.givenVersion)
	}
	if _, err := service.Give(context.Background(), "parent-token", "student-id", "training", "v1"); err != nil {
		t.Fatalf("give training consent: %v", err)
	}
	if repository.givenType != "training" || repository.givenVersion != "v1" {
		t.Fatalf("training consent was not preserved: type=%q version=%q", repository.givenType, repository.givenVersion)
	}

	if _, err := service.List(context.Background(), "parent-token", "student-id"); err != nil {
		t.Fatalf("list consent history: %v", err)
	}
	if err := service.Revoke(context.Background(), "parent-token", "student-id", "processing"); err != nil {
		t.Fatalf("revoke consent: %v", err)
	}
	if repository.listCalls != 1 || repository.revokeCalls != 1 {
		t.Fatalf("expected list and revoke calls, got list=%d revoke=%d", repository.listCalls, repository.revokeCalls)
	}
}

func TestConsentServiceRejectsNonParentAndInvalidConsent(t *testing.T) {
	repository := &fakeConsentRepository{}
	studentService, err := NewConsentService(
		fixedCurrentUsers{user: models.User{ID: "student-id", Role: "student"}},
		repository,
	)
	if err != nil {
		t.Fatalf("create consent service: %v", err)
	}
	if _, err := studentService.Give(context.Background(), "student-token", "student-id", "processing", "v1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected non-parent to be forbidden, got %v", err)
	}
	if repository.giveCalls != 0 {
		t.Fatalf("repository called for non-parent %d times", repository.giveCalls)
	}

	parentService, err := NewConsentService(
		fixedCurrentUsers{user: models.User{ID: "parent-id", Role: "parent"}},
		repository,
	)
	if err != nil {
		t.Fatalf("create parent consent service: %v", err)
	}
	if _, err := parentService.Give(context.Background(), "parent-token", "student-id", "unknown", "v1"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid consent type to be rejected, got %v", err)
	}
	if repository.giveCalls != 0 {
		t.Fatalf("repository called for invalid consent %d times", repository.giveCalls)
	}
}

type fixedCurrentUsers struct {
	user models.User
	err  error
}

func (f fixedCurrentUsers) Me(context.Context, string) (models.User, error) {
	return f.user, f.err
}

type fakeConsentRepository struct {
	consent        models.Consent
	err            error
	givenType      string
	givenVersion   string
	giveCalls      int
	listCalls      int
	revokeCalls    int
	revokedType    string
	revokedStudent string
}

func (f *fakeConsentRepository) CreateConsent(_ context.Context, _ string, _ models.User, consentType, textVersion string) (models.Consent, error) {
	f.giveCalls++
	f.givenType = consentType
	f.givenVersion = textVersion
	return f.consent, f.err
}

func (f *fakeConsentRepository) ListConsents(context.Context, string, models.User) ([]models.Consent, error) {
	f.listCalls++
	return []models.Consent{}, f.err
}

func (f *fakeConsentRepository) RevokeConsent(_ context.Context, studentID string, _ models.User, consentType string) error {
	f.revokeCalls++
	f.revokedStudent = studentID
	f.revokedType = consentType
	return f.err
}
