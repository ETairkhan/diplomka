package repository

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"knowledge-control/backend/models"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestListStudentsReturnsOnlyRowsAuthorizedForParentAndStudent(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TEST_DATABASE_URL to run the PostgreSQL student-list integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatalf("connect to test database: %v", err)
	}
	defer pool.Close()

	var organizationID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO organizations (name, type, report_publish_mode)
		VALUES ('Student list test', 'other', 'immediate')
		RETURNING id::text
	`).Scan(&organizationID); err != nil {
		t.Fatalf("create test organization: %v", err)
	}
	defer func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM students WHERE organization_id = $1`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE organization_id = $1`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM organizations WHERE id = $1`, organizationID)
	}()

	newUser := func(role, label string) string {
		t.Helper()
		var userID string
		email := fmt.Sprintf("student-list-%s-%d@example.com", label, time.Now().UnixNano())
		if err := pool.QueryRow(ctx, `
			INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
			VALUES ($1, $2, 'unused-test-hash', $3, 'ru')
			RETURNING id::text
		`, organizationID, email, label).Scan(&userID); err != nil {
			t.Fatalf("create %s user: %v", label, err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)`, userID, role); err != nil {
			t.Fatalf("assign %s role: %v", label, err)
		}
		return userID
	}
	parentID := newUser("parent", "parent")
	studentUserID := newUser("student", "student")

	newStudent := func(fullName string, linkedUserID *string) string {
		t.Helper()
		var studentID string
		if err := pool.QueryRow(ctx, `
			INSERT INTO students (organization_id, user_id, full_name, birth_date)
			VALUES ($1, $2, $3, DATE '2012-01-01')
			RETURNING id::text
		`, organizationID, linkedUserID, fullName).Scan(&studentID); err != nil {
			t.Fatalf("create %s student: %v", fullName, err)
		}
		return studentID
	}
	linkedChildID := newStudent("Linked child", nil)
	unrelatedID := newStudent("Unrelated student", nil)
	ownStudentID := newStudent("Own profile", &studentUserID)
	if _, err := pool.Exec(ctx, `
		INSERT INTO parent_students (parent_id, student_id) VALUES ($1, $2)
	`, parentID, linkedChildID); err != nil {
		t.Fatalf("link child to parent: %v", err)
	}

	repository := &Postgres{pool: pool}
	parentStudents, err := repository.ListStudents(ctx, models.User{
		ID: parentID, OrganizationID: organizationID, Role: "parent",
	})
	if err != nil {
		t.Fatalf("list parent students: %v", err)
	}
	if len(parentStudents) != 1 || parentStudents[0].ID != linkedChildID {
		t.Fatalf("parent received students outside parent_students link: %+v", parentStudents)
	}

	ownStudents, err := repository.ListStudents(ctx, models.User{
		ID: studentUserID, OrganizationID: organizationID, Role: "student",
	})
	if err != nil {
		t.Fatalf("list student profile: %v", err)
	}
	if len(ownStudents) != 1 || ownStudents[0].ID != ownStudentID || ownStudents[0].ID == unrelatedID {
		t.Fatalf("student received records other than own: %+v", ownStudents)
	}
}
