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

func TestListStudentsAllowsOnlyOrganizationAdminAndTeacher(t *testing.T) {
	teacher := models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}
	parent := models.User{ID: "parent-id", OrganizationID: "org-id", Role: "parent"}
	users := fakeCurrentUsers{byToken: map[string]models.User{"teacher": teacher, "parent": parent}}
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
	if _, err := service.ListStudents(context.Background(), "parent"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("parent could list organization students: %v", err)
	}
	if repository.listedUser.ID != teacher.ID {
		t.Fatalf("repository called for forbidden role: %+v", repository.listedUser)
	}
}
