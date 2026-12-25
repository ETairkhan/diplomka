package services

import (
	"context"
	"errors"
	"testing"

	"knowledge-control/backend/models"
)

func TestStudentAccessIsScopedForStudentParentAndTeacher(t *testing.T) {
	tests := []struct {
		name      string
		role      string
		userID    string
		studentID string
		otherID   string
	}{
		{name: "student sees own profile", role: "student", userID: "student-user", studentID: "student-own", otherID: "student-other"},
		{name: "parent sees linked child", role: "parent", userID: "parent-user", studentID: "parent-child", otherID: "parent-other"},
		{name: "teacher sees assigned student", role: "teacher", userID: "teacher-user", studentID: "teacher-assigned", otherID: "teacher-other"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			actor := models.User{
				ID:             test.userID,
				OrganizationID: "organization-id",
				Role:           test.role,
				IsActive:       true,
			}
			users := fakeCurrentUsers{byToken: map[string]models.User{"valid-token": actor}}
			repository := fakeStudentAccessRepository{
				allowed: map[string]models.StudentProfile{
					test.userID + ":" + test.studentID: {
						ID: test.studentID, FullName: "Visible Student", BirthDate: "2010-01-01",
					},
				},
			}
			service, err := NewStudentService(users, &repository)
			if err != nil {
				t.Fatalf("create student service: %v", err)
			}

			student, err := service.GetStudent(context.Background(), "valid-token", test.studentID)
			if err != nil {
				t.Fatalf("get accessible profile: %v", err)
			}
			if student.ID != test.studentID {
				t.Fatalf("expected profile %q, got %q", test.studentID, student.ID)
			}

			if _, err := service.GetStudent(context.Background(), "valid-token", test.otherID); !errors.Is(err, models.ErrNotFound) {
				t.Fatalf("unrelated student profile was accessible: %v", err)
			}
		})
	}
}

func TestStudentAccessDeniesUnlistedRoles(t *testing.T) {
	users := fakeCurrentUsers{byToken: map[string]models.User{
		"admin-token": {ID: "admin-user", OrganizationID: "organization-id", Role: "org_admin", IsActive: true},
	}}
	repository := &fakeStudentAccessRepository{allowed: map[string]models.StudentProfile{
		"admin-user:student-id": {ID: "student-id", FullName: "Student", BirthDate: "2010-01-01"},
	}}
	service, err := NewStudentService(users, repository)
	if err != nil {
		t.Fatalf("create student service: %v", err)
	}
	if _, err := service.GetStudent(context.Background(), "admin-token", "student-id"); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("unlisted role accessed student profile: %v", err)
	}
	if repository.calls != 0 {
		t.Fatalf("repository queried for denied role %d times", repository.calls)
	}
}

type fakeCurrentUsers struct {
	byToken map[string]models.User
}

func (f fakeCurrentUsers) Me(_ context.Context, token string) (models.User, error) {
	user, ok := f.byToken[token]
	if !ok {
		return models.User{}, ErrUnauthorized
	}
	return user, nil
}

type fakeStudentAccessRepository struct {
	allowed     map[string]models.StudentProfile
	calls       int
	created     models.NewStudent
	studentList []models.StudentListItem
	listedUser  models.User
	err         error
}

func (f *fakeStudentAccessRepository) StudentForUser(_ context.Context, studentID string, user models.User) (models.StudentProfile, error) {
	f.calls++
	student, ok := f.allowed[user.ID+":"+studentID]
	if !ok {
		return models.StudentProfile{}, models.ErrNotFound
	}
	return student, nil
}

func (f *fakeStudentAccessRepository) CreateStudent(_ context.Context, input models.NewStudent) (models.StudentProfile, error) {
	f.created = input
	if f.err != nil {
		return models.StudentProfile{}, f.err
	}
	return models.StudentProfile{ID: "new-student", FullName: input.FullName, BirthDate: input.BirthDate.Format("2006-01-02")}, nil
}

func (f *fakeStudentAccessRepository) ListStudents(_ context.Context, user models.User) ([]models.StudentListItem, error) {
	f.listedUser = user
	return f.studentList, f.err
}
