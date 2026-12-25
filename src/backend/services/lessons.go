package services

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"path"
	"strings"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
	"knowledge-control/backend/storage"
)

const (
	LessonUploadLifetime = 15 * time.Minute
	MaxLessonFileSize    = int64(2 * 1024 * 1024 * 1024)
)

type CreateLessonInput struct {
	EnrollmentID   string `json:"enrollment_id"`
	LessonDate     string `json:"lesson_date"`
	Language       string `json:"language"`
	DenoiseEnabled *bool  `json:"denoise_enabled,omitempty"`
	FileName       string `json:"file_name"`
	FileSize       int64  `json:"file_size"`
}

type LessonRepository interface {
	CreateLesson(context.Context, models.NewLesson, models.User) (models.Lesson, error)
	LessonUpload(context.Context, string, models.User) (models.LessonUploadRecord, error)
	CompleteLessonUpload(context.Context, string, models.User) (models.LessonProcessingData, bool, error)
	FailLesson(context.Context, string, string) error
	ListLessons(context.Context, models.User, string) ([]models.Lesson, error)
	GetLesson(context.Context, string, models.User) (models.Lesson, error)
}

type LessonObjectStore interface {
	PresignedPut(context.Context, string, time.Duration) (*url.URL, error)
	Stat(context.Context, string) (storage.ObjectInfo, error)
	Remove(context.Context, string) error
}

type LessonTaskPublisher interface {
	PublishProcessLesson(context.Context, processing.ProcessLessonJob) error
}

type LessonService struct {
	users     CurrentUserProvider
	lessons   LessonRepository
	objects   LessonObjectStore
	publisher LessonTaskPublisher
	now       func() time.Time
}

func NewLessonService(
	users CurrentUserProvider,
	lessons LessonRepository,
	objects LessonObjectStore,
	publisher LessonTaskPublisher,
) (*LessonService, error) {
	if users == nil || lessons == nil || objects == nil || publisher == nil {
		return nil, errors.New("lesson dependencies are required")
	}
	return &LessonService{users: users, lessons: lessons, objects: objects, publisher: publisher, now: time.Now}, nil
}

func (s *LessonService) Create(ctx context.Context, accessToken string, input CreateLessonInput) (models.LessonUploadResponse, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.LessonUploadResponse{}, err
	}

	input.EnrollmentID = strings.TrimSpace(input.EnrollmentID)
	input.LessonDate = strings.TrimSpace(input.LessonDate)
	input.Language = strings.TrimSpace(input.Language)
	input.FileName = strings.TrimSpace(strings.ReplaceAll(input.FileName, "\\", "/"))
	if input.EnrollmentID == "" || input.FileSize <= 0 || input.FileSize > MaxLessonFileSize {
		if input.FileSize > MaxLessonFileSize {
			return models.LessonUploadResponse{}, ErrLessonFileTooLarge
		}
		return models.LessonUploadResponse{}, ErrInvalidInput
	}
	lessonDate, err := time.Parse("2006-01-02", input.LessonDate)
	if err != nil || input.Language != "en" && input.Language != "ru" && input.Language != "mixed" {
		return models.LessonUploadResponse{}, ErrInvalidInput
	}
	fileName, contentType, extension, err := validateLessonFileName(input.FileName)
	if err != nil {
		return models.LessonUploadResponse{}, err
	}
	denoiseEnabled := true
	if input.DenoiseEnabled != nil {
		denoiseEnabled = *input.DenoiseEnabled
	}

	objectID, err := newUUID()
	if err != nil {
		return models.LessonUploadResponse{}, fmt.Errorf("%w: generate audio object ID: %v", ErrLessonDependency, err)
	}
	objectKey := "lessons/" + objectID + "/original" + extension
	expiresAt := s.now().Add(LessonUploadLifetime)
	uploadURL, err := s.objects.PresignedPut(ctx, objectKey, LessonUploadLifetime)
	if err != nil {
		return models.LessonUploadResponse{}, fmt.Errorf("%w: create signed upload URL: %v", ErrLessonDependency, err)
	}

	lesson, err := s.lessons.CreateLesson(ctx, models.NewLesson{
		EnrollmentID:   input.EnrollmentID,
		LessonDate:     lessonDate,
		Language:       input.Language,
		DenoiseEnabled: denoiseEnabled,
		UploadedBy:     teacher.ID,
		FileName:       fileName,
		ContentType:    contentType,
		SizeBytes:      input.FileSize,
		ObjectKey:      objectKey,
	}, teacher)
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentRequired) {
		return models.LessonUploadResponse{}, err
	}
	if err != nil {
		return models.LessonUploadResponse{}, errors.Join(ErrLessonDependency, err)
	}
	return models.LessonUploadResponse{
		Lesson:    lesson,
		UploadURL: uploadURL.String(),
		Method:    "PUT",
		ExpiresAt: expiresAt,
		Headers:   map[string]string{"Content-Type": contentType},
	}, nil
}

func (s *LessonService) CompleteUpload(ctx context.Context, accessToken, lessonID string) (models.Lesson, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.Lesson{}, err
	}
	upload, err := s.lessons.LessonUpload(ctx, strings.TrimSpace(lessonID), teacher)
	if errors.Is(err, models.ErrNotFound) {
		return models.Lesson{}, err
	}
	if err != nil {
		return models.Lesson{}, errors.Join(ErrLessonDependency, err)
	}
	object, err := s.objects.Stat(ctx, upload.ObjectKey)
	if errors.Is(err, storage.ErrObjectNotFound) {
		return models.Lesson{}, ErrLessonUploadIncomplete
	}
	if err != nil {
		return models.Lesson{}, fmt.Errorf("%w: inspect uploaded audio: %v", ErrLessonDependency, err)
	}
	if object.Size > MaxLessonFileSize {
		if removeErr := s.objects.Remove(ctx, upload.ObjectKey); removeErr != nil {
			return models.Lesson{}, fmt.Errorf("%w: remove oversized audio object: %v", ErrLessonDependency, removeErr)
		}
		return models.Lesson{}, ErrLessonFileTooLarge
	}
	if object.Size != upload.SizeBytes || object.ContentType != upload.ContentType {
		if removeErr := s.objects.Remove(ctx, upload.ObjectKey); removeErr != nil {
			return models.Lesson{}, fmt.Errorf("%w: remove invalid audio object: %v", ErrLessonDependency, removeErr)
		}
		return models.Lesson{}, ErrLessonUploadMismatch
	}

	data, shouldPublish, err := s.lessons.CompleteLessonUpload(ctx, strings.TrimSpace(lessonID), teacher)
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentRequired) {
		if errors.Is(err, models.ErrConsentRequired) && upload.Lesson.Status == "uploaded" {
			if removeErr := s.objects.Remove(ctx, upload.ObjectKey); removeErr != nil {
				return models.Lesson{}, fmt.Errorf("%w: remove audio after consent was revoked: %v", ErrLessonDependency, removeErr)
			}
		}
		return models.Lesson{}, err
	}
	if err != nil {
		return models.Lesson{}, errors.Join(ErrLessonDependency, err)
	}
	if !shouldPublish {
		return data.Lesson, nil
	}

	confirmedTopics := make([]processing.ConfirmedTopic, 0, len(data.ConfirmedTopics))
	for _, topic := range data.ConfirmedTopics {
		confirmedTopics = append(confirmedTopics, processing.ConfirmedTopic{TopicID: topic.ID, Title: topic.Title})
	}
	job := processing.ProcessLessonJob{
		MessageID:       data.Lesson.ID,
		SchemaVersion:   "1.1",
		CreatedAt:       s.now().UTC(),
		Type:            "process_lesson",
		LessonID:        data.Lesson.ID,
		AudioObjectKey:  data.ObjectKey,
		Language:        data.Lesson.Language,
		ConfirmedTopics: confirmedTopics,
		Participants: []processing.Participant{
			{Name: data.TeacherName, Label: "Teacher"},
			{Name: data.StudentName, Label: "Student 1"},
		},
		Denoise: data.Lesson.DenoiseEnabled,
	}
	if err := s.publisher.PublishProcessLesson(ctx, job); err != nil {
		if updateErr := s.lessons.FailLesson(ctx, data.Lesson.ID, "Unable to queue lesson processing"); updateErr != nil {
			return models.Lesson{}, errors.Join(
				fmt.Errorf("%w: publish lesson processing task: %v", ErrLessonDependency, err),
				fmt.Errorf("mark lesson processing as failed: %w", updateErr),
			)
		}
		return models.Lesson{}, fmt.Errorf("%w: publish lesson processing task: %v", ErrLessonDependency, err)
	}
	return data.Lesson, nil
}

func (s *LessonService) List(ctx context.Context, accessToken, status string) ([]models.Lesson, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	status = strings.TrimSpace(status)
	if status != "" && status != "uploaded" && status != "queued" && status != "processing" &&
		status != "completed" && status != "failed" {
		return nil, ErrInvalidInput
	}
	lessons, err := s.lessons.ListLessons(ctx, teacher, status)
	if err != nil {
		return nil, errors.Join(ErrLessonDependency, err)
	}
	if lessons == nil {
		return []models.Lesson{}, nil
	}
	return lessons, nil
}

func (s *LessonService) Get(ctx context.Context, accessToken, lessonID string) (models.Lesson, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.Lesson{}, err
	}
	lesson, err := s.lessons.GetLesson(ctx, strings.TrimSpace(lessonID), teacher)
	if errors.Is(err, models.ErrNotFound) {
		return models.Lesson{}, err
	}
	if err != nil {
		return models.Lesson{}, errors.Join(ErrLessonDependency, err)
	}
	return lesson, nil
}

func (s *LessonService) teacher(ctx context.Context, accessToken string) (models.User, error) {
	if accessToken == "" {
		return models.User{}, ErrUnauthorized
	}
	teacher, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if teacher.Role != "teacher" {
		return models.User{}, ErrForbidden
	}
	return teacher, nil
}

func validateLessonFileName(name string) (string, string, string, error) {
	name = path.Base(name)
	if name == "." || name == "" || len(name) > 255 {
		return "", "", "", ErrInvalidInput
	}
	extension := strings.ToLower(path.Ext(name))
	contentType, ok := map[string]string{
		".mp4":  "video/mp4",
		".mov":  "video/quicktime",
		".mkv":  "video/x-matroska",
		".webm": "video/webm",
		".mp3":  "audio/mpeg",
		".wav":  "audio/wav",
		".m4a":  "audio/mp4",
		".ogg":  "audio/ogg",
	}[extension]
	if !ok {
		return "", "", "", ErrUnsupportedLessonFile
	}
	return name, contentType, extension, nil
}
