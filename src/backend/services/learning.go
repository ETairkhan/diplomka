package services

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"knowledge-control/backend/models"
)

type LearningRepository interface {
	CreateSubject(context.Context, models.NewSubject) (models.Subject, error)
	ListSubjects(context.Context, string) ([]models.Subject, error)
	CreateEnrollment(context.Context, models.NewEnrollment, string) (models.Enrollment, error)
}

type CreateSubjectInput struct {
	Name string `json:"name"`
}

type CreateEnrollmentInput struct {
	StudentID        string `json:"student_id"`
	TeacherID        string `json:"teacher_id"`
	SubjectID        string `json:"subject_id"`
	TeachingLanguage string `json:"teaching_language"`
}

type LearningService struct {
	users      CurrentUserProvider
	repository LearningRepository
}

func NewLearningService(users CurrentUserProvider, repository LearningRepository) (*LearningService, error) {
	if users == nil || repository == nil {
		return nil, errors.New("learning structure dependencies are required")
	}
	return &LearningService{users: users, repository: repository}, nil
}

func (s *LearningService) CreateSubject(ctx context.Context, accessToken string, input CreateSubjectInput) (models.Subject, error) {
	user, err := s.organizationAdmin(ctx, accessToken)
	if err != nil {
		return models.Subject{}, err
	}
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" {
		return models.Subject{}, ErrInvalidInput
	}
	subject, err := s.repository.CreateSubject(ctx, models.NewSubject{
		OrganizationID: user.OrganizationID,
		Name:           input.Name,
	})
	if errors.Is(err, models.ErrSubjectAlreadyExists) {
		return models.Subject{}, models.ErrSubjectAlreadyExists
	}
	if err != nil {
		return models.Subject{}, fmt.Errorf("%w: create subject: %v", ErrAuthDependency, err)
	}
	return subject, nil
}

func (s *LearningService) ListSubjects(ctx context.Context, accessToken string) ([]models.Subject, error) {
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	if user.Role != "org_admin" && user.Role != "teacher" {
		return nil, ErrForbidden
	}
	subjects, err := s.repository.ListSubjects(ctx, user.OrganizationID)
	if err != nil {
		return nil, fmt.Errorf("%w: list organization subjects: %v", ErrAuthDependency, err)
	}
	if subjects == nil {
		return []models.Subject{}, nil
	}
	return subjects, nil
}

func (s *LearningService) CreateEnrollment(ctx context.Context, accessToken string, input CreateEnrollmentInput) (models.Enrollment, error) {
	user, err := s.organizationAdmin(ctx, accessToken)
	if err != nil {
		return models.Enrollment{}, err
	}
	input.StudentID = strings.TrimSpace(input.StudentID)
	input.TeacherID = strings.TrimSpace(input.TeacherID)
	input.SubjectID = strings.TrimSpace(input.SubjectID)
	input.TeachingLanguage = strings.TrimSpace(input.TeachingLanguage)
	if input.StudentID == "" || input.TeacherID == "" || input.SubjectID == "" ||
		(input.TeachingLanguage != "en" && input.TeachingLanguage != "ru") {
		return models.Enrollment{}, ErrInvalidInput
	}
	enrollment, err := s.repository.CreateEnrollment(ctx, models.NewEnrollment{
		StudentID:        input.StudentID,
		TeacherID:        input.TeacherID,
		SubjectID:        input.SubjectID,
		TeachingLanguage: input.TeachingLanguage,
	}, user.OrganizationID)
	if errors.Is(err, models.ErrNotFound) {
		return models.Enrollment{}, models.ErrNotFound
	}
	if err != nil {
		return models.Enrollment{}, fmt.Errorf("%w: create student enrollment: %v", ErrAuthDependency, err)
	}
	return enrollment, nil
}

func (s *LearningService) organizationAdmin(ctx context.Context, accessToken string) (models.User, error) {
	if accessToken == "" {
		return models.User{}, ErrUnauthorized
	}
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if user.Role != "org_admin" {
		return models.User{}, ErrForbidden
	}
	return user, nil
}
