package services

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"path"
	"slices"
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
	RetryLesson(context.Context, string, models.User) (models.LessonProcessingData, error)
	CorrectLessonSpeakers(context.Context, string, []models.TranscriptSpeaker, models.User) (models.LessonProcessingData, error)
	RetryLessonReport(context.Context, string, models.User) (processing.WriteReportsJob, error)
	RecordReportQueued(context.Context, string, time.Time) error
	FailLesson(context.Context, string, string) error
	ListLessons(context.Context, models.User, string) ([]models.Lesson, error)
	GetLesson(context.Context, string, models.User) (models.Lesson, error)
	GetLessonTranscript(context.Context, string, models.User) (models.LessonTranscript, error)
	GetLessonAnalysis(context.Context, string, models.User) (models.LessonAnalysis, error)
	GetLessonReport(context.Context, string, models.User) (models.LessonReport, error)
	UpdateLessonTopicAssessment(context.Context, string, string, string, models.User) (models.LessonAnalysis, error)
	LessonAudioObjectKey(context.Context, string, models.User) (string, error)
}

type LessonObjectStore interface {
	PresignedPut(context.Context, string, time.Duration) (*url.URL, error)
	PresignedGet(context.Context, string, time.Duration) (*url.URL, error)
	Stat(context.Context, string) (storage.ObjectInfo, error)
	Remove(context.Context, string) error
	RemovePrefix(context.Context, string) error
}

type LessonTaskPublisher interface {
	PublishProcessLesson(context.Context, processing.ProcessLessonJob) error
	PublishWriteReports(context.Context, processing.WriteReportsJob) error
}

type LessonService struct {
	users     CurrentUserProvider
	lessons   LessonRepository
	objects   LessonObjectStore
	publisher LessonTaskPublisher
	now       func() time.Time
}

type LessonAudioResponse struct {
	URL       string    `json:"url"`
	ExpiresAt time.Time `json:"expires_at"`
}

type CorrectSpeakersInput struct {
	Speakers []models.TranscriptSpeaker `json:"speakers"`
}

type UpdateTopicAssessmentInput struct {
	Status string `json:"status"`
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

	if err := s.publishProcessingJob(ctx, data); err != nil {
		if updateErr := s.lessons.FailLesson(ctx, data.Lesson.ID, "Unable to queue lesson processing"); updateErr != nil {
			return models.Lesson{}, errors.Join(
				err,
				fmt.Errorf("mark lesson processing as failed: %w", updateErr),
			)
		}
		return models.Lesson{}, err
	}
	return data.Lesson, nil
}

func (s *LessonService) List(ctx context.Context, accessToken, status string) ([]models.Lesson, error) {
	user, err := s.user(ctx, accessToken, "teacher", "student", "parent")
	if err != nil {
		return nil, err
	}
	status = strings.TrimSpace(status)
	if status != "" && status != "uploaded" && status != "queued" && status != "processing" &&
		status != "completed" && status != "failed" {
		return nil, ErrInvalidInput
	}
	lessons, err := s.lessons.ListLessons(ctx, user, status)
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

func (s *LessonService) Transcript(ctx context.Context, accessToken, lessonID string) (models.LessonTranscript, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.LessonTranscript{}, err
	}
	transcript, err := s.lessons.GetLessonTranscript(ctx, strings.TrimSpace(lessonID), teacher)
	if errors.Is(err, models.ErrNotFound) {
		return models.LessonTranscript{}, err
	}
	if err != nil {
		return models.LessonTranscript{}, errors.Join(ErrLessonDependency, err)
	}
	return transcript, nil
}

func (s *LessonService) Analysis(ctx context.Context, accessToken, lessonID string) (models.LessonAnalysis, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.LessonAnalysis{}, err
	}
	analysis, err := s.lessons.GetLessonAnalysis(ctx, strings.TrimSpace(lessonID), teacher)
	if errors.Is(err, models.ErrNotFound) {
		return models.LessonAnalysis{}, err
	}
	if err != nil {
		return models.LessonAnalysis{}, errors.Join(ErrLessonDependency, err)
	}
	return analysis, nil
}

func (s *LessonService) Report(ctx context.Context, accessToken, lessonID string) (models.LessonReport, error) {
	user, err := s.user(ctx, accessToken, "student", "parent")
	if err != nil {
		return models.LessonReport{}, err
	}
	report, err := s.lessons.GetLessonReport(ctx, strings.TrimSpace(lessonID), user)
	if errors.Is(err, models.ErrNotFound) {
		return models.LessonReport{}, err
	}
	if err != nil {
		return models.LessonReport{}, errors.Join(ErrLessonDependency, err)
	}
	return report, nil
}

func (s *LessonService) UpdateTopicAssessment(
	ctx context.Context,
	accessToken, lessonID, topicID, status string,
) (models.LessonAnalysis, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.LessonAnalysis{}, err
	}
	if _, _, ok := models.TopicAssessment(status); !ok {
		return models.LessonAnalysis{}, ErrInvalidAssessmentStatus
	}
	analysis, err := s.lessons.UpdateLessonTopicAssessment(
		ctx, strings.TrimSpace(lessonID), strings.TrimSpace(topicID), status, teacher,
	)
	if errors.Is(err, models.ErrNotFound) {
		return models.LessonAnalysis{}, err
	}
	if err != nil {
		return models.LessonAnalysis{}, errors.Join(ErrLessonDependency, err)
	}
	return analysis, nil
}

func (s *LessonService) AudioURL(ctx context.Context, accessToken, lessonID string) (LessonAudioResponse, error) {
	user, err := s.user(ctx, accessToken, "teacher", "student")
	if err != nil {
		return LessonAudioResponse{}, err
	}
	objectKey, err := s.lessons.LessonAudioObjectKey(ctx, strings.TrimSpace(lessonID), user)
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentRequired) {
		return LessonAudioResponse{}, err
	}
	if err != nil {
		return LessonAudioResponse{}, errors.Join(ErrLessonDependency, err)
	}
	const lifetime = 15 * time.Minute
	url, err := s.objects.PresignedGet(ctx, objectKey, lifetime)
	if err != nil {
		return LessonAudioResponse{}, fmt.Errorf("%w: create signed audio URL: %v", ErrLessonDependency, err)
	}
	return LessonAudioResponse{URL: url.String(), ExpiresAt: s.now().UTC().Add(lifetime)}, nil
}

func (s *LessonService) Retry(ctx context.Context, accessToken, lessonID string) (models.Lesson, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.Lesson{}, err
	}
	data, err := s.lessons.RetryLesson(ctx, strings.TrimSpace(lessonID), teacher)
	return s.requeue(ctx, data, err)
}

// CorrectSpeakers changes who is the teacher and who is the student in the transcript and starts
// the analysis again. The worker takes the recognised speech from its checkpoint.
func (s *LessonService) CorrectSpeakers(
	ctx context.Context, accessToken, lessonID string, input CorrectSpeakersInput,
) (models.Lesson, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.Lesson{}, err
	}
	labels := make(map[string]bool, len(input.Speakers))
	for _, speaker := range input.Speakers {
		if speaker.Label == "" || labels[speaker.Label] || speaker.Role != "teacher" && speaker.Role != "student" {
			return models.Lesson{}, models.ErrInvalidSpeakers
		}
		labels[speaker.Label] = true
	}
	if len(labels) == 0 {
		return models.Lesson{}, models.ErrInvalidSpeakers
	}
	data, err := s.lessons.CorrectLessonSpeakers(ctx, strings.TrimSpace(lessonID), input.Speakers, teacher)
	return s.requeue(ctx, data, err)
}

// RetryReport orders the report again without a new analysis.
func (s *LessonService) RetryReport(ctx context.Context, accessToken, lessonID string) (models.Lesson, error) {
	teacher, err := s.teacher(ctx, accessToken)
	if err != nil {
		return models.Lesson{}, err
	}
	job, err := s.lessons.RetryLessonReport(ctx, strings.TrimSpace(lessonID), teacher)
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentRequired) || errors.Is(err, models.ErrReportNotRetryable) {
		return models.Lesson{}, err
	}
	if err != nil {
		return models.Lesson{}, errors.Join(ErrLessonDependency, err)
	}
	job.MessageID, err = newUUID()
	if err != nil {
		return models.Lesson{}, fmt.Errorf("%w: generate report task ID: %v", ErrLessonDependency, err)
	}
	job.SchemaVersion, job.Type, job.CreatedAt = "1.2", "write_reports", s.now().UTC()
	if err := s.publisher.PublishWriteReports(ctx, job); err != nil {
		return models.Lesson{}, fmt.Errorf("%w: publish lesson reports task: %v", ErrLessonDependency, err)
	}
	if err := s.lessons.RecordReportQueued(ctx, job.LessonID, job.CreatedAt); err != nil {
		return models.Lesson{}, errors.Join(ErrLessonDependency, err)
	}
	return s.Get(ctx, accessToken, lessonID)
}

func (s *LessonService) requeue(ctx context.Context, data models.LessonProcessingData, err error) (models.Lesson, error) {
	if errors.Is(err, models.ErrLessonUploadUnavailable) {
		return models.Lesson{}, ErrLessonNotRetryable
	}
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentRequired) || errors.Is(err, models.ErrInvalidSpeakers) {
		return models.Lesson{}, err
	}
	if err != nil {
		return models.Lesson{}, errors.Join(ErrLessonDependency, err)
	}
	if err := s.publishProcessingJob(ctx, data); err != nil {
		if updateErr := s.lessons.FailLesson(ctx, data.Lesson.ID, "Unable to queue lesson processing"); updateErr != nil {
			return models.Lesson{}, errors.Join(
				err,
				fmt.Errorf("mark lesson processing as failed: %w", updateErr),
			)
		}
		return models.Lesson{}, err
	}
	return data.Lesson, nil
}

func (s *LessonService) publishProcessingJob(ctx context.Context, data models.LessonProcessingData) error {
	confirmedTopics := make([]processing.ConfirmedTopic, 0, len(data.ConfirmedTopics))
	for _, topic := range data.ConfirmedTopics {
		confirmedTopics = append(confirmedTopics, processing.ConfirmedTopic{TopicID: topic.ID, Title: topic.Title})
	}
	materials := make([]processing.LessonMaterial, 0, len(data.Materials))
	for _, material := range data.Materials {
		materials = append(materials, processing.LessonMaterial{ObjectKey: material.ObjectKey, FileName: material.FileName})
	}
	var speakers []processing.TranscriptSpeaker
	for _, speaker := range data.Speakers {
		speakers = append(speakers, processing.TranscriptSpeaker{Label: speaker.Label, Role: speaker.Role})
	}
	job := processing.ProcessLessonJob{
		MessageID:       data.Lesson.ID,
		SchemaVersion:   "1.2",
		CreatedAt:       s.now().UTC(),
		Type:            "process_lesson",
		LessonID:        data.Lesson.ID,
		AudioObjectKey:  data.ObjectKey,
		Language:        data.Lesson.Language,
		Materials:       materials,
		ConfirmedTopics: confirmedTopics,
		Participants: []processing.Participant{
			{Name: data.TeacherName, Label: models.TeacherLabel},
			{Name: data.StudentName, Label: models.StudentLabel},
		},
		Denoise:  data.Lesson.DenoiseEnabled,
		Speakers: speakers,
	}
	if err := s.publisher.PublishProcessLesson(ctx, job); err != nil {
		return fmt.Errorf("%w: publish lesson processing task: %v", ErrLessonDependency, err)
	}
	return nil
}

func (s *LessonService) teacher(ctx context.Context, accessToken string) (models.User, error) {
	return s.user(ctx, accessToken, "teacher")
}

func (s *LessonService) user(ctx context.Context, accessToken string, roles ...string) (models.User, error) {
	if accessToken == "" {
		return models.User{}, ErrUnauthorized
	}
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if !slices.Contains(roles, user.Role) {
		return models.User{}, ErrForbidden
	}
	return user, nil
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
