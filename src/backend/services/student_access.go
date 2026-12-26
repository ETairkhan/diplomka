package services

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"knowledge-control/backend/models"
)

type CurrentUserProvider interface {
	Me(context.Context, string) (models.User, error)
}

type StudentAccessRepository interface {
	StudentForUser(context.Context, string, models.User) (models.StudentProfile, error)
	CreateStudent(context.Context, models.NewStudent) (models.StudentProfile, error)
	ListStudents(context.Context, models.User) ([]models.StudentListItem, error)
}

type CreateStudentInput struct {
	FullName  string `json:"full_name"`
	BirthDate string `json:"birth_date"`
}

type StudentService struct {
	users    CurrentUserProvider
	students StudentAccessRepository
}

func NewStudentService(users CurrentUserProvider, students StudentAccessRepository) (*StudentService, error) {
	if users == nil || students == nil {
		return nil, errors.New("student access dependencies are required")
	}
	return &StudentService{users: users, students: students}, nil
}

func (s *StudentService) CreateStudent(ctx context.Context, accessToken string, input CreateStudentInput) (models.StudentProfile, error) {
	if accessToken == "" {
		return models.StudentProfile{}, ErrUnauthorized
	}
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.StudentProfile{}, err
	}
	if user.Role != "org_admin" {
		return models.StudentProfile{}, ErrForbidden
	}

	input.FullName = strings.TrimSpace(input.FullName)
	input.BirthDate = strings.TrimSpace(input.BirthDate)
	birthDate, err := time.Parse("2006-01-02", input.BirthDate)
	now := time.Now()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if input.FullName == "" || len(input.FullName) > 200 || err != nil ||
		birthDate.After(today) {
		return models.StudentProfile{}, ErrInvalidInput
	}
	student, err := s.students.CreateStudent(ctx, models.NewStudent{
		OrganizationID: user.OrganizationID,
		FullName:       input.FullName,
		BirthDate:      birthDate,
	})
	if err != nil {
		return models.StudentProfile{}, fmt.Errorf("%w: create student: %v", ErrAuthDependency, err)
	}
	return student, nil
}

func (s *StudentService) ListStudents(ctx context.Context, accessToken string) ([]models.StudentListItem, error) {
	if accessToken == "" {
		return nil, ErrUnauthorized
	}
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	if user.Role != "org_admin" && user.Role != "teacher" && user.Role != "parent" && user.Role != "student" {
		return nil, ErrForbidden
	}
	students, err := s.students.ListStudents(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("%w: list students: %v", ErrAuthDependency, err)
	}
	if students == nil {
		return []models.StudentListItem{}, nil
	}
	return students, nil
}

func (s *StudentService) GetStudent(ctx context.Context, accessToken, studentID string) (models.StudentProfile, error) {
	if accessToken == "" {
		return models.StudentProfile{}, ErrUnauthorized
	}
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.StudentProfile{}, err
	}
	if user.Role != "student" && user.Role != "parent" && user.Role != "teacher" {
		return models.StudentProfile{}, models.ErrNotFound
	}
	student, err := s.students.StudentForUser(ctx, studentID, user)
	if err != nil {
		if errors.Is(err, models.ErrNotFound) {
			return models.StudentProfile{}, models.ErrNotFound
		}
		return models.StudentProfile{}, fmt.Errorf("%w: load authorized student: %v", ErrAuthDependency, err)
	}
	return student, nil
}
