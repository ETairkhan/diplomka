package services

import (
	"context"
	"errors"
	"testing"

	"knowledge-control/backend/models"
)

func TestCreateStudentRequiresOrganizationAdministrator(t *testing.T) {
	admin := models.User{ID: "admin-id", OrganizationID: "org-id", Role: "org_admin"}
	teacher := models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}
	users := fakeCurrentUsers{byToken: map[string]models.User{
		"admin": admin, "teacher": teacher,
	}}
	repository := &fakeStudentAccessRepository{}
	service, err := NewStudentService(users, repository)
	if err != nil {
		t.Fatalf("create student service: %v", err)
	}

	student, err := service.CreateStudent(context.Background(), "admin", CreateStudentInput{
		FullName: "  Student Name  ", BirthDate: "2010-01-02",
	})
	if err != nil {
		t.Fatalf("create student: %v", err)
	}
	if student.ID != "new-student" || repository.created.OrganizationID != admin.OrganizationID ||
		repository.created.FullName != "Student Name" {
		t.Fatalf("unexpected created student: %+v; input: %+v", student, repository.created)
	}
	if _, err := service.CreateStudent(context.Background(), "teacher", CreateStudentInput{
		FullName: "Student", BirthDate: "2010-01-02",
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("teacher could create student: %v", err)
	}
	if _, err := service.CreateStudent(context.Background(), "admin", CreateStudentInput{
		FullName: "Student", BirthDate: "not-a-date",
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid birth date was accepted: %v", err)
	}
}

func TestListStudentsReturnsOnlyStudentsVisibleToRole(t *testing.T) {
	teacher := models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}
	parent := models.User{ID: "parent-id", OrganizationID: "org-id", Role: "parent"}
	student := models.User{ID: "student-id", OrganizationID: "org-id", Role: "student"}
	systemAdmin := models.User{ID: "system-admin-id", OrganizationID: "org-id", Role: "system_admin"}
	users := fakeCurrentUsers{byToken: map[string]models.User{
		"teacher": teacher, "parent": parent, "student": student, "system-admin": systemAdmin,
	}}
	repository := &fakeStudentAccessRepository{studentList: []models.StudentListItem{
		{ID: "assigned-student"},
	}}
	service, err := NewStudentService(users, repository)
	if err != nil {
		t.Fatalf("create student service: %v", err)
	}

	students, err := service.ListStudents(context.Background(), "teacher")
	if err != nil || len(students) != 1 || repository.listedUser.ID != teacher.ID {
		t.Fatalf("teacher student list: students=%+v user=%+v err=%v", students, repository.listedUser, err)
	}

	for _, test := range []struct {
		token string
		user  models.User
	}{
		{token: "parent", user: parent},
		{token: "student", user: student},
	} {
		students, err := service.ListStudents(context.Background(), test.token)
		if err != nil || len(students) != 1 || repository.listedUser.ID != test.user.ID {
			t.Fatalf("list for role %q: students=%+v user=%+v err=%v", test.user.Role, students, repository.listedUser, err)
		}
	}
	if _, err := service.ListStudents(context.Background(), "system-admin"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("unsupported role could list students: %v", err)
	}
	if repository.listedUser.ID != student.ID {
		t.Fatalf("repository called for unsupported role: %+v", repository.listedUser)
	}
}
