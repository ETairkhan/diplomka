package models

import "errors"

var (
	ErrNotFound         = errors.New("record not found")
	ErrEmailAlreadyUsed = errors.New("email already registered")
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
