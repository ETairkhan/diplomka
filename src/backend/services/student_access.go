package services

import (
	"context"
	"errors"
	"fmt"

	"knowledge-control/backend/models"
)

type CurrentUserProvider interface {
	Me(context.Context, string) (models.User, error)
}

type StudentAccessRepository interface {
	StudentForUser(context.Context, string, models.User) (models.StudentProfile, error)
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
