package services

import (
	"context"
	"errors"
	"strings"
	"time"

	"knowledge-control/backend/models"
)

type CreateLessonInput struct {
	EnrollmentID string `json:"enrollment_id"`
	LessonDate   string `json:"lesson_date"`
	Language     string `json:"language"`
}

type LessonRepository interface {
	CreateLesson(context.Context, models.NewLesson, models.User) (models.Lesson, error)
}

type LessonService struct {
	users   CurrentUserProvider
	lessons LessonRepository
}

func NewLessonService(users CurrentUserProvider, lessons LessonRepository) (*LessonService, error) {
	if users == nil || lessons == nil {
		return nil, errors.New("lesson dependencies are required")
	}
	return &LessonService{users: users, lessons: lessons}, nil
}

func (s *LessonService) Create(ctx context.Context, accessToken string, input CreateLessonInput) (models.Lesson, error) {
	if accessToken == "" {
		return models.Lesson{}, ErrUnauthorized
	}
	teacher, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.Lesson{}, err
	}
	if teacher.Role != "teacher" {
		return models.Lesson{}, ErrForbidden
	}

	input.EnrollmentID = strings.TrimSpace(input.EnrollmentID)
	input.LessonDate = strings.TrimSpace(input.LessonDate)
	input.Language = strings.TrimSpace(input.Language)
	if input.EnrollmentID == "" {
		return models.Lesson{}, ErrInvalidInput
	}
	lessonDate, err := time.Parse("2006-01-02", input.LessonDate)
	if err != nil {
		return models.Lesson{}, ErrInvalidInput
	}
	if input.Language != "en" && input.Language != "ru" && input.Language != "mixed" {
		return models.Lesson{}, ErrInvalidInput
	}

	lesson, err := s.lessons.CreateLesson(ctx, models.NewLesson{
		EnrollmentID: input.EnrollmentID,
		LessonDate:   lessonDate,
		Language:     input.Language,
	}, teacher)
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentRequired) {
		return models.Lesson{}, err
	}
	if err != nil {
		return models.Lesson{}, errors.Join(ErrAuthDependency, err)
	}
	return lesson, nil
}
