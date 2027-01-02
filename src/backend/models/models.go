package models

import (
	"errors"
	"time"
)

var (
	ErrNotFound                = errors.New("record not found")
	ErrInvalidSpeakers         = errors.New("speaker roles are invalid")
	ErrReportNotRetryable      = errors.New("lesson report can not be ordered again")
	ErrEmailAlreadyUsed        = errors.New("email already registered")
	ErrInvitationUnavailable   = errors.New("invitation is expired or already used")
	ErrStudentUnavailable      = errors.New("student is unavailable for invitation")
	ErrInvitationNotResendable = errors.New("invitation cannot be resent")
	ErrSubjectAlreadyExists    = errors.New("subject already exists in organization")
	ErrTopicNotConfirmable     = errors.New("topic cannot be confirmed")
	ErrConsentRequired         = errors.New("active processing consent is required")
	ErrConsentNotFound         = errors.New("active consent not found")
	ErrLessonUploadUnavailable = errors.New("lesson upload cannot be completed")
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

type OrganizationSettings struct {
	ID                  string  `json:"id"`
	Name                string  `json:"name"`
	Type                string  `json:"type"`
	StudentPauseSeconds float64 `json:"student_pause_seconds"`
}

type OrganizationSettingsPatch struct {
	Name                *string  `json:"name,omitempty"`
	Type                *string  `json:"type,omitempty"`
	StudentPauseSeconds *float64 `json:"student_pause_seconds,omitempty"`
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

type NewSubject struct {
	OrganizationID string
	Name           string
}

type Subject struct {
	ID             string    `json:"id"`
	OrganizationID string    `json:"organization_id"`
	Name           string    `json:"name"`
	CreatedAt      time.Time `json:"created_at"`
}

type NewEnrollment struct {
	StudentID        string
	TeacherID        string
	SubjectID        string
	TeachingLanguage string
}

type Enrollment struct {
	ID               string    `json:"id"`
	StudentID        string    `json:"student_id"`
	TeacherID        string    `json:"teacher_id"`
	SubjectID        string    `json:"subject_id"`
	TeachingLanguage string    `json:"teaching_language"`
	StartedAt        time.Time `json:"started_at"`
}

type Material struct {
	ID              string    `json:"id"`
	SubjectID       string    `json:"subject_id"`
	UploadedBy      *string   `json:"uploaded_by,omitempty"`
	FileName        string    `json:"file_name"`
	ObjectKey       string    `json:"-"`
	SizeBytes       int64     `json:"size_bytes"`
	Status          string    `json:"status"`
	ProcessingStage *string   `json:"processing_stage,omitempty"`
	ProcessingState *string   `json:"processing_state,omitempty"`
	ErrorMessage    *string   `json:"error_message,omitempty"`
	ReplacedByID    *string   `json:"replaced_by_id,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
}

type NewMaterial struct {
	SubjectID  string
	UploadedBy string
	FileName   string
	ObjectKey  string
	SizeBytes  int64
}

type Topic struct {
	ID               string     `json:"id"`
	SubjectID        string     `json:"subject_id"`
	Name             string     `json:"name"`
	Description      *string    `json:"description,omitempty"`
	Location         *string    `json:"location,omitempty"`
	Status           string     `json:"status"`
	Source           string     `json:"source"`
	SourceMaterialID *string    `json:"source_material_id,omitempty"`
	MergedIntoID     *string    `json:"merged_into_id,omitempty"`
	ConfirmedBy      *string    `json:"confirmed_by,omitempty"`
	ConfirmedAt      *time.Time `json:"confirmed_at,omitempty"`
}

type NewTopic struct {
	SubjectID        string
	Name             string
	Description      string
	Location         string
	SourceMaterialID string
	CreatedBy        string
}

type StudentSubject struct {
	ID               string `json:"id"`
	EnrollmentID     string `json:"enrollment_id"`
	Name             string `json:"name"`
	TeachingLanguage string `json:"teaching_language"`
	TeacherName      string `json:"teacher_name"`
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
	OrganizationID string  `json:"-"`
	Email          string  `json:"email"`
	Role           string  `json:"role"`
	Organization   string  `json:"org_name"`
	InviterName    string  `json:"inviter_name"`
	StudentName    *string `json:"student_name,omitempty"`
	// AccountExists is true for a parent who already has an account in this organization:
	// the invitation links one more child and needs the current password.
	AccountExists bool `json:"account_exists"`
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

type ProcessingMediaCleanup struct {
	LessonID  string
	ObjectKey string
}

type NewLesson struct {
	EnrollmentID   string
	LessonDate     time.Time
	Language       string
	DenoiseEnabled bool
	UploadedBy     string
	FileName       string
	ContentType    string
	SizeBytes      int64
	ObjectKey      string
}

type Lesson struct {
	ID              string    `json:"id"`
	EnrollmentID    string    `json:"enrollment_id"`
	StudentID       string    `json:"student_id"`
	SubjectID       string    `json:"subject_id"`
	LessonDate      string    `json:"lesson_date"`
	Language        string    `json:"language"`
	Status          string    `json:"status"`
	DenoiseEnabled  bool      `json:"denoise_enabled"`
	ProcessingStage *string   `json:"processing_stage,omitempty"`
	ProcessingState *string   `json:"processing_state,omitempty"`
	ErrorMessage    *string   `json:"error_message,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
}

type LessonUploadResponse struct {
	Lesson    Lesson            `json:"lesson"`
	UploadURL string            `json:"upload_url"`
	Method    string            `json:"method"`
	ExpiresAt time.Time         `json:"expires_at"`
	Headers   map[string]string `json:"headers"`
}

type LessonUploadRecord struct {
	Lesson      Lesson
	ObjectKey   string
	FileName    string
	ContentType string
	SizeBytes   int64
}

type ConfirmedLessonTopic struct {
	ID    string
	Title string
}

type LessonMaterial struct {
	FileName  string
	ObjectKey string
}

type LessonProcessingData struct {
	Lesson          Lesson
	ObjectKey       string
	TeacherName     string
	StudentName     string
	Materials       []LessonMaterial
	ConfirmedTopics []ConfirmedLessonTopic
	// Speakers are the roles corrected by the teacher, empty when nothing was corrected.
	Speakers []TranscriptSpeaker
}
