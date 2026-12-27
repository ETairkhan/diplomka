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

func TestCompleteLessonUploadIncludesCurrentSubjectMaterials(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TEST_DATABASE_URL to run the PostgreSQL lesson-material integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatalf("connect to test database: %v", err)
	}
	defer pool.Close()

	var organizationID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO organizations (name, type, report_publish_mode)
		VALUES ('Lesson materials test', 'other', 'immediate')
		RETURNING id::text
	`).Scan(&organizationID); err != nil {
		t.Fatalf("create test organization: %v", err)
	}

	var teacherID, studentID, subjectID, otherSubjectID, enrollmentID, lessonID string
	cleanup := func() {
		_, _ = pool.Exec(context.Background(), `
			DELETE FROM processing_events
			WHERE lesson_id IN (
				SELECT lesson.id FROM lessons AS lesson
				JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
				JOIN students AS student ON student.id = enrollment.student_id
				WHERE student.organization_id = $1
			) OR material_id IN (
				SELECT material.id FROM materials AS material
				JOIN subjects AS subject ON subject.id = material.subject_id
				WHERE subject.organization_id = $1
			)
		`, organizationID)
		_, _ = pool.Exec(context.Background(), `
			DELETE FROM audio_files
			WHERE lesson_id IN (
				SELECT lesson.id FROM lessons AS lesson
				JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
				JOIN students AS student ON student.id = enrollment.student_id
				WHERE student.organization_id = $1
			)
		`, organizationID)
		_, _ = pool.Exec(context.Background(), `
			DELETE FROM lessons WHERE enrollment_id IN (
				SELECT enrollment.id FROM enrollments AS enrollment
				JOIN students AS student ON student.id = enrollment.student_id
				WHERE student.organization_id = $1
			)
		`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM topics WHERE subject_id IN (SELECT id FROM subjects WHERE organization_id = $1)`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM materials WHERE subject_id IN (SELECT id FROM subjects WHERE organization_id = $1)`, organizationID)
		_, _ = pool.Exec(context.Background(), `
			DELETE FROM enrollments WHERE student_id IN (
				SELECT id FROM students WHERE organization_id = $1
			)
		`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM consents WHERE student_id IN (SELECT id FROM students WHERE organization_id = $1)`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM students WHERE organization_id = $1`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE organization_id = $1)`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM subjects WHERE organization_id = $1`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE organization_id = $1`, organizationID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM organizations WHERE id = $1`, organizationID)
	}
	defer cleanup()

	email := fmt.Sprintf("lesson-materials-%d@example.com", time.Now().UnixNano())
	if err := pool.QueryRow(ctx, `
		INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
		VALUES ($1, $2, 'unused-test-hash', 'Test Teacher', 'en')
		RETURNING id::text
	`, organizationID, email).Scan(&teacherID); err != nil {
		t.Fatalf("create teacher: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, 'teacher')`, teacherID); err != nil {
		t.Fatalf("assign teacher role: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO students (organization_id, full_name, birth_date)
		VALUES ($1, 'Test Student', DATE '2012-01-01')
		RETURNING id::text
	`, organizationID).Scan(&studentID); err != nil {
		t.Fatalf("create student: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO consents (student_id, type, text_version)
		VALUES ($1, 'processing', 'test-version')
	`, studentID); err != nil {
		t.Fatalf("create processing consent: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO subjects (organization_id, name) VALUES ($1, 'Math')
		RETURNING id::text
	`, organizationID).Scan(&subjectID); err != nil {
		t.Fatalf("create subject: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO subjects (organization_id, name) VALUES ($1, 'Science')
		RETURNING id::text
	`, organizationID).Scan(&otherSubjectID); err != nil {
		t.Fatalf("create other subject: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO enrollments (student_id, teacher_id, subject_id, teaching_language)
		VALUES ($1, $2, $3, 'en')
		RETURNING id::text
	`, studentID, teacherID, subjectID).Scan(&enrollmentID); err != nil {
		t.Fatalf("create enrollment: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO lessons (enrollment_id, lesson_date, language, status)
		VALUES ($1, CURRENT_DATE, 'en', 'uploaded')
		RETURNING id::text
	`, enrollmentID).Scan(&lessonID); err != nil {
		t.Fatalf("create lesson: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO audio_files (lesson_id, kind, object_key, duration_sec, file_name, content_type, size_bytes)
		VALUES ($1, 'original', 'lesson/original.mp4', 1, 'lesson.mp4', 'video/mp4', 1)
	`, lessonID); err != nil {
		t.Fatalf("create original audio: %v", err)
	}
	for _, material := range []struct {
		subjectID string
		fileName  string
		objectKey string
		status    string
	}{
		{subjectID, "Algebra.pdf", "math/algebra.pdf", "ready"},
		{subjectID, "Geometry.pdf", "math/geometry.pdf", "processing"},
		{subjectID, "Old.pdf", "math/old.pdf", "replaced"},
		{subjectID, "Failed.pdf", "math/failed.pdf", "failed"},
		{otherSubjectID, "Science.pdf", "science/notes.pdf", "ready"},
	} {
		if _, err := pool.Exec(ctx, `
			INSERT INTO materials (subject_id, file_name, object_key, size_bytes, status)
			VALUES ($1, $2, $3, 1, $4)
		`, material.subjectID, material.fileName, material.objectKey, material.status); err != nil {
			t.Fatalf("create %s material: %v", material.fileName, err)
		}
	}

	repository := &Postgres{pool: pool}
	data, shouldPublish, err := repository.CompleteLessonUpload(ctx, lessonID, models.User{
		ID: teacherID, OrganizationID: organizationID, Role: "teacher",
	})
	if err != nil {
		t.Fatalf("complete lesson upload: %v", err)
	}
	if !shouldPublish || len(data.Materials) != 2 {
		t.Fatalf("expected only current materials from the lesson subject, got shouldPublish=%t materials=%+v", shouldPublish, data.Materials)
	}
	if data.Materials[0].FileName != "Algebra.pdf" || data.Materials[0].ObjectKey != "math/algebra.pdf" ||
		data.Materials[1].FileName != "Geometry.pdf" || data.Materials[1].ObjectKey != "math/geometry.pdf" {
		t.Fatalf("unexpected lesson materials: %+v", data.Materials)
	}
}
