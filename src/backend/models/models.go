package models

import (
	"errors"
	"time"
)

var (
	ErrNotFound                = errors.New("record not found")
	ErrEmailAlreadyUsed        = errors.New("email already registered")
	ErrInvitationUnavailable   = errors.New("invitation is expired or already used")
	ErrStudentUnavailable      = errors.New("student is unavailable for invitation")
	ErrInvitationNotResendable = errors.New("invitation cannot be resent")
	ErrConsentRequired         = errors.New("active processing consent is required")
	ErrConsentNotFound         = errors.New("active consent not found")
)

type User struct {
	ID             string `json:"id"`
	OrganizationID string `json:"organization_id"`
	Email          string `json:"email"`
	FullName       string `json:"full_name"`
	ReportLanguage string `json:"report_language"`
	Role           string `json:"role"`
	PasswordHash   string `json:"-"`
	IsActive       bool   `json:"-"`
}

type NewOrganizationUser struct {
	OrganizationName string
	Email            string
	PasswordHash     string
	FullName         string
	ReportLanguage   string
}

type NewInvitation struct {
	OrganizationID string
	Email          string
	FullName       string
	Role           string
	StudentID      string
	TokenHash      string
	CreatedBy      string
	ExpiresAt      time.Time
}

type NewStudent struct {
	OrganizationID string
	FullName       string
	BirthDate      time.Time
}

type StudentSubject struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	TeachingLanguage string `json:"teaching_language"`
}

type StudentConsentStatus struct {
	Processing string `json:"processing"`
	Training   string `json:"training"`
}

type StudentListItem struct {
	ID            string               `json:"id"`
	FullName      string               `json:"full_name"`
	BirthDate     string               `json:"birth_date"`
	Subjects      []StudentSubject     `json:"subjects"`
	ConsentStatus StudentConsentStatus `json:"consent_status"`
}

type TeamMember struct {
	ID       string `json:"id"`
	Email    string `json:"email"`
	FullName string `json:"full_name"`
	Role     string `json:"role"`
	Status   string `json:"status"`
}

type InvitationSummary struct {
	ID          string    `json:"id"`
	Email       string    `json:"email"`
	FullName    string    `json:"full_name"`
	Role        string    `json:"role"`
	StudentID   *string   `json:"student_id,omitempty"`
	StudentName *string   `json:"student_name,omitempty"`
	Status      string    `json:"status"`
	ExpiresAt   time.Time `json:"expires_at"`
}

type InvitationInfo struct {
	Email        string  `json:"email"`
	Role         string  `json:"role"`
	Organization string  `json:"org_name"`
	InviterName  string  `json:"inviter_name"`
	StudentName  *string `json:"student_name,omitempty"`
}

type AcceptInvitation struct {
	TokenHash      string
	PasswordHash   string
	ReportLanguage string
}

type StudentProfile struct {
	ID        string `json:"id"`
	FullName  string `json:"full_name"`
	BirthDate string `json:"birth_date"`
}

type Consent struct {
	ID          string     `json:"id"`
	Type        string     `json:"type"`
	GivenBy     *string    `json:"given_by"`
	TextVersion string     `json:"text_version"`
	GivenAt     time.Time  `json:"given_at"`
	RevokedAt   *time.Time `json:"revoked_at"`
}

type NewLesson struct {
	EnrollmentID string
	LessonDate   time.Time
	Language     string
}

type Lesson struct {
	ID           string `json:"id"`
	EnrollmentID string `json:"enrollment_id"`
	LessonDate   string `json:"lesson_date"`
	Language     string `json:"language"`
	Status       string `json:"status"`
}
