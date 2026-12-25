package services

import (
	"context"
	"errors"
	"testing"

	"knowledge-control/backend/models"
)

func TestSubjectManagementScopesOrganizationAndRoles(t *testing.T) {
	admin := models.User{ID: "admin-id", OrganizationID: "org-one", Role: "org_admin"}
	teacher := models.User{ID: "teacher-id", OrganizationID: "org-one", Role: "teacher"}
	parent := models.User{ID: "parent-id", OrganizationID: "org-one", Role: "parent"}
	users := fakeCurrentUsers{byToken: map[string]models.User{
		"admin": admin, "teacher": teacher, "parent": parent,
	}}
	repository := &fakeLearningRepository{}
	service, err := NewLearningService(users, repository)
	if err != nil {
		t.Fatalf("create learning service: %v", err)
	}

	subject, err := service.CreateSubject(context.Background(), "admin", CreateSubjectInput{Name: "  Any subject name  "})
	if err != nil {
		t.Fatalf("create subject: %v", err)
	}
	if subject.Name != "Any subject name" || repository.newSubject.OrganizationID != admin.OrganizationID {
		t.Fatalf("unexpected subject or organization: %+v; input %+v", subject, repository.newSubject)
	}
	if _, err := service.CreateSubject(context.Background(), "teacher", CreateSubjectInput{Name: "Science"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("teacher could create a subject: %v", err)
	}
	if _, err := service.CreateSubject(context.Background(), "admin", CreateSubjectInput{Name: "  "}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("empty subject name was accepted: %v", err)
	}

	if _, err := service.ListSubjects(context.Background(), "teacher"); err != nil {
		t.Fatalf("teacher could not list organization subjects: %v", err)
	}
	if repository.listedOrganization != admin.OrganizationID {
		t.Fatalf("subject list was not scoped to the user's organization: %q", repository.listedOrganization)
	}
	if _, err := service.ListSubjects(context.Background(), "parent"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("parent could list organization subjects: %v", err)
	}
}

func TestEnrollmentRequiresAdministratorAndSupportedLanguage(t *testing.T) {
	admin := models.User{ID: "admin-id", OrganizationID: "org-one", Role: "org_admin"}
	teacher := models.User{ID: "teacher-id", OrganizationID: "org-one", Role: "teacher"}
	users := fakeCurrentUsers{byToken: map[string]models.User{"admin": admin, "teacher": teacher}}
	repository := &fakeLearningRepository{}
	service, err := NewLearningService(users, repository)
	if err != nil {
		t.Fatalf("create learning service: %v", err)
	}
	input := CreateEnrollmentInput{
		StudentID: "student-id", TeacherID: "teacher-id", SubjectID: "subject-id", TeachingLanguage: "en",
	}
	enrollment, err := service.CreateEnrollment(context.Background(), "admin", input)
	if err != nil {
		t.Fatalf("create enrollment: %v", err)
	}
	if enrollment.TeachingLanguage != "en" || repository.enrollmentOrganization != admin.OrganizationID {
		t.Fatalf("unexpected enrollment: %+v; organization %q", enrollment, repository.enrollmentOrganization)
	}

	input.TeachingLanguage = "kk"
	if _, err := service.CreateEnrollment(context.Background(), "admin", input); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("unsupported teaching language was accepted: %v", err)
	}
	input.TeachingLanguage = "ru"
	if _, err := service.CreateEnrollment(context.Background(), "teacher", input); !errors.Is(err, ErrForbidden) {
		t.Fatalf("teacher could create an enrollment: %v", err)
	}
}

type fakeLearningRepository struct {
	newSubject             models.NewSubject
	listedOrganization     string
	enrollment             models.NewEnrollment
	enrollmentOrganization string
}

func (f *fakeLearningRepository) CreateSubject(_ context.Context, input models.NewSubject) (models.Subject, error) {
	f.newSubject = input
	return models.Subject{ID: "subject-id", OrganizationID: input.OrganizationID, Name: input.Name}, nil
}

func (f *fakeLearningRepository) ListSubjects(_ context.Context, organizationID string) ([]models.Subject, error) {
	f.listedOrganization = organizationID
	return []models.Subject{}, nil
}

func (f *fakeLearningRepository) CreateEnrollment(_ context.Context, input models.NewEnrollment, organizationID string) (models.Enrollment, error) {
	f.enrollment = input
	f.enrollmentOrganization = organizationID
	return models.Enrollment{
		ID: "enrollment-id", StudentID: input.StudentID, TeacherID: input.TeacherID,
		SubjectID: input.SubjectID, TeachingLanguage: input.TeachingLanguage,
	}, nil
}
