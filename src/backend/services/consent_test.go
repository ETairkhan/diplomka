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
		consent: models.Consent{ID: "consent-id", Type: "processing", TextVersion: "web-1.0"},
	}
	service, err := NewConsentService(users, repository, fixedConsentVersion("web-1.0"))
	if err != nil {
		t.Fatalf("create consent service: %v", err)
	}

	consent, err := service.Give(context.Background(), "parent-token", "student-id", "ru", " processing ", " web-1.0 ")
	if err != nil {
		t.Fatalf("give consent: %v", err)
	}
	if consent.ID != "consent-id" {
		t.Fatalf("expected consent id %q, got %q", "consent-id", consent.ID)
	}
	if repository.givenType != "processing" || repository.givenVersion != "web-1.0" {
		t.Fatalf("consent values were not normalized: type=%q version=%q", repository.givenType, repository.givenVersion)
	}
	if _, err := service.Give(context.Background(), "parent-token", "student-id", "kk", "training", "web-1.0"); err != nil {
		t.Fatalf("give training consent: %v", err)
	}
	if repository.givenType != "training" || repository.givenVersion != "web-1.0" {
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

func TestRevokingProcessingConsentDeletesAudioAndCheckpoints(t *testing.T) {
	repository := &fakeConsentRepository{
		revokeMedia: []models.ProcessingMediaCleanup{
			{LessonID: "lesson-id", ObjectKey: "lessons/lesson-id/original.mp4"},
		},
	}
	media := &fakeConsentMedia{}
	service, err := NewConsentService(
		fixedCurrentUsers{user: models.User{ID: "parent-id", OrganizationID: "org-id", Role: "parent"}},
		repository,
		fixedConsentVersion("web-1.0"),
		media,
	)
	if err != nil {
		t.Fatal(err)
	}
	if err := service.Revoke(context.Background(), "parent-token", "student-id", "processing"); err != nil {
		t.Fatalf("revoke processing consent: %v", err)
	}
	if len(media.removedObjects) != 1 || media.removedObjects[0] != "lessons/lesson-id/original.mp4" ||
		len(media.removedPrefixes) != 1 || media.removedPrefixes[0] != "checkpoints/lesson-id/" {
		t.Fatalf("unexpected processing media cleanup: objects=%v prefixes=%v", media.removedObjects, media.removedPrefixes)
	}
	if len(repository.deletedLessons) != 1 || repository.deletedLessons[0] != "lesson-id" {
		t.Fatalf("database audio records were not marked deleted: %v", repository.deletedLessons)
	}
}

func TestConsentServiceRejectsNonParentAndInvalidConsent(t *testing.T) {
	repository := &fakeConsentRepository{}
	studentService, err := NewConsentService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}},
		repository,
		fixedConsentVersion("web-1.0"),
	)
	if err != nil {
		t.Fatalf("create consent service: %v", err)
	}
	if _, err := studentService.Give(context.Background(), "teacher-token", "student-id", "ru", "processing", "web-1.0"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected teacher to be forbidden, got %v", err)
	}
	if repository.giveCalls != 0 {
		t.Fatalf("repository called for unauthorized role %d times", repository.giveCalls)
	}

	parentService, err := NewConsentService(
		fixedCurrentUsers{user: models.User{ID: "parent-id", Role: "parent"}},
		repository,
		fixedConsentVersion("web-1.0"),
	)
	if err != nil {
		t.Fatalf("create parent consent service: %v", err)
	}
	if _, err := parentService.Give(context.Background(), "parent-token", "student-id", "ru", "unknown", "web-1.0"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid consent type to be rejected, got %v", err)
	}
	if repository.giveCalls != 0 {
		t.Fatalf("repository called for invalid consent %d times", repository.giveCalls)
	}
	if _, err := parentService.Give(context.Background(), "parent-token", "student-id", "ru", "processing", "older-version"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected stale consent text version to be rejected, got %v", err)
	}
}

func TestAdultStudentMayGiveConsentForOwnRecord(t *testing.T) {
	student := models.User{ID: "adult-user-id", OrganizationID: "organization-id", Role: "student"}
	repository := &fakeConsentRepository{
		consent: models.Consent{ID: "consent-id", Type: "processing", TextVersion: "web-1.0"},
	}
	service, err := NewConsentService(
		fixedCurrentUsers{user: student},
		repository,
		fixedConsentVersion("web-1.0"),
	)
	if err != nil {
		t.Fatalf("create consent service: %v", err)
	}

	consent, err := service.Give(context.Background(), "student-token", "adult-student-id", "en", "processing", "web-1.0")
	if err != nil {
		t.Fatalf("adult student could not give own consent: %v", err)
	}
	if consent.ID != "consent-id" || repository.givenBy.ID != student.ID {
		t.Fatalf("adult student's consent was not recorded under own account: consent=%+v giver=%+v", consent, repository.givenBy)
	}
}

func TestMinorStudentConsentIsRejectedByRepository(t *testing.T) {
	repository := &fakeConsentRepository{err: models.ErrNotFound}
	service, err := NewConsentService(
		fixedCurrentUsers{user: models.User{ID: "minor-user-id", Role: "student"}},
		repository,
		fixedConsentVersion("web-1.0"),
	)
	if err != nil {
		t.Fatalf("create consent service: %v", err)
	}
	if _, err := service.Give(context.Background(), "student-token", "minor-student-id", "ru", "processing", "web-1.0"); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("expected repository to deny minor student's self-consent, got %v", err)
	}
}

type fixedConsentVersion string

func (v fixedConsentVersion) Version(language string) (string, error) {
	if language != "ru" && language != "kk" && language != "en" {
		return "", ErrInvalidConsentTextRequest
	}
	return string(v), nil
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
	givenBy        models.User
	revokeMedia    []models.ProcessingMediaCleanup
	deletedLessons []string
}

func (f *fakeConsentRepository) CreateConsent(_ context.Context, _ string, giver models.User, consentType, textVersion string) (models.Consent, error) {
	f.giveCalls++
	f.givenType = consentType
	f.givenVersion = textVersion
	f.givenBy = giver
	return f.consent, f.err
}

func (f *fakeConsentRepository) ListConsents(context.Context, string, models.User) ([]models.Consent, error) {
	f.listCalls++
	return []models.Consent{}, f.err
}

func (f *fakeConsentRepository) RevokeConsent(_ context.Context, studentID string, _ models.User, consentType string) ([]models.ProcessingMediaCleanup, error) {
	f.revokeCalls++
	f.revokedStudent = studentID
	f.revokedType = consentType
	return f.revokeMedia, f.err
}

func (f *fakeConsentRepository) CompleteProcessingMediaDeletion(_ context.Context, _ string, lessonIDs []string) error {
	f.deletedLessons = append([]string(nil), lessonIDs...)
	return f.err
}

type fakeConsentMedia struct {
	removedObjects  []string
	removedPrefixes []string
	err             error
}

func (f *fakeConsentMedia) Remove(_ context.Context, key string) error {
	f.removedObjects = append(f.removedObjects, key)
	return f.err
}

func (f *fakeConsentMedia) RemovePrefix(_ context.Context, prefix string) error {
	f.removedPrefixes = append(f.removedPrefixes, prefix)
	return f.err
}
