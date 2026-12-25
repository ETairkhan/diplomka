package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"knowledge-control/backend/config"
	"knowledge-control/backend/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Postgres struct {
	pool *pgxpool.Pool
}

func OpenPostgres(ctx context.Context, cfg config.Config) (*Postgres, error) {
	poolConfig, err := pgxpool.ParseConfig(cfg.DatabaseURL())
	if err != nil {
		return nil, fmt.Errorf("parse PostgreSQL connection configuration: %w", err)
	}

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create PostgreSQL connection pool: %w", err)
	}

	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("connect to PostgreSQL: %w", err)
	}

	return &Postgres{pool: pool}, nil
}

func (p *Postgres) Ping(ctx context.Context) error {
	if err := p.pool.Ping(ctx); err != nil {
		return fmt.Errorf("ping PostgreSQL: %w", err)
	}
	return nil
}

func (p *Postgres) CreateOrganizationUser(ctx context.Context, input models.NewOrganizationUser) (models.User, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.User{}, fmt.Errorf("begin organization registration: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var user models.User
	err = tx.QueryRow(ctx, `
		INSERT INTO organizations (name, type, report_publish_mode)
		VALUES ($1, 'tutoring_center', 'teacher_approval')
		RETURNING id::text
	`, input.OrganizationName).Scan(&user.OrganizationID)
	if err != nil {
		return models.User{}, fmt.Errorf("create organization: %w", err)
	}

	err = tx.QueryRow(ctx, `
		INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id::text
	`, user.OrganizationID, input.Email, input.PasswordHash, input.FullName, input.ReportLanguage).Scan(&user.ID)
	if err != nil {
		if isUniqueEmailError(err) {
			return models.User{}, models.ErrEmailAlreadyUsed
		}
		return models.User{}, fmt.Errorf("create organization owner: %w", err)
	}

	if _, err := tx.Exec(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, 'org_admin')`, user.ID); err != nil {
		return models.User{}, fmt.Errorf("assign organization administrator role: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		if isUniqueEmailError(err) {
			return models.User{}, models.ErrEmailAlreadyUsed
		}
		return models.User{}, fmt.Errorf("commit organization registration: %w", err)
	}

	user.Email = input.Email
	user.FullName = input.FullName
	user.ReportLanguage = input.ReportLanguage
	user.Role = "org_admin"
	user.IsActive = true
	return user, nil
}

func (p *Postgres) UserByEmail(ctx context.Context, email string) (models.User, error) {
	user, err := scanUser(p.pool.QueryRow(ctx, authUserQuery+` WHERE lower(u.email) = lower($1)`, email))
	if errors.Is(err, pgx.ErrNoRows) {
		return models.User{}, models.ErrNotFound
	}
	if err != nil {
		return models.User{}, fmt.Errorf("find user by email: %w", err)
	}
	return user, nil
}

func (p *Postgres) UserByID(ctx context.Context, id string) (models.User, error) {
	user, err := scanUser(p.pool.QueryRow(ctx, authUserQuery+` WHERE u.id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return models.User{}, models.ErrNotFound
	}
	if err != nil {
		return models.User{}, fmt.Errorf("find user by ID: %w", err)
	}
	return user, nil
}

func (p *Postgres) CreateInvitation(ctx context.Context, input models.NewInvitation) (string, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return "", fmt.Errorf("begin invitation creation: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	if input.StudentID != "" {
		var studentName string
		var userID *string
		err := tx.QueryRow(ctx, `
			SELECT full_name, user_id::text
			FROM students
			WHERE id = $1 AND organization_id = $2
			FOR UPDATE
		`, input.StudentID, input.OrganizationID).Scan(&studentName, &userID)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && input.Role == "student" && userID != nil) {
			return "", models.ErrStudentUnavailable
		}
		if err != nil {
			return "", fmt.Errorf("find invited student: %w", err)
		}
		if input.Role == "student" {
			input.FullName = studentName
		}
	} else if input.Role == "student" {
		return "", models.ErrStudentUnavailable
	}

	var invitationID string
	err = tx.QueryRow(ctx, `
		INSERT INTO invitations (
			organization_id, "for", student_id, token_hash, expires_at,
			created_by, email, full_name
		)
		VALUES ($1, $2, NULLIF($3, '')::uuid, $4, $5, $6, $7, $8)
		RETURNING id::text
	`, input.OrganizationID, input.Role, input.StudentID, input.TokenHash,
		input.ExpiresAt, input.CreatedBy, input.Email, input.FullName).Scan(&invitationID)
	if err != nil {
		return "", fmt.Errorf("insert invitation: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return "", fmt.Errorf("commit invitation creation: %w", err)
	}
	return invitationID, nil
}

func (p *Postgres) ListTeam(ctx context.Context, organizationID string) ([]models.TeamMember, error) {
	rows, err := p.pool.Query(ctx, `
		SELECT u.id::text, u.email, u.full_name, r.role::text,
		       CASE WHEN u.is_active THEN 'active' ELSE 'inactive' END
		FROM users AS u
		JOIN user_roles AS r ON r.user_id = u.id
		WHERE u.organization_id = $1
		ORDER BY r.role, u.full_name, u.id
	`, organizationID)
	if err != nil {
		return nil, fmt.Errorf("list organization team: %w", err)
	}
	defer rows.Close()

	members := make([]models.TeamMember, 0)
	for rows.Next() {
		var member models.TeamMember
		if err := rows.Scan(&member.ID, &member.Email, &member.FullName, &member.Role, &member.Status); err != nil {
			return nil, fmt.Errorf("scan organization team member: %w", err)
		}
		members = append(members, member)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate organization team: %w", err)
	}
	return members, nil
}

func (p *Postgres) ListInvitations(ctx context.Context, organizationID string) ([]models.InvitationSummary, error) {
	rows, err := p.pool.Query(ctx, `
		SELECT i.id::text, COALESCE(i.email, ''), COALESCE(i.full_name, ''),
		       i."for"::text, i.student_id::text, student.full_name,
		       CASE
		         WHEN i.accepted_by IS NOT NULL THEN 'accepted'
		         WHEN i.expires_at <= now() THEN 'expired'
		         ELSE 'pending'
		       END,
		       i.expires_at
		FROM invitations AS i
		LEFT JOIN students AS student ON student.id = i.student_id
		WHERE i.organization_id = $1
		  AND i.email IS NOT NULL
		  AND i.full_name IS NOT NULL
		ORDER BY i.expires_at DESC, i.id
	`, organizationID)
	if err != nil {
		return nil, fmt.Errorf("list organization invitations: %w", err)
	}
	defer rows.Close()

	invitations := make([]models.InvitationSummary, 0)
	for rows.Next() {
		var invitation models.InvitationSummary
		if err := rows.Scan(
			&invitation.ID,
			&invitation.Email,
			&invitation.FullName,
			&invitation.Role,
			&invitation.StudentID,
			&invitation.StudentName,
			&invitation.Status,
			&invitation.ExpiresAt,
		); err != nil {
			return nil, fmt.Errorf("scan organization invitation: %w", err)
		}
		invitations = append(invitations, invitation)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate organization invitations: %w", err)
	}
	return invitations, nil
}

func (p *Postgres) ResendInvitation(ctx context.Context, invitationID, organizationID, tokenHash string, expiresAt time.Time) error {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin invitation resend: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var accepted bool
	err = tx.QueryRow(ctx, `
		SELECT accepted_by IS NOT NULL
		FROM invitations
		WHERE id = $1 AND organization_id = $2
		  AND email IS NOT NULL AND full_name IS NOT NULL
		FOR UPDATE
	`, invitationID, organizationID).Scan(&accepted)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("find invitation to resend: %w", err)
	}
	if accepted {
		return models.ErrInvitationNotResendable
	}
	if _, err := tx.Exec(ctx, `
		UPDATE invitations
		SET token_hash = $1, expires_at = $2
		WHERE id = $3 AND organization_id = $4 AND accepted_by IS NULL
	`, tokenHash, expiresAt, invitationID, organizationID); err != nil {
		return fmt.Errorf("refresh invitation token: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit invitation resend: %w", err)
	}
	return nil
}

func (p *Postgres) InvitationByToken(ctx context.Context, tokenHash string) (models.InvitationInfo, error) {
	var invitation models.InvitationInfo
	var studentName *string
	err := p.pool.QueryRow(ctx, `
		SELECT i.email, i."for"::text, o.name, creator.full_name, student.full_name
		FROM invitations AS i
		JOIN organizations AS o ON o.id = i.organization_id
		JOIN users AS creator ON creator.id = i.created_by
		LEFT JOIN students AS student ON student.id = i.student_id
		WHERE i.token_hash = $1
		  AND i.accepted_by IS NULL
		  AND i.expires_at > now()
		  AND i.email IS NOT NULL
		  AND i.full_name IS NOT NULL
	`, tokenHash).Scan(
		&invitation.Email,
		&invitation.Role,
		&invitation.Organization,
		&invitation.InviterName,
		&studentName,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.InvitationInfo{}, models.ErrInvitationUnavailable
	}
	if err != nil {
		return models.InvitationInfo{}, fmt.Errorf("find invitation: %w", err)
	}
	invitation.StudentName = studentName
	return invitation, nil
}

func (p *Postgres) AcceptInvitation(ctx context.Context, input models.AcceptInvitation) (models.User, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.User{}, fmt.Errorf("begin invitation acceptance: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var invitation struct {
		OrganizationID string
		Email          string
		FullName       string
		Role           string
		StudentID      *string
	}
	err = tx.QueryRow(ctx, `
		SELECT organization_id::text, email, full_name, "for"::text, student_id::text
		FROM invitations
		WHERE token_hash = $1
		  AND accepted_by IS NULL
		  AND expires_at > now()
		  AND email IS NOT NULL
		  AND full_name IS NOT NULL
		FOR UPDATE
	`, input.TokenHash).Scan(
		&invitation.OrganizationID,
		&invitation.Email,
		&invitation.FullName,
		&invitation.Role,
		&invitation.StudentID,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.User{}, models.ErrInvitationUnavailable
	}
	if err != nil {
		return models.User{}, fmt.Errorf("lock invitation: %w", err)
	}

	var user models.User
	err = tx.QueryRow(ctx, `
		INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id::text
	`, invitation.OrganizationID, invitation.Email, input.PasswordHash,
		invitation.FullName, input.ReportLanguage).Scan(&user.ID)
	if err != nil {
		if isUniqueEmailError(err) {
			return models.User{}, models.ErrEmailAlreadyUsed
		}
		return models.User{}, fmt.Errorf("create invited user: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)`, user.ID, invitation.Role); err != nil {
		return models.User{}, fmt.Errorf("assign invited user role: %w", err)
	}

	if invitation.StudentID != nil {
		switch invitation.Role {
		case "student":
			result, err := tx.Exec(ctx, `
				UPDATE students SET user_id = $1
				WHERE id = $2 AND organization_id = $3 AND user_id IS NULL
			`, user.ID, *invitation.StudentID, invitation.OrganizationID)
			if err != nil {
				return models.User{}, fmt.Errorf("link student account: %w", err)
			}
			if result.RowsAffected() != 1 {
				return models.User{}, models.ErrInvitationUnavailable
			}
		case "parent":
			if _, err := tx.Exec(ctx, `
				INSERT INTO parent_students (parent_id, student_id)
				VALUES ($1, $2)
			`, user.ID, *invitation.StudentID); err != nil {
				return models.User{}, fmt.Errorf("link parent and student: %w", err)
			}
		}
	}

	if _, err := tx.Exec(ctx, `UPDATE invitations SET accepted_by = $1 WHERE token_hash = $2`, user.ID, input.TokenHash); err != nil {
		return models.User{}, fmt.Errorf("mark invitation as accepted: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.User{}, fmt.Errorf("commit invitation acceptance: %w", err)
	}

	user.OrganizationID = invitation.OrganizationID
	user.Email = invitation.Email
	user.FullName = invitation.FullName
	user.ReportLanguage = input.ReportLanguage
	user.Role = invitation.Role
	user.IsActive = true
	return user, nil
}

func (p *Postgres) CreateStudent(ctx context.Context, input models.NewStudent) (models.StudentProfile, error) {
	var student models.StudentProfile
	err := p.pool.QueryRow(ctx, `
		INSERT INTO students (organization_id, full_name, birth_date)
		VALUES ($1, $2, $3)
		RETURNING id::text, full_name, birth_date::text
	`, input.OrganizationID, input.FullName, input.BirthDate).Scan(
		&student.ID,
		&student.FullName,
		&student.BirthDate,
	)
	if err != nil {
		return models.StudentProfile{}, fmt.Errorf("create student profile: %w", err)
	}
	return student, nil
}

func (p *Postgres) CreateSubject(ctx context.Context, input models.NewSubject) (models.Subject, error) {
	var subject models.Subject
	err := p.pool.QueryRow(ctx, `
		INSERT INTO subjects (organization_id, name)
		VALUES ($1, $2)
		RETURNING id::text, organization_id::text, name, created_at
	`, input.OrganizationID, input.Name).Scan(
		&subject.ID,
		&subject.OrganizationID,
		&subject.Name,
		&subject.CreatedAt,
	)
	if err != nil {
		var postgresError *pgconn.PgError
		if errors.As(err, &postgresError) &&
			postgresError.Code == "23505" && postgresError.ConstraintName == "subjects_organization_name_key" {
			return models.Subject{}, models.ErrSubjectAlreadyExists
		}
		return models.Subject{}, fmt.Errorf("create organization subject: %w", err)
	}
	return subject, nil
}

func (p *Postgres) ListSubjects(ctx context.Context, organizationID string) ([]models.Subject, error) {
	rows, err := p.pool.Query(ctx, `
		SELECT id::text, organization_id::text, name, created_at
		FROM subjects
		WHERE organization_id = $1
		ORDER BY name, id
	`, organizationID)
	if err != nil {
		return nil, fmt.Errorf("list organization subjects: %w", err)
	}
	defer rows.Close()

	subjects := make([]models.Subject, 0)
	for rows.Next() {
		var subject models.Subject
		if err := rows.Scan(&subject.ID, &subject.OrganizationID, &subject.Name, &subject.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan organization subject: %w", err)
		}
		subjects = append(subjects, subject)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate organization subjects: %w", err)
	}
	return subjects, nil
}

func (p *Postgres) CreateEnrollment(ctx context.Context, input models.NewEnrollment, organizationID string) (models.Enrollment, error) {
	var enrollment models.Enrollment
	err := p.pool.QueryRow(ctx, `
		INSERT INTO enrollments (student_id, teacher_id, subject_id, teaching_language)
		SELECT student.id, teacher.id, subject.id, $4::lang_code
		FROM students AS student
		JOIN users AS teacher
		  ON teacher.id = $2 AND teacher.organization_id = student.organization_id AND teacher.is_active
		JOIN user_roles AS teacher_role
		  ON teacher_role.user_id = teacher.id AND teacher_role.role = 'teacher'
		JOIN subjects AS subject
		  ON subject.id = $3 AND subject.organization_id = student.organization_id
		WHERE student.id = $1 AND student.organization_id = $5
		RETURNING id::text, student_id::text, teacher_id::text,
		          subject_id::text, teaching_language::text, started_at
	`, input.StudentID, input.TeacherID, input.SubjectID, input.TeachingLanguage, organizationID).Scan(
		&enrollment.ID,
		&enrollment.StudentID,
		&enrollment.TeacherID,
		&enrollment.SubjectID,
		&enrollment.TeachingLanguage,
		&enrollment.StartedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Enrollment{}, models.ErrNotFound
	}
	if err != nil {
		return models.Enrollment{}, fmt.Errorf("create organization student enrollment: %w", err)
	}
	return enrollment, nil
}

func (p *Postgres) SubjectInOrganization(ctx context.Context, subjectID, organizationID string) error {
	var exists bool
	err := p.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM subjects
			WHERE id = $1 AND organization_id = $2
		)
	`, subjectID, organizationID).Scan(&exists)
	if isInvalidUUID(err) || err == nil && !exists {
		return models.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check subject organization: %w", err)
	}
	return nil
}

func (p *Postgres) MaterialByID(ctx context.Context, materialID, organizationID string) (models.Material, error) {
	material, err := scanMaterial(p.pool.QueryRow(ctx, `
		SELECT m.id::text, m.subject_id::text, m.uploaded_by::text, m.file_name,
		       m.object_key, m.size_bytes, m.status::text, m.replaced_by_id::text, m.created_at
		FROM materials AS m
		JOIN subjects AS subject ON subject.id = m.subject_id
		WHERE m.id = $1 AND subject.organization_id = $2
	`, materialID, organizationID))
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Material{}, models.ErrNotFound
	}
	if err != nil {
		return models.Material{}, fmt.Errorf("find organization material: %w", err)
	}
	return material, nil
}

func (p *Postgres) SaveMaterial(ctx context.Context, input models.NewMaterial, organizationID, replaceID string) (models.Material, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.Material{}, fmt.Errorf("begin material save: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	if replaceID != "" {
		var oldSubjectID string
		var oldStatus string
		err := tx.QueryRow(ctx, `
			SELECT material.subject_id::text, material.status::text
			FROM materials AS material
			JOIN subjects AS subject ON subject.id = material.subject_id
			WHERE material.id = $1 AND subject.organization_id = $2
			FOR UPDATE OF material
		`, replaceID, organizationID).Scan(&oldSubjectID, &oldStatus)
		if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) || err == nil && oldSubjectID != input.SubjectID {
			return models.Material{}, models.ErrNotFound
		}
		if err != nil {
			return models.Material{}, fmt.Errorf("lock material for replacement: %w", err)
		}
		if oldStatus == "replaced" {
			return models.Material{}, models.ErrNotFound
		}
	}

	material, err := scanMaterial(tx.QueryRow(ctx, `
		INSERT INTO materials (subject_id, uploaded_by, file_name, object_key, size_bytes, status)
		SELECT subject.id, $3, $4, $5, $6, 'processing'
		FROM subjects AS subject
		WHERE subject.id = $1 AND subject.organization_id = $2
		RETURNING id::text, subject_id::text, uploaded_by::text, file_name,
		          object_key, size_bytes, status::text, replaced_by_id::text, created_at
	`, input.SubjectID, organizationID, input.UploadedBy, input.FileName, input.ObjectKey, input.SizeBytes))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
			return models.Material{}, models.ErrNotFound
		}
		return models.Material{}, fmt.Errorf("insert material metadata: %w", err)
	}

	if replaceID != "" {
		command, err := tx.Exec(ctx, `
			UPDATE materials
			SET status = 'replaced', replaced_by_id = $1
			WHERE id = $2
		`, material.ID, replaceID)
		if err != nil {
			return models.Material{}, fmt.Errorf("mark replaced material: %w", err)
		}
		if command.RowsAffected() != 1 {
			return models.Material{}, models.ErrNotFound
		}
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO processing_events (material_id, stage, state, message)
		VALUES ($1, 'material_extraction', 'queued', 'queued for processing')
	`, material.ID); err != nil {
		return models.Material{}, fmt.Errorf("record material processing state: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.Material{}, fmt.Errorf("commit material metadata: %w", err)
	}
	return material, nil
}

func (p *Postgres) FailMaterial(ctx context.Context, materialID, message string) error {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin material failure update: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()
	if _, err := tx.Exec(ctx, `UPDATE materials SET status = 'failed' WHERE id = $1`, materialID); err != nil {
		return fmt.Errorf("mark material processing failed: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE processing_events
		SET state = 'failed', message = $2, created_at = now()
		WHERE material_id = $1 AND stage = 'material_extraction' AND state = 'queued'
	`, materialID, message); err != nil {
		return fmt.Errorf("mark material processing event failed: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit material processing failure: %w", err)
	}
	return nil
}

func (p *Postgres) ListMaterials(ctx context.Context, subjectID, organizationID string) ([]models.Material, error) {
	rows, err := p.pool.Query(ctx, `
		SELECT m.id::text, m.subject_id::text, m.uploaded_by::text, m.file_name,
		       m.object_key, m.size_bytes, m.status::text, m.replaced_by_id::text, m.created_at
		FROM materials AS m
		JOIN subjects AS subject ON subject.id = m.subject_id
		WHERE subject.id = $1 AND subject.organization_id = $2
		ORDER BY m.created_at DESC, m.id
	`, subjectID, organizationID)
	if isInvalidUUID(err) {
		return nil, models.ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("list subject materials: %w", err)
	}
	defer rows.Close()
	materials := make([]models.Material, 0)
	for rows.Next() {
		material, err := scanMaterial(rows)
		if err != nil {
			return nil, fmt.Errorf("scan subject material: %w", err)
		}
		materials = append(materials, material)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate subject materials: %w", err)
	}
	if len(materials) == 0 {
		if err := p.SubjectInOrganization(ctx, subjectID, organizationID); err != nil {
			return nil, err
		}
	}
	return materials, nil
}

func (p *Postgres) ListTopics(ctx context.Context, subjectID, organizationID string) ([]models.Topic, error) {
	rows, err := p.pool.Query(ctx, `
		SELECT topic.id::text, topic.subject_id::text, topic.name, topic.description,
		       topic.status::text,
		       CASE WHEN topic.source_material_id IS NULL THEN 'custom' ELSE 'material' END,
		       topic.source_material_id::text, topic.merged_into_id::text,
		       topic.confirmed_by::text, topic.confirmed_at
		FROM topics AS topic
		JOIN subjects AS subject ON subject.id = topic.subject_id
		WHERE subject.id = $1 AND subject.organization_id = $2
		ORDER BY topic.name, topic.id
	`, subjectID, organizationID)
	if isInvalidUUID(err) {
		return nil, models.ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("list subject topics: %w", err)
	}
	defer rows.Close()
	topics := make([]models.Topic, 0)
	for rows.Next() {
		topic, err := scanTopic(rows)
		if err != nil {
			return nil, fmt.Errorf("scan subject topic: %w", err)
		}
		topics = append(topics, topic)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate subject topics: %w", err)
	}
	if len(topics) == 0 {
		if err := p.SubjectInOrganization(ctx, subjectID, organizationID); err != nil {
			return nil, err
		}
	}
	return topics, nil
}

func (p *Postgres) CreateTopic(ctx context.Context, input models.NewTopic, organizationID string) (models.Topic, error) {
	topic, err := scanTopic(p.pool.QueryRow(ctx, `
		INSERT INTO topics (
			subject_id, name, description, status, source_material_id, confirmed_by, confirmed_at
		)
		SELECT subject.id, $3, NULLIF($4, ''),
		       CASE WHEN $5 = '' THEN 'confirmed'::topic_status ELSE 'suggested'::topic_status END,
		       material.id,
		       CASE WHEN $5 = '' THEN $6::uuid ELSE NULL END,
		       CASE WHEN $5 = '' THEN now() ELSE NULL END
		FROM subjects AS subject
		LEFT JOIN materials AS material
		  ON material.id = NULLIF($5, '')::uuid AND material.subject_id = subject.id
		  AND material.status IN ('processing', 'ready')
		WHERE subject.id = $1 AND subject.organization_id = $2
		  AND ($5 = '' OR material.id IS NOT NULL)
		RETURNING id::text, subject_id::text, name, description, status::text,
		          CASE WHEN source_material_id IS NULL THEN 'custom' ELSE 'material' END,
		          source_material_id::text, merged_into_id::text,
		          confirmed_by::text, confirmed_at
	`, input.SubjectID, organizationID, input.Name, input.Description, input.SourceMaterialID, input.CreatedBy))
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Topic{}, models.ErrNotFound
	}
	if err != nil {
		return models.Topic{}, fmt.Errorf("create organization topic: %w", err)
	}
	return topic, nil
}

func (p *Postgres) ConfirmTopic(ctx context.Context, topicID, organizationID, userID string) (models.Topic, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.Topic{}, fmt.Errorf("begin topic confirmation: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()
	var status string
	err = tx.QueryRow(ctx, `
		SELECT topic.status::text
		FROM topics AS topic
		JOIN subjects AS subject ON subject.id = topic.subject_id
		WHERE topic.id = $1 AND subject.organization_id = $2
		FOR UPDATE OF topic
	`, topicID, organizationID).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Topic{}, models.ErrNotFound
	}
	if err != nil {
		return models.Topic{}, fmt.Errorf("lock topic for confirmation: %w", err)
	}
	if status != "suggested" {
		return models.Topic{}, models.ErrTopicNotConfirmable
	}
	topic, err := scanTopic(tx.QueryRow(ctx, `
		UPDATE topics
		SET status = 'confirmed', confirmed_by = $2, confirmed_at = now()
		WHERE id = $1
		RETURNING id::text, subject_id::text, name, description, status::text,
		          CASE WHEN source_material_id IS NULL THEN 'custom' ELSE 'material' END,
		          source_material_id::text, merged_into_id::text,
		          confirmed_by::text, confirmed_at
	`, topicID, userID))
	if err != nil {
		return models.Topic{}, fmt.Errorf("confirm topic: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.Topic{}, fmt.Errorf("commit topic confirmation: %w", err)
	}
	return topic, nil
}

func (p *Postgres) RenameTopic(ctx context.Context, topicID, organizationID, name, description string) (models.Topic, error) {
	topic, err := scanTopic(p.pool.QueryRow(ctx, `
		UPDATE topics AS topic
		SET name = $3, description = NULLIF($4, '')
		FROM subjects AS subject
		WHERE topic.id = $1 AND topic.subject_id = subject.id
		  AND subject.organization_id = $2 AND topic.status <> 'merged'
		RETURNING topic.id::text, topic.subject_id::text, topic.name, topic.description,
		          topic.status::text,
		          CASE WHEN topic.source_material_id IS NULL THEN 'custom' ELSE 'material' END,
		          topic.source_material_id::text, topic.merged_into_id::text,
		          topic.confirmed_by::text, topic.confirmed_at
	`, topicID, organizationID, name, description))
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Topic{}, models.ErrNotFound
	}
	if err != nil {
		return models.Topic{}, fmt.Errorf("rename organization topic: %w", err)
	}
	return topic, nil
}

func (p *Postgres) MergeTopic(ctx context.Context, sourceID, targetID, organizationID string) error {
	var mergedID string
	err := p.pool.QueryRow(ctx, `
		UPDATE topics AS source
		SET status = 'merged', merged_into_id = target.id
		FROM topics AS target
		JOIN subjects AS subject ON subject.id = target.subject_id
		WHERE source.id = $1 AND target.id = $2
		  AND source.subject_id = target.subject_id
		  AND subject.organization_id = $3
		  AND source.status <> 'merged' AND target.status <> 'merged'
		RETURNING source.id::text
	`, sourceID, targetID, organizationID).Scan(&mergedID)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("merge organization topics: %w", err)
	}
	return nil
}

func (p *Postgres) DeleteTopic(ctx context.Context, topicID, organizationID string) error {
	command, err := p.pool.Exec(ctx, `
		DELETE FROM topics AS topic
		USING subjects AS subject
		WHERE topic.id = $1 AND topic.subject_id = subject.id
		  AND subject.organization_id = $2
	`, topicID, organizationID)
	if isInvalidUUID(err) {
		return models.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("delete organization topic: %w", err)
	}
	if command.RowsAffected() == 0 {
		return models.ErrNotFound
	}
	return nil
}

func (p *Postgres) ListStudents(ctx context.Context, user models.User) ([]models.StudentListItem, error) {
	rows, err := p.pool.Query(ctx, `
		SELECT s.id::text, s.full_name, s.birth_date::text,
		       COALESCE(e.subject_id::text, ''), COALESCE(subject.name, ''),
		       COALESCE(e.teaching_language::text, ''),
		       CASE
		         WHEN EXISTS (
		           SELECT 1 FROM consents c
		           WHERE c.student_id = s.id AND c.type = 'processing' AND c.revoked_at IS NULL
		         ) THEN 'given'
		         WHEN EXISTS (
		           SELECT 1 FROM consents c
		           WHERE c.student_id = s.id AND c.type = 'processing'
		         ) THEN 'revoked'
		         ELSE 'missing'
		       END,
		       CASE
		         WHEN EXISTS (
		           SELECT 1 FROM consents c
		           WHERE c.student_id = s.id AND c.type = 'training' AND c.revoked_at IS NULL
		         ) THEN 'given'
		         WHEN EXISTS (
		           SELECT 1 FROM consents c
		           WHERE c.student_id = s.id AND c.type = 'training'
		         ) THEN 'revoked'
		         ELSE 'missing'
		       END
		FROM students AS s
		LEFT JOIN enrollments AS e
		  ON e.student_id = s.id AND e.ended_at IS NULL
		  AND ($2 <> 'teacher' OR e.teacher_id = $3)
		  AND EXISTS (
		    SELECT 1 FROM subjects AS enrolled_subject
		    WHERE enrolled_subject.id = e.subject_id
		      AND enrolled_subject.organization_id = s.organization_id
		  )
		LEFT JOIN subjects AS subject
		  ON subject.id = e.subject_id AND subject.organization_id = s.organization_id
		WHERE s.organization_id = $1
		  AND (
		    $2 <> 'teacher'
		    OR EXISTS (
		      SELECT 1 FROM enrollments AS own
		      JOIN subjects AS own_subject ON own_subject.id = own.subject_id
		      WHERE own.student_id = s.id AND own.teacher_id = $3 AND own.ended_at IS NULL
		        AND own_subject.organization_id = s.organization_id
		    )
		  )
		ORDER BY s.full_name, s.id, subject.name
	`, user.OrganizationID, user.Role, user.ID)
	if err != nil {
		return nil, fmt.Errorf("query authorized student list: %w", err)
	}
	defer rows.Close()

	students := make([]models.StudentListItem, 0)
	studentIndexes := make(map[string]int)
	subjectsSeen := make(map[string]map[string]struct{})
	for rows.Next() {
		var studentID, fullName, birthDate string
		var subjectID, subjectName, teachingLanguage string
		var processingConsent, trainingConsent string
		if err := rows.Scan(
			&studentID,
			&fullName,
			&birthDate,
			&subjectID,
			&subjectName,
			&teachingLanguage,
			&processingConsent,
			&trainingConsent,
		); err != nil {
			return nil, fmt.Errorf("scan authorized student: %w", err)
		}
		index, exists := studentIndexes[studentID]
		if !exists {
			index = len(students)
			studentIndexes[studentID] = index
			subjectsSeen[studentID] = make(map[string]struct{})
			students = append(students, models.StudentListItem{
				ID:        studentID,
				FullName:  fullName,
				BirthDate: birthDate,
				Subjects:  make([]models.StudentSubject, 0),
				ConsentStatus: models.StudentConsentStatus{
					Processing: processingConsent,
					Training:   trainingConsent,
				},
			})
		}
		if subjectID != "" {
			key := subjectID + ":" + teachingLanguage
			if _, seen := subjectsSeen[studentID][key]; !seen {
				subjectsSeen[studentID][key] = struct{}{}
				students[index].Subjects = append(students[index].Subjects, models.StudentSubject{
					ID:               subjectID,
					Name:             subjectName,
					TeachingLanguage: teachingLanguage,
				})
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate authorized student list: %w", err)
	}
	return students, nil
}

func (p *Postgres) StudentForUser(ctx context.Context, studentID string, user models.User) (models.StudentProfile, error) {
	var student models.StudentProfile
	err := p.pool.QueryRow(ctx, `
		SELECT s.id::text, s.full_name, s.birth_date::text
		FROM students AS s
		WHERE s.id = $1
		  AND s.organization_id = $2
		  AND (
		    ($3 = 'student' AND s.user_id = $4)
		    OR (
		      $3 = 'parent'
		      AND EXISTS (
		        SELECT 1
		        FROM parent_students AS ps
		        WHERE ps.parent_id = $4 AND ps.student_id = s.id
		      )
		    )
		    OR (
		      $3 = 'teacher'
		      AND EXISTS (
		        SELECT 1
		        FROM enrollments AS e
		        JOIN subjects AS subject ON subject.id = e.subject_id
		        WHERE e.teacher_id = $4
		          AND e.student_id = s.id
		          AND e.ended_at IS NULL
		          AND subject.organization_id = s.organization_id
		      )
		    )
		  )
	`, studentID, user.OrganizationID, user.Role, user.ID).Scan(
		&student.ID,
		&student.FullName,
		&student.BirthDate,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.StudentProfile{}, models.ErrNotFound
	}
	if err != nil {
		var postgresError *pgconn.PgError
		if errors.As(err, &postgresError) && postgresError.Code == "22P02" {
			return models.StudentProfile{}, models.ErrNotFound
		}
		return models.StudentProfile{}, fmt.Errorf("find student for user: %w", err)
	}
	return student, nil
}

func (p *Postgres) CreateConsent(ctx context.Context, studentID string, actor models.User, consentType, textVersion string) (models.Consent, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.Consent{}, fmt.Errorf("begin consent grant: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var linkedStudentID string
	err = tx.QueryRow(ctx, `
		SELECT s.id::text
		FROM students AS s
		LEFT JOIN parent_students AS ps ON ps.student_id = s.id
		WHERE s.id = $1
		  AND s.organization_id = $2
		  AND (
		    ($3 = 'parent' AND ps.parent_id = $4 AND age(CURRENT_DATE, s.birth_date) < interval '18 years')
		    OR ($3 = 'student' AND s.user_id = $4 AND age(CURRENT_DATE, s.birth_date) >= interval '18 years')
		  )
		FOR UPDATE OF s
	`, studentID, actor.OrganizationID, actor.Role, actor.ID).Scan(&linkedStudentID)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Consent{}, models.ErrNotFound
	}
	if err != nil {
		return models.Consent{}, fmt.Errorf("verify consent signer access: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE consents
		SET revoked_at = now()
		WHERE student_id = $1 AND type = $2 AND revoked_at IS NULL
	`, studentID, consentType); err != nil {
		return models.Consent{}, fmt.Errorf("close previous consent: %w", err)
	}

	var consent models.Consent
	err = tx.QueryRow(ctx, `
		INSERT INTO consents (student_id, type, given_by, text_version)
		VALUES ($1, $2, $3, $4)
		RETURNING id::text, type::text, given_by::text, text_version, given_at, revoked_at
	`, studentID, consentType, actor.ID, textVersion).Scan(
		&consent.ID,
		&consent.Type,
		&consent.GivenBy,
		&consent.TextVersion,
		&consent.GivenAt,
		&consent.RevokedAt,
	)
	if err != nil {
		return models.Consent{}, fmt.Errorf("insert consent: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.Consent{}, fmt.Errorf("commit consent grant: %w", err)
	}
	return consent, nil
}

func (p *Postgres) ListConsents(ctx context.Context, studentID string, actor models.User) ([]models.Consent, error) {
	var linked bool
	err := p.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM students AS s
			LEFT JOIN parent_students AS ps ON ps.student_id = s.id
			WHERE s.id = $1
			  AND s.organization_id = $2
			  AND (
			    ($3 = 'parent' AND ps.parent_id = $4 AND age(CURRENT_DATE, s.birth_date) < interval '18 years')
			    OR ($3 = 'student' AND s.user_id = $4 AND age(CURRENT_DATE, s.birth_date) >= interval '18 years')
			  )
		)
	`, studentID, actor.OrganizationID, actor.Role, actor.ID).Scan(&linked)
	if isInvalidUUID(err) || (err == nil && !linked) {
		return nil, models.ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("verify consent signer access: %w", err)
	}

	rows, err := p.pool.Query(ctx, `
		SELECT id::text, type::text, given_by::text, text_version, given_at, revoked_at
		FROM consents
		WHERE student_id = $1
		ORDER BY given_at DESC, id DESC
	`, studentID)
	if err != nil {
		return nil, fmt.Errorf("list student consents: %w", err)
	}
	defer rows.Close()

	consents := make([]models.Consent, 0)
	for rows.Next() {
		var consent models.Consent
		if err := rows.Scan(
			&consent.ID,
			&consent.Type,
			&consent.GivenBy,
			&consent.TextVersion,
			&consent.GivenAt,
			&consent.RevokedAt,
		); err != nil {
			return nil, fmt.Errorf("scan student consent: %w", err)
		}
		consents = append(consents, consent)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate student consents: %w", err)
	}
	return consents, nil
}

func (p *Postgres) RevokeConsent(ctx context.Context, studentID string, actor models.User, consentType string) error {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin consent revocation: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var linkedStudentID string
	err = tx.QueryRow(ctx, `
		SELECT s.id::text
		FROM students AS s
		LEFT JOIN parent_students AS ps ON ps.student_id = s.id
		WHERE s.id = $1
		  AND s.organization_id = $2
		  AND (
		    ($3 = 'parent' AND ps.parent_id = $4 AND age(CURRENT_DATE, s.birth_date) < interval '18 years')
		    OR ($3 = 'student' AND s.user_id = $4 AND age(CURRENT_DATE, s.birth_date) >= interval '18 years')
		  )
		FOR UPDATE OF s
	`, studentID, actor.OrganizationID, actor.Role, actor.ID).Scan(&linkedStudentID)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("verify consent signer access: %w", err)
	}

	result, err := tx.Exec(ctx, `
		UPDATE consents
		SET revoked_at = now()
		WHERE student_id = $1 AND type = $2 AND revoked_at IS NULL
	`, studentID, consentType)
	if err != nil {
		return fmt.Errorf("revoke consent: %w", err)
	}
	if result.RowsAffected() == 0 {
		return models.ErrConsentNotFound
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit consent revocation: %w", err)
	}
	return nil
}

func (p *Postgres) CreateLesson(ctx context.Context, input models.NewLesson, teacher models.User) (models.Lesson, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.Lesson{}, fmt.Errorf("begin lesson registration: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var studentID string
	err = tx.QueryRow(ctx, `
		SELECT s.id::text
		FROM enrollments AS e
		JOIN students AS s ON s.id = e.student_id
		JOIN subjects AS subject ON subject.id = e.subject_id
		WHERE e.id = $1
		  AND e.teacher_id = $2
		  AND e.ended_at IS NULL
		  AND s.organization_id = $3
		  AND subject.organization_id = s.organization_id
		FOR SHARE OF e, s
	`, input.EnrollmentID, teacher.ID, teacher.OrganizationID).Scan(&studentID)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Lesson{}, models.ErrNotFound
	}
	if err != nil {
		return models.Lesson{}, fmt.Errorf("find active teacher enrollment: %w", err)
	}

	var consentID string
	err = tx.QueryRow(ctx, `
		SELECT id::text
		FROM consents
		WHERE student_id = $1 AND type = 'processing' AND revoked_at IS NULL
		FOR SHARE
	`, studentID).Scan(&consentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.Lesson{}, models.ErrConsentRequired
	}
	if err != nil {
		return models.Lesson{}, fmt.Errorf("check processing consent: %w", err)
	}

	var lesson models.Lesson
	err = tx.QueryRow(ctx, `
		INSERT INTO lessons (enrollment_id, lesson_date, language)
		VALUES ($1, $2, $3)
		RETURNING id::text, enrollment_id::text, lesson_date::text, language::text, status::text
	`, input.EnrollmentID, input.LessonDate, input.Language).Scan(
		&lesson.ID,
		&lesson.EnrollmentID,
		&lesson.LessonDate,
		&lesson.Language,
		&lesson.Status,
	)
	if err != nil {
		return models.Lesson{}, fmt.Errorf("create lesson: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.Lesson{}, fmt.Errorf("commit lesson registration: %w", err)
	}
	return lesson, nil
}

const authUserQuery = `
	SELECT u.id::text, u.organization_id::text, u.email, u.password_hash,
	       u.full_name, u.report_language::text, u.is_active, r.role::text
	FROM users AS u
	JOIN user_roles AS r ON r.user_id = u.id
`

func scanUser(row pgx.Row) (models.User, error) {
	var user models.User
	err := row.Scan(
		&user.ID,
		&user.OrganizationID,
		&user.Email,
		&user.PasswordHash,
		&user.FullName,
		&user.ReportLanguage,
		&user.IsActive,
		&user.Role,
	)
	return user, err
}

func isUniqueEmailError(err error) bool {
	var postgresError *pgconn.PgError
	return errors.As(err, &postgresError) &&
		postgresError.Code == "23505" &&
		postgresError.ConstraintName == "users_email_lower_uidx"
}

func isInvalidUUID(err error) bool {
	var postgresError *pgconn.PgError
	return errors.As(err, &postgresError) && postgresError.Code == "22P02"
}

func scanMaterial(row pgx.Row) (models.Material, error) {
	var material models.Material
	var uploadedBy, replacedBy pgtype.Text
	err := row.Scan(
		&material.ID,
		&material.SubjectID,
		&uploadedBy,
		&material.FileName,
		&material.ObjectKey,
		&material.SizeBytes,
		&material.Status,
		&replacedBy,
		&material.CreatedAt,
	)
	if uploadedBy.Valid {
		material.UploadedBy = &uploadedBy.String
	}
	if replacedBy.Valid {
		material.ReplacedByID = &replacedBy.String
	}
	return material, err
}

func scanTopic(row pgx.Row) (models.Topic, error) {
	var topic models.Topic
	var description, sourceMaterialID, mergedIntoID, confirmedBy pgtype.Text
	var confirmedAt pgtype.Timestamptz
	err := row.Scan(
		&topic.ID,
		&topic.SubjectID,
		&topic.Name,
		&description,
		&topic.Status,
		&topic.Source,
		&sourceMaterialID,
		&mergedIntoID,
		&confirmedBy,
		&confirmedAt,
	)
	if description.Valid {
		topic.Description = &description.String
	}
	if sourceMaterialID.Valid {
		topic.SourceMaterialID = &sourceMaterialID.String
	}
	if mergedIntoID.Valid {
		topic.MergedIntoID = &mergedIntoID.String
	}
	if confirmedBy.Valid {
		topic.ConfirmedBy = &confirmedBy.String
	}
	if confirmedAt.Valid {
		topic.ConfirmedAt = &confirmedAt.Time
	}
	return topic, err
}

func (p *Postgres) Close() {
	p.pool.Close()
}
