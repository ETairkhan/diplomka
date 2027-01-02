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

func (p *Postgres) UpdateProfile(ctx context.Context, userID string, fullName, reportLanguage *string) (models.User, error) {
	user, err := scanUser(p.pool.QueryRow(ctx, `
		UPDATE users
		SET full_name = COALESCE($2, full_name),
		    report_language = COALESCE($3::lang_code, report_language)
		WHERE id = $1
		RETURNING id::text, organization_id::text, email, password_hash,
		          full_name, report_language::text, is_active,
		          (SELECT role::text FROM user_roles WHERE user_id = users.id)
	`, userID, fullName, reportLanguage))
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.User{}, models.ErrNotFound
	}
	if err != nil {
		return models.User{}, fmt.Errorf("update user profile: %w", err)
	}
	return user, nil
}

func (p *Postgres) OrganizationSettings(ctx context.Context, organizationID string) (models.OrganizationSettings, error) {
	var settings models.OrganizationSettings
	err := p.pool.QueryRow(ctx, `
		SELECT id::text, name, type::text, student_pause_seconds
		FROM organizations
		WHERE id = $1
	`, organizationID).Scan(
		&settings.ID,
		&settings.Name,
		&settings.Type,
		&settings.StudentPauseSeconds,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.OrganizationSettings{}, models.ErrNotFound
	}
	if err != nil {
		return models.OrganizationSettings{}, fmt.Errorf("read organization settings: %w", err)
	}
	return settings, nil
}

func (p *Postgres) UpdateOrganizationSettings(
	ctx context.Context,
	organizationID string,
	patch models.OrganizationSettingsPatch,
) (models.OrganizationSettings, error) {
	var settings models.OrganizationSettings
	err := p.pool.QueryRow(ctx, `
		UPDATE organizations
		SET name = COALESCE($2, name),
		    type = COALESCE($3::org_type, type),
		    student_pause_seconds = COALESCE($4, student_pause_seconds)
		WHERE id = $1
		RETURNING id::text, name, type::text, student_pause_seconds
	`, organizationID, patch.Name, patch.Type, patch.StudentPauseSeconds).Scan(
		&settings.ID,
		&settings.Name,
		&settings.Type,
		&settings.StudentPauseSeconds,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.OrganizationSettings{}, models.ErrNotFound
	}
	if err != nil {
		return models.OrganizationSettings{}, fmt.Errorf("update organization settings: %w", err)
	}
	return settings, nil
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
		SELECT i.organization_id::text, i.email, i."for"::text, o.name, creator.full_name, student.full_name,
		       i."for" = 'parent' AND EXISTS (
		           SELECT 1 FROM users AS account
		           JOIN user_roles AS account_role ON account_role.user_id = account.id
		           WHERE lower(account.email) = lower(i.email) AND account.organization_id = i.organization_id
		             AND account.is_active AND account_role.role = 'parent'
		       )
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
		&invitation.OrganizationID,
		&invitation.Email,
		&invitation.Role,
		&invitation.Organization,
		&invitation.InviterName,
		&studentName,
		&invitation.AccountExists,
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

// LinkInvitedParent uses a parent invitation to link one more child to an existing account.
func (p *Postgres) LinkInvitedParent(ctx context.Context, tokenHash, parentID string) error {
	tag, err := p.pool.Exec(ctx, `
		WITH accepted AS (
			UPDATE invitations AS i
			SET accepted_by = account.id
			FROM users AS account
			JOIN user_roles AS account_role ON account_role.user_id = account.id
			WHERE i.token_hash = $1 AND account.id = $2
			  AND i.accepted_by IS NULL AND i.expires_at > now()
			  AND i."for" = 'parent' AND i.student_id IS NOT NULL
			  AND account.organization_id = i.organization_id AND lower(account.email) = lower(i.email)
			  AND account.is_active AND account_role.role = 'parent'
			RETURNING account.id AS parent_id, i.student_id
		)
		INSERT INTO parent_students (parent_id, student_id)
		SELECT parent_id, student_id FROM accepted
		ON CONFLICT (parent_id, student_id) DO UPDATE SET created_at = parent_students.created_at
	`, tokenHash, parentID)
	if err != nil {
		return fmt.Errorf("link invited parent: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return models.ErrInvitationUnavailable
	}
	return nil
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
		       m.object_key, m.size_bytes, m.status::text, m.replaced_by_id::text, m.created_at,
		       latest.stage, latest.state, latest.message
		FROM materials AS m
		JOIN subjects AS subject ON subject.id = m.subject_id
		LEFT JOIN LATERAL (
			SELECT event.stage::text AS stage, event.state::text AS state,
			       CASE WHEN event.state = 'failed' THEN event.message END AS message
			FROM processing_events AS event
			WHERE event.material_id = m.id
			ORDER BY event.created_at DESC, event.id DESC
			LIMIT 1
		) AS latest ON true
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
		          object_key, size_bytes, status::text, replaced_by_id::text, created_at,
		          'material_extraction'::text, 'queued'::text, NULL::text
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
	stage, state := "material_extraction", "queued"
	material.ProcessingStage = &stage
	material.ProcessingState = &state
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
		       m.object_key, m.size_bytes, m.status::text, m.replaced_by_id::text, m.created_at,
		       latest.stage, latest.state, latest.message
		FROM materials AS m
		JOIN subjects AS subject ON subject.id = m.subject_id
		LEFT JOIN LATERAL (
			SELECT event.stage::text AS stage, event.state::text AS state,
			       CASE WHEN event.state = 'failed' THEN event.message END AS message
			FROM processing_events AS event
			WHERE event.material_id = m.id
			ORDER BY event.created_at DESC, event.id DESC
			LIMIT 1
		) AS latest ON true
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
		       topic.location,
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
			subject_id, name, description, location, status, source_material_id, confirmed_by, confirmed_at
		)
		SELECT subject.id, $3, NULLIF($4, ''), NULLIF($5, ''),
		       CASE WHEN $6 = '' THEN 'confirmed'::topic_status ELSE 'suggested'::topic_status END,
		       material.id,
		       CASE WHEN $6 = '' THEN $7::uuid ELSE NULL END,
		       CASE WHEN $6 = '' THEN now() ELSE NULL END
		FROM subjects AS subject
		LEFT JOIN materials AS material
		  ON material.id = NULLIF($6, '')::uuid AND material.subject_id = subject.id
		  AND material.status IN ('processing', 'ready')
		WHERE subject.id = $1 AND subject.organization_id = $2
		  AND ($6 = '' OR material.id IS NOT NULL)
		RETURNING id::text, subject_id::text, name, description, location, status::text,
		          CASE WHEN source_material_id IS NULL THEN 'custom' ELSE 'material' END,
		          source_material_id::text, merged_into_id::text,
		          confirmed_by::text, confirmed_at
	`, input.SubjectID, organizationID, input.Name, input.Description, input.Location, input.SourceMaterialID, input.CreatedBy))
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
		RETURNING id::text, subject_id::text, name, description, location, status::text,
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
		RETURNING topic.id::text, topic.subject_id::text, topic.name, topic.description, topic.location,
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
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin organization topic deletion: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()
	var linkedTopicID string
	err = tx.QueryRow(ctx, `
		SELECT topic.id::text
		FROM topics AS topic
		JOIN subjects AS subject ON subject.id = topic.subject_id
		WHERE topic.id = $1 AND subject.organization_id = $2
		FOR UPDATE OF topic
	`, topicID, organizationID).Scan(&linkedTopicID)
	if isInvalidUUID(err) {
		return models.ErrNotFound
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return models.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("find organization topic for deletion: %w", err)
	}
	rows, err := tx.Query(ctx, `
		SELECT lesson_id::text FROM lesson_topic_analyses WHERE topic_id = $1
	`, linkedTopicID)
	if err != nil {
		return fmt.Errorf("find lesson assessments for deleted topic: %w", err)
	}
	lessonIDs := make([]string, 0)
	for rows.Next() {
		var lessonID string
		if err := rows.Scan(&lessonID); err != nil {
			rows.Close()
			return fmt.Errorf("scan lesson assessment for deleted topic: %w", err)
		}
		lessonIDs = append(lessonIDs, lessonID)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("iterate lesson assessments for deleted topic: %w", err)
	}
	rows.Close()
	if _, err := tx.Exec(ctx, `DELETE FROM topics WHERE id = $1`, linkedTopicID); err != nil {
		return fmt.Errorf("delete organization topic: %w", err)
	}
	for _, lessonID := range lessonIDs {
		var count int64
		var average pgtype.Float8
		if err := tx.QueryRow(ctx, `
			SELECT count(score), avg(score)
			FROM lesson_topic_analyses WHERE lesson_id = $1
		`, lessonID).Scan(&count, &average); err != nil {
			return fmt.Errorf("recalculate lesson assessment after topic deletion: %w", err)
		}
		var index *float64
		var colour *string
		if count > 0 && average.Valid {
			value := average.Float64
			valueColour := models.AssessmentColour(value)
			index = &value
			colour = &valueColour
		}
		if _, err := tx.Exec(ctx, `
			UPDATE lesson_analyses
			SET lesson_index = $2, colour = $3, updated_at = now()
			WHERE lesson_id = $1
		`, lessonID, index, colour); err != nil {
			return fmt.Errorf("update lesson index after topic deletion: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit organization topic deletion: %w", err)
	}
	return nil
}

func (p *Postgres) ListStudents(ctx context.Context, user models.User) ([]models.StudentListItem, error) {
	rows, err := p.pool.Query(ctx, `
		SELECT s.id::text, s.full_name, s.birth_date::text,
		       COALESCE(e.subject_id::text, ''), COALESCE(e.id::text, ''), COALESCE(subject.name, ''),
		       COALESCE(e.teaching_language::text, ''), COALESCE(teacher.full_name, ''),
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
		LEFT JOIN users AS teacher ON teacher.id = e.teacher_id
		WHERE s.organization_id = $1
		  AND (
		    (
		      $2 IN ('org_admin', 'teacher')
		      AND (
		        $2 <> 'teacher'
		        OR EXISTS (
		          SELECT 1 FROM enrollments AS own
		          JOIN subjects AS own_subject ON own_subject.id = own.subject_id
		          WHERE own.student_id = s.id AND own.teacher_id = $3 AND own.ended_at IS NULL
		            AND own_subject.organization_id = s.organization_id
		        )
		      )
		    )
		    OR (
		      $2 = 'parent'
		      AND EXISTS (
		        SELECT 1 FROM parent_students AS link
		        WHERE link.parent_id = $3 AND link.student_id = s.id
		      )
		    )
		    OR ($2 = 'student' AND s.user_id = $3)
		  )
		ORDER BY s.full_name, s.id, subject.name, e.started_at, e.id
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
		var subjectID, enrollmentID, subjectName, teachingLanguage, teacherName string
		var processingConsent, trainingConsent string
		if err := rows.Scan(
			&studentID,
			&fullName,
			&birthDate,
			&subjectID,
			&enrollmentID,
			&subjectName,
			&teachingLanguage,
			&teacherName,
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
					EnrollmentID:     enrollmentID,
					Name:             subjectName,
					TeachingLanguage: teachingLanguage,
					TeacherName:      teacherName,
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

func (p *Postgres) RevokeConsent(
	ctx context.Context, studentID string, actor models.User, consentType string,
) ([]models.ProcessingMediaCleanup, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin consent revocation: %w", err)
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
		return nil, models.ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("verify consent signer access: %w", err)
	}

	result, err := tx.Exec(ctx, `
		UPDATE consents
		SET revoked_at = now()
		WHERE student_id = $1 AND type = $2 AND revoked_at IS NULL
	`, studentID, consentType)
	if err != nil {
		return nil, fmt.Errorf("revoke consent: %w", err)
	}
	cleanups := make([]models.ProcessingMediaCleanup, 0)
	if consentType == "processing" {
		rows, err := tx.Query(ctx, `
			SELECT lesson.id::text, audio.object_key
			FROM lessons AS lesson
			JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
			JOIN audio_files AS audio ON audio.lesson_id = lesson.id
			WHERE enrollment.student_id = $1 AND audio.deleted_at IS NULL
			ORDER BY lesson.id, audio.id
		`, studentID)
		if err != nil {
			return nil, fmt.Errorf("list processing media for consent revocation: %w", err)
		}
		for rows.Next() {
			var cleanup models.ProcessingMediaCleanup
			if err := rows.Scan(&cleanup.LessonID, &cleanup.ObjectKey); err != nil {
				rows.Close()
				return nil, fmt.Errorf("scan processing media for consent revocation: %w", err)
			}
			cleanups = append(cleanups, cleanup)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, fmt.Errorf("iterate processing media for consent revocation: %w", err)
		}
		rows.Close()
	}
	if result.RowsAffected() == 0 && len(cleanups) == 0 {
		return nil, models.ErrConsentNotFound
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit consent revocation: %w", err)
	}
	return cleanups, nil
}

func (p *Postgres) CompleteProcessingMediaDeletion(ctx context.Context, studentID string, lessonIDs []string) error {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin processing media deletion completion: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()
	for _, lessonID := range lessonIDs {
		if _, err := tx.Exec(ctx, `
			UPDATE audio_files AS audio
			SET deleted_at = COALESCE(audio.deleted_at, now())
			FROM lessons AS lesson
			JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
			WHERE audio.lesson_id = lesson.id AND lesson.id = $1
			  AND enrollment.student_id = $2
		`, lessonID, studentID); err != nil {
			return fmt.Errorf("mark processing audio deleted: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit processing media deletion completion: %w", err)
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

	var studentID, subjectID string
	err = tx.QueryRow(ctx, `
		SELECT student.id::text, subject.id::text
		FROM enrollments AS e
		JOIN students AS student ON student.id = e.student_id
		JOIN subjects AS subject ON subject.id = e.subject_id
		WHERE e.id = $1
		  AND e.teacher_id = $2
		  AND e.ended_at IS NULL
		  AND student.organization_id = $3
		  AND subject.organization_id = student.organization_id
		FOR SHARE OF e, student
	`, input.EnrollmentID, teacher.ID, teacher.OrganizationID).Scan(&studentID, &subjectID)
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
		INSERT INTO lessons (enrollment_id, lesson_date, language, denoise_enabled, uploaded_by)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id::text, enrollment_id::text, lesson_date::text, language::text,
		          status::text, denoise_enabled, created_at
	`, input.EnrollmentID, input.LessonDate, input.Language, input.DenoiseEnabled, input.UploadedBy).Scan(
		&lesson.ID,
		&lesson.EnrollmentID,
		&lesson.LessonDate,
		&lesson.Language,
		&lesson.Status,
		&lesson.DenoiseEnabled,
		&lesson.CreatedAt,
	)
	if err != nil {
		return models.Lesson{}, fmt.Errorf("create lesson: %w", err)
	}
	lesson.StudentID = studentID
	lesson.SubjectID = subjectID
	if _, err := tx.Exec(ctx, `
		INSERT INTO audio_files (lesson_id, kind, object_key, duration_sec, file_name, content_type, size_bytes)
		VALUES ($1, 'original', $2, 0, $3, $4, $5)
	`, lesson.ID, input.ObjectKey, input.FileName, input.ContentType, input.SizeBytes); err != nil {
		return models.Lesson{}, fmt.Errorf("create original audio metadata: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.Lesson{}, fmt.Errorf("commit lesson registration: %w", err)
	}
	return lesson, nil
}

func (p *Postgres) LessonUpload(ctx context.Context, lessonID string, teacher models.User) (models.LessonUploadRecord, error) {
	var record models.LessonUploadRecord
	lesson, err := scanLesson(p.pool.QueryRow(ctx, lessonSelect+`
		JOIN audio_files AS audio ON audio.lesson_id = lesson.id AND audio.kind = 'original'
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
		  AND enrollment.ended_at IS NULL
	`, lessonID, teacher.ID, teacher.OrganizationID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
			return models.LessonUploadRecord{}, models.ErrNotFound
		}
		return models.LessonUploadRecord{}, fmt.Errorf("find authorized lesson upload: %w", err)
	}
	record.Lesson = lesson
	err = p.pool.QueryRow(ctx, `
		SELECT audio.object_key, audio.file_name, audio.content_type, audio.size_bytes
		FROM audio_files AS audio
		JOIN lessons AS lesson ON lesson.id = audio.lesson_id
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
		  AND audio.kind = 'original'
	`, lessonID, teacher.ID, teacher.OrganizationID).Scan(
		&record.ObjectKey,
		&record.FileName,
		&record.ContentType,
		&record.SizeBytes,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.LessonUploadRecord{}, models.ErrNotFound
	}
	if err != nil {
		return models.LessonUploadRecord{}, fmt.Errorf("load lesson upload metadata: %w", err)
	}
	return record, nil
}

func (p *Postgres) CompleteLessonUpload(ctx context.Context, lessonID string, teacher models.User) (models.LessonProcessingData, bool, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("begin lesson upload completion: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	data := models.LessonProcessingData{}
	var status string
	var processingStage, processingState, errorMessage pgtype.Text
	err = tx.QueryRow(ctx, lessonSelect+`
		JOIN users AS teacher_user ON teacher_user.id = enrollment.teacher_id
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
		  AND enrollment.ended_at IS NULL
		FOR UPDATE OF lesson
	`, lessonID, teacher.ID, teacher.OrganizationID).Scan(
		&data.Lesson.ID,
		&data.Lesson.EnrollmentID,
		&data.Lesson.StudentID,
		&data.Lesson.SubjectID,
		&data.Lesson.LessonDate,
		&data.Lesson.Language,
		&status,
		&data.Lesson.DenoiseEnabled,
		&processingStage,
		&processingState,
		&errorMessage,
		&data.Lesson.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.LessonProcessingData{}, false, models.ErrNotFound
	}
	if err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("lock authorized lesson: %w", err)
	}
	if processingStage.Valid {
		data.Lesson.ProcessingStage = &processingStage.String
	}
	if processingState.Valid {
		data.Lesson.ProcessingState = &processingState.String
	}
	if errorMessage.Valid {
		data.Lesson.ErrorMessage = &errorMessage.String
	}

	var audioObjectKey string
	err = tx.QueryRow(ctx, `
		SELECT audio.object_key
		FROM audio_files AS audio
		WHERE audio.lesson_id = $1 AND audio.kind = 'original'
	`, data.Lesson.ID).Scan(&audioObjectKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.LessonProcessingData{}, false, models.ErrNotFound
	}
	if err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("load original lesson audio: %w", err)
	}
	data.ObjectKey = audioObjectKey

	switch status {
	case "queued", "processing", "completed":
		data.Lesson.Status = status
		if err := tx.Commit(ctx); err != nil {
			return models.LessonProcessingData{}, false, fmt.Errorf("commit idempotent lesson completion: %w", err)
		}
		return data, false, nil
	case "uploaded":
	default:
		return models.LessonProcessingData{}, false, models.ErrLessonUploadUnavailable
	}

	var consentID string
	err = tx.QueryRow(ctx, `
		SELECT consent.id::text
		FROM consents AS consent
		JOIN enrollments AS enrollment ON enrollment.student_id = consent.student_id
		WHERE enrollment.id = $1 AND consent.type = 'processing' AND consent.revoked_at IS NULL
		FOR SHARE OF consent
	`, data.Lesson.EnrollmentID).Scan(&consentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.LessonProcessingData{}, false, models.ErrConsentRequired
	}
	if err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("recheck lesson processing consent: %w", err)
	}

	var subjectID string
	err = tx.QueryRow(ctx, `
		SELECT teacher_user.full_name, student.full_name, enrollment.subject_id::text
		FROM lessons AS lesson
		JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
		JOIN students AS student ON student.id = enrollment.student_id
		JOIN users AS teacher_user ON teacher_user.id = enrollment.teacher_id
		WHERE lesson.id = $1
	`, data.Lesson.ID).Scan(&data.TeacherName, &data.StudentName, &subjectID)
	if err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("load lesson participants: %w", err)
	}
	rows, err := tx.Query(ctx, `
		SELECT id::text, name
		FROM topics
		WHERE subject_id = $1 AND status = 'confirmed'
		ORDER BY name, id
	`, subjectID)
	if err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("list confirmed lesson topics: %w", err)
	}
	data.ConfirmedTopics = make([]models.ConfirmedLessonTopic, 0)
	for rows.Next() {
		var topic models.ConfirmedLessonTopic
		if err := rows.Scan(&topic.ID, &topic.Title); err != nil {
			rows.Close()
			return models.LessonProcessingData{}, false, fmt.Errorf("scan confirmed lesson topic: %w", err)
		}
		data.ConfirmedTopics = append(data.ConfirmedTopics, topic)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return models.LessonProcessingData{}, false, fmt.Errorf("iterate confirmed lesson topics: %w", err)
	}
	rows.Close()

	materialRows, err := tx.Query(ctx, `
		SELECT file_name, object_key
		FROM materials
		WHERE subject_id = $1 AND status IN ('processing', 'ready')
		ORDER BY file_name, id
	`, subjectID)
	if err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("list lesson subject materials: %w", err)
	}
	data.Materials = make([]models.LessonMaterial, 0)
	for materialRows.Next() {
		var material models.LessonMaterial
		if err := materialRows.Scan(&material.FileName, &material.ObjectKey); err != nil {
			materialRows.Close()
			return models.LessonProcessingData{}, false, fmt.Errorf("scan lesson subject material: %w", err)
		}
		data.Materials = append(data.Materials, material)
	}
	if err := materialRows.Err(); err != nil {
		materialRows.Close()
		return models.LessonProcessingData{}, false, fmt.Errorf("iterate lesson subject materials: %w", err)
	}
	materialRows.Close()

	if _, err := tx.Exec(ctx, `UPDATE lessons SET status = 'queued' WHERE id = $1`, data.Lesson.ID); err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("queue lesson status: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO processing_events (lesson_id, stage, state, message)
		VALUES ($1, 'audio_preparation', 'queued', 'queued for processing')
	`, data.Lesson.ID); err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("record lesson processing state: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return models.LessonProcessingData{}, false, fmt.Errorf("commit lesson upload completion: %w", err)
	}
	data.Lesson.Status = "queued"
	stage, state := "audio_preparation", "queued"
	data.Lesson.ProcessingStage = &stage
	data.Lesson.ProcessingState = &state
	return data, true, nil
}

func (p *Postgres) FailLesson(ctx context.Context, lessonID, message string) error {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin lesson processing failure update: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()
	if _, err := tx.Exec(ctx, `
		UPDATE lessons SET status = 'failed', error_message = $2 WHERE id = $1
	`, lessonID, message); err != nil {
		return fmt.Errorf("mark lesson processing failed: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE processing_events
		SET state = 'failed', message = $2, created_at = now()
		WHERE id = (
			SELECT id FROM processing_events
			WHERE lesson_id = $1
			ORDER BY created_at DESC, id DESC
			LIMIT 1
		) AND state = 'queued'
	`, lessonID, message); err != nil {
		return fmt.Errorf("mark lesson processing event failed: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit lesson processing failure: %w", err)
	}
	return nil
}

func (p *Postgres) ListLessons(ctx context.Context, user models.User, status string) ([]models.Lesson, error) {
	rows, err := p.pool.Query(ctx, lessonSelect+`
		WHERE student.organization_id = $2
		  AND ($3 = '' OR lesson.status::text = $3)
		  AND (
		    ($4 = 'teacher' AND enrollment.teacher_id = $1)
		    OR `+ownLessonOfStudentOrParent+`
		  )
		ORDER BY lesson.lesson_date DESC, lesson.created_at DESC, lesson.id
	`, user.ID, user.OrganizationID, status, user.Role)
	if err != nil {
		return nil, fmt.Errorf("list lessons: %w", err)
	}
	defer rows.Close()
	lessons := make([]models.Lesson, 0)
	for rows.Next() {
		lesson, err := scanLesson(rows)
		if err != nil {
			return nil, fmt.Errorf("scan listed lesson: %w", err)
		}
		lessons = append(lessons, lesson)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate lessons: %w", err)
	}
	return lessons, nil
}

func (p *Postgres) GetLesson(ctx context.Context, lessonID string, teacher models.User) (models.Lesson, error) {
	lesson, err := scanLesson(p.pool.QueryRow(ctx, lessonSelect+`
		WHERE lesson.id = $1 AND enrollment.teacher_id = $2 AND student.organization_id = $3
	`, lessonID, teacher.ID, teacher.OrganizationID))
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return models.Lesson{}, models.ErrNotFound
	}
	if err != nil {
		return models.Lesson{}, fmt.Errorf("get teacher lesson: %w", err)
	}
	return lesson, nil
}

// The user is $1 and the role is $4.
const ownLessonOfStudentOrParent = `
	($4 = 'student' AND student.user_id = $1)
	OR (
	  $4 = 'parent'
	  AND EXISTS (
	    SELECT 1 FROM parent_students AS link
	    WHERE link.parent_id = $1 AND link.student_id = student.id
	  )
	)
`

const lessonSelect = `
	SELECT lesson.id::text, lesson.enrollment_id::text, student.id::text, enrollment.subject_id::text,
	       lesson.lesson_date::text, lesson.language::text, lesson.status::text,
	       lesson.denoise_enabled, latest.stage, latest.state, lesson.error_message, lesson.created_at
	FROM lessons AS lesson
	JOIN enrollments AS enrollment ON enrollment.id = lesson.enrollment_id
	JOIN students AS student ON student.id = enrollment.student_id
	JOIN subjects AS subject ON subject.id = enrollment.subject_id
		AND subject.organization_id = student.organization_id
	LEFT JOIN LATERAL (
		SELECT event.stage::text AS stage, event.state::text AS state
		FROM processing_events AS event
		WHERE event.lesson_id = lesson.id
		ORDER BY event.created_at DESC, event.id DESC
		LIMIT 1
	) AS latest ON true
`

func scanLesson(row pgx.Row) (models.Lesson, error) {
	var lesson models.Lesson
	var stage, state, errorMessage pgtype.Text
	err := row.Scan(
		&lesson.ID,
		&lesson.EnrollmentID,
		&lesson.StudentID,
		&lesson.SubjectID,
		&lesson.LessonDate,
		&lesson.Language,
		&lesson.Status,
		&lesson.DenoiseEnabled,
		&stage,
		&state,
		&errorMessage,
		&lesson.CreatedAt,
	)
	if stage.Valid {
		lesson.ProcessingStage = &stage.String
	}
	if state.Valid {
		lesson.ProcessingState = &state.String
	}
	if errorMessage.Valid {
		lesson.ErrorMessage = &errorMessage.String
	}
	return lesson, err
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
	var uploadedBy, replacedBy, stage, state, errorMessage pgtype.Text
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
		&stage,
		&state,
		&errorMessage,
	)
	if uploadedBy.Valid {
		material.UploadedBy = &uploadedBy.String
	}
	if replacedBy.Valid {
		material.ReplacedByID = &replacedBy.String
	}
	if stage.Valid {
		material.ProcessingStage = &stage.String
	}
	if state.Valid {
		material.ProcessingState = &state.String
	}
	if errorMessage.Valid {
		material.ErrorMessage = &errorMessage.String
	}
	return material, err
}

func scanTopic(row pgx.Row) (models.Topic, error) {
	var topic models.Topic
	var description, location, sourceMaterialID, mergedIntoID, confirmedBy pgtype.Text
	var confirmedAt pgtype.Timestamptz
	err := row.Scan(
		&topic.ID,
		&topic.SubjectID,
		&topic.Name,
		&description,
		&location,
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
	if location.Valid {
		topic.Location = &location.String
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
