package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"knowledge-control/backend/models"
)

func TestSecondChildIsLinkedToTheSameParent(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	repository, organizationID := example.repository, example.teacher.OrganizationID
	t.Cleanup(func() {
		_, _ = example.pool.Exec(context.Background(), `DELETE FROM invitations WHERE organization_id = $1`, organizationID)
	})
	first := example.value(ctx, t, `SELECT id::text FROM students WHERE organization_id = $1`, organizationID)
	second := example.value(ctx, t, `
		INSERT INTO students (organization_id, full_name, birth_date) VALUES ($1, 'Second', DATE '2014-01-01') RETURNING id::text
	`, organizationID)
	email := "parent-" + organizationID + "@example.test"
	invite := func(token, studentID string) {
		t.Helper()
		if _, err := repository.CreateInvitation(ctx, models.NewInvitation{
			OrganizationID: organizationID, Email: email, FullName: "Parent", Role: "parent", StudentID: studentID,
			TokenHash: token + organizationID, CreatedBy: example.teacher.ID, ExpiresAt: time.Now().Add(time.Hour),
		}); err != nil {
			t.Fatal(err)
		}
	}
	invite("first", first)
	info, err := repository.InvitationByToken(ctx, "first"+organizationID)
	if err != nil || info.AccountExists || info.OrganizationID != organizationID {
		t.Fatalf("first invitation = %+v, error = %v", info, err)
	}
	parent, err := repository.AcceptInvitation(ctx, models.AcceptInvitation{
		TokenHash: "first" + organizationID, PasswordHash: "hash", ReportLanguage: "ru",
	})
	if err != nil {
		t.Fatal(err)
	}
	invite("second", second)
	if info, err = repository.InvitationByToken(ctx, "second"+organizationID); err != nil || !info.AccountExists {
		t.Fatalf("second invitation = %+v, error = %v", info, err)
	}
	if err := repository.LinkInvitedParent(ctx, "second"+organizationID, example.teacher.ID); !errors.Is(err, models.ErrInvitationUnavailable) {
		t.Fatalf("another account used the invitation: %v", err)
	}
	if err := repository.LinkInvitedParent(ctx, "second"+organizationID, parent.ID); err != nil {
		t.Fatal(err)
	}
	if err := repository.LinkInvitedParent(ctx, "second"+organizationID, parent.ID); !errors.Is(err, models.ErrInvitationUnavailable) {
		t.Fatalf("the invitation was used twice: %v", err)
	}
	// An invitation for a child who is already linked is not an error.
	invite("again", second)
	if err := repository.LinkInvitedParent(ctx, "again"+organizationID, parent.ID); err != nil {
		t.Fatal(err)
	}
	students, err := repository.ListStudents(ctx, parent)
	if err != nil || len(students) != 2 {
		t.Fatalf("children = %+v, error = %v", students, err)
	}
}

func TestStudentGetsOnlyOwnRecording(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	example.exec(ctx, t, `INSERT INTO audio_files (lesson_id, kind, object_key, duration_sec) VALUES ($1, 'original', 'lessons/a.mp4', 0)`, exampleLessonID)
	student, other := example.newUser(ctx, t, "student", "en"), example.newUser(ctx, t, "student", "en")
	parent := example.newUser(ctx, t, "parent", "en")
	example.exec(ctx, t, `UPDATE students SET user_id = $1 WHERE organization_id = $2`, student.ID, student.OrganizationID)
	example.exec(ctx, t, `INSERT INTO parent_students (parent_id, student_id) SELECT $1, id FROM students WHERE user_id = $2`, parent.ID, student.ID)
	if key, err := example.repository.LessonAudioObjectKey(ctx, exampleLessonID, student); err != nil || key != "lessons/a.mp4" {
		t.Fatalf("recording = %q, error = %v", key, err)
	}
	for _, user := range []models.User{other, parent} {
		if _, err := example.repository.LessonAudioObjectKey(ctx, exampleLessonID, user); !errors.Is(err, models.ErrNotFound) {
			t.Fatalf("%s gets the recording: %v", user.Role, err)
		}
	}
	example.setConsent(ctx, t, false)
	if _, err := example.repository.LessonAudioObjectKey(ctx, exampleLessonID, student); !errors.Is(err, models.ErrConsentRequired) {
		t.Fatalf("recording without consent: %v", err)
	}
}
