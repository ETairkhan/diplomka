package services

import (
	"context"
	"errors"
	"testing"

	"knowledge-control/backend/models"
)

func TestLessonCreationRequiresProcessingConsent(t *testing.T) {
	repository := &fakeLessonRepository{err: models.ErrConsentRequired}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{
			ID: "teacher-id", OrganizationID: "organization-id", Role: "teacher",
		}},
		repository,
	)
	if err != nil {
		t.Fatalf("create lesson service: %v", err)
	}

	_, err = service.Create(context.Background(), "teacher-token", CreateLessonInput{
		EnrollmentID: "enrollment-id",
		LessonDate:   "2026-12-22",
		Language:     "en",
	})
	if !errors.Is(err, models.ErrConsentRequired) {
		t.Fatalf("expected missing processing consent to block lesson creation, got %v", err)
	}
	if repository.calls != 1 {
		t.Fatalf("expected repository call after valid input, got %d", repository.calls)
	}
}

func TestLessonCreationRequiresTeacherAndValidInput(t *testing.T) {
	repository := &fakeLessonRepository{}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "parent-id", Role: "parent"}},
		repository,
	)
	if err != nil {
		t.Fatalf("create lesson service: %v", err)
	}
	input := CreateLessonInput{EnrollmentID: "enrollment-id", LessonDate: "2026-12-22", Language: "en"}
	if _, err := service.Create(context.Background(), "parent-token", input); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected non-teacher to be forbidden, got %v", err)
	}
	if repository.calls != 0 {
		t.Fatalf("repository called for non-teacher %d times", repository.calls)
	}

	teacherService, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}},
		repository,
	)
	if err != nil {
		t.Fatalf("create teacher lesson service: %v", err)
	}
	input.LessonDate = "not-a-date"
	if _, err := teacherService.Create(context.Background(), "teacher-token", input); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid date to be rejected, got %v", err)
	}
	if repository.calls != 0 {
		t.Fatalf("repository called for invalid lesson %d times", repository.calls)
	}
}

type fakeLessonRepository struct {
	err   error
	calls int
}

func (f *fakeLessonRepository) CreateLesson(_ context.Context, input models.NewLesson, _ models.User) (models.Lesson, error) {
	f.calls++
	if f.err != nil {
		return models.Lesson{}, f.err
	}
	return models.Lesson{
		ID: "lesson-id", EnrollmentID: input.EnrollmentID, LessonDate: input.LessonDate.Format("2006-01-02"),
		Language: input.Language, Status: "uploaded",
	}, nil
}
