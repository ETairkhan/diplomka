package models

import (
	"errors"
	"time"
)

var (
	ErrNotFound              = errors.New("record not found")
	ErrEmailAlreadyUsed      = errors.New("email already registered")
	ErrInvitationUnavailable = errors.New("invitation is expired or already used")
	ErrStudentUnavailable    = errors.New("student is unavailable for invitation")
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
