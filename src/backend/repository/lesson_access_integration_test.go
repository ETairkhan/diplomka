package repository

import (
	"context"
	"slices"
	"testing"
	"time"

	"knowledge-control/backend/models"
)

func TestListLessonsShowsOnlyOwnLessons(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	organizationID := example.teacher.OrganizationID

	newUser := func(role, name string) models.User {
		id := example.value(ctx, t, `
			INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
			VALUES ($1, $2, 'hash', $3, 'en') RETURNING id::text
		`, organizationID, name+"-"+organizationID+"@example.test", name)
		return models.User{ID: id, OrganizationID: organizationID, Role: role}
	}
	student, classmate := newUser("student", "student"), newUser("student", "classmate")
	parent, otherParent := newUser("parent", "parent"), newUser("parent", "other-parent")
	secondTeacher := newUser("teacher", "Second Teacher")

	studentID := example.value(ctx, t, `
		UPDATE students SET user_id = $2 WHERE organization_id = $1 RETURNING id::text
	`, organizationID, student.ID)
	classmateID := example.value(ctx, t, `
		INSERT INTO students (organization_id, user_id, full_name, birth_date)
		VALUES ($1, $2, 'Zarina Classmate', DATE '2012-01-01') RETURNING id::text
	`, organizationID, classmate.ID)
	if _, err := example.pool.Exec(ctx, `
		INSERT INTO parent_students (parent_id, student_id) VALUES ($1, $2)
	`, parent.ID, studentID); err != nil {
		t.Fatal(err)
	}

	addLesson := func(studentID string, teacher models.User, daysAgo int, ended bool) string {
		return example.value(ctx, t, `
			WITH enrollment AS (
				INSERT INTO enrollments (student_id, teacher_id, subject_id, teaching_language, started_at, ended_at)
				SELECT $1, $2, id, 'ru', now() - interval '1 year', CASE WHEN $5 THEN now() END
				FROM subjects WHERE organization_id = $3 RETURNING id
			)
			INSERT INTO lessons (enrollment_id, lesson_date, language, status)
			SELECT id, CURRENT_DATE - $4::int, 'ru', 'completed' FROM enrollment RETURNING id::text
		`, studentID, teacher.ID, organizationID, daysAgo, ended)
	}
	// The history of the student stays visible after the enrollment has ended.
	oldLesson := addLesson(studentID, secondTeacher, 30, true)
	classmateLesson := addLesson(classmateID, secondTeacher, 1, false)

	foreign := student
	foreign.OrganizationID = "00000000-0000-4000-8000-000000000001"
	wrongRole := student
	wrongRole.Role = "org_admin"
	for _, test := range []struct {
		name   string
		user   models.User
		status string
		want   []string
	}{
		{"student", student, "", []string{exampleLessonID, oldLesson}},
		{"student with a status", student, "completed", []string{oldLesson}},
		{"classmate", classmate, "", []string{classmateLesson}},
		{"parent", parent, "", []string{exampleLessonID, oldLesson}},
		{"parent without children", otherParent, "", nil},
		{"teacher", example.teacher, "", []string{exampleLessonID}},
		{"second teacher", secondTeacher, "", []string{classmateLesson, oldLesson}},
		{"another organization", foreign, "", nil},
		{"another role", wrongRole, "", nil},
	} {
		lessons, err := example.repository.ListLessons(ctx, test.user, test.status)
		if err != nil {
			t.Fatalf("%s: %v", test.name, err)
		}
		var ids []string
		for _, lesson := range lessons {
			ids = append(ids, lesson.ID)
		}
		if !slices.Equal(ids, test.want) {
			t.Errorf("%s sees %v, want %v", test.name, ids, test.want)
		}
	}

	students, err := example.repository.ListStudents(ctx, parent)
	if err != nil {
		t.Fatal(err)
	}
	if len(students) != 1 || len(students[0].Subjects) != 1 || students[0].Subjects[0].TeacherName != "Aliya Nurlanova" {
		t.Errorf("unexpected students of the parent: %+v", students)
	}
}
