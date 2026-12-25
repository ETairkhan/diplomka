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

func TestProfileAndOrganizationSettingsPersistence(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TEST_DATABASE_URL to run the PostgreSQL settings integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatalf("connect to test database: %v", err)
	}
	defer pool.Close()

	var organizationID, userID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO organizations (name, type, report_publish_mode)
		VALUES ('Settings test', 'other', 'immediate')
		RETURNING id::text
	`).Scan(&organizationID); err != nil {
		t.Fatalf("create test organization: %v", err)
	}
	defer func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID)
		_, _ = pool.Exec(context.Background(), `DELETE FROM organizations WHERE id = $1`, organizationID)
	}()

	if err := pool.QueryRow(ctx, `
		INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
		VALUES ($1, $2, 'unused-test-hash', 'Before', 'ru')
		RETURNING id::text
	`, organizationID, fmt.Sprintf("settings-%d@example.com", time.Now().UnixNano())).Scan(&userID); err != nil {
		t.Fatalf("create test user: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, 'teacher')`, userID); err != nil {
		t.Fatalf("assign test user role: %v", err)
	}

	repository := &Postgres{pool: pool}
	fullName := "After"
	updatedUser, err := repository.UpdateProfile(ctx, userID, &fullName, nil)
	if err != nil {
		t.Fatalf("update profile: %v", err)
	}
	if updatedUser.FullName != "After" || updatedUser.ReportLanguage != "ru" ||
		updatedUser.Email == "" || updatedUser.Role != "teacher" {
		t.Fatalf("unexpected updated profile: %+v", updatedUser)
	}
	reportLanguage := "en"
	updatedUser, err = repository.UpdateProfile(ctx, userID, nil, &reportLanguage)
	if err != nil {
		t.Fatalf("update report language: %v", err)
	}
	if updatedUser.FullName != "After" || updatedUser.ReportLanguage != "en" {
		t.Fatalf("partial profile update changed omitted fields: %+v", updatedUser)
	}

	settings, err := repository.OrganizationSettings(ctx, organizationID)
	if err != nil {
		t.Fatalf("read organization settings: %v", err)
	}
	if settings.StudentPauseSeconds != 5 {
		t.Fatalf("default student pause threshold = %v, want 5", settings.StudentPauseSeconds)
	}

	name := "Renamed school"
	settings, err = repository.UpdateOrganizationSettings(ctx, organizationID, models.OrganizationSettingsPatch{Name: &name})
	if err != nil {
		t.Fatalf("partially update organization settings: %v", err)
	}
	if settings.Name != name || settings.Type != "other" || settings.StudentPauseSeconds != 5 {
		t.Fatalf("partial update changed omitted settings: %+v", settings)
	}

	orgType := "language_school"
	pauseSeconds := 4.5
	settings, err = repository.UpdateOrganizationSettings(ctx, organizationID, models.OrganizationSettingsPatch{
		Type: &orgType, StudentPauseSeconds: &pauseSeconds,
	})
	if err != nil {
		t.Fatalf("update organization type and pause threshold: %v", err)
	}
	if settings.Name != name || settings.Type != orgType || settings.StudentPauseSeconds != pauseSeconds {
		t.Fatalf("unexpected organization settings after update: %+v", settings)
	}
}
