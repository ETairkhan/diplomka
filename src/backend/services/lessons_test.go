package services

import (
	"context"
	"errors"
	"net/url"
	"testing"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
	"knowledge-control/backend/storage"
)

func TestLessonCreationRequiresProcessingConsent(t *testing.T) {
	repository := &fakeLessonRepository{err: models.ErrConsentRequired}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{
			ID: "teacher-id", OrganizationID: "organization-id", Role: "teacher",
		}},
		repository,
		&fakeLessonObjects{},
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatalf("create lesson service: %v", err)
	}

	_, err = service.Create(context.Background(), "teacher-token", CreateLessonInput{
		EnrollmentID: "enrollment-id",
		LessonDate:   "2026-12-22",
		Language:     "en",
		FileName:     "lesson.mp4",
		FileSize:     100,
	})
	if !errors.Is(err, models.ErrConsentRequired) {
		t.Fatalf("expected missing processing consent to block lesson creation, got %v", err)
	}
	if repository.calls != 1 {
		t.Fatalf("expected repository call after valid input, got %d", repository.calls)
	}
}

func TestLessonCreationRequiresTeacherAndValidInput(t *testing.T) {
	repository := &fakeLessonRepository{}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "parent-id", Role: "parent"}},
		repository,
		&fakeLessonObjects{},
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatalf("create lesson service: %v", err)
	}
	input := CreateLessonInput{
		EnrollmentID: "enrollment-id", LessonDate: "2026-12-22", Language: "en",
		FileName: "lesson.mp4", FileSize: 100,
	}
	if _, err := service.Create(context.Background(), "parent-token", input); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected non-teacher to be forbidden, got %v", err)
	}
	if repository.calls != 0 {
		t.Fatalf("repository called for non-teacher %d times", repository.calls)
	}

	teacherService, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}},
		repository,
		&fakeLessonObjects{},
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatalf("create teacher lesson service: %v", err)
	}
	input.LessonDate = "not-a-date"
	if _, err := teacherService.Create(context.Background(), "teacher-token", input); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid date to be rejected, got %v", err)
	}
	if repository.calls != 0 {
		t.Fatalf("repository called for invalid lesson %d times", repository.calls)
	}
}

func TestCreateLessonReturnsShortLivedUploadURLAndStoresDenoiseChoice(t *testing.T) {
	denoise := false
	repository := &fakeLessonRepository{}
	objects := &fakeLessonObjects{uploadURL: "http://localhost:9000/signed"}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}},
		repository,
		objects,
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatal(err)
	}

	upload, err := service.Create(context.Background(), "teacher-token", CreateLessonInput{
		EnrollmentID:   "enrollment-id",
		LessonDate:     "2026-12-22",
		Language:       "mixed",
		DenoiseEnabled: &denoise,
		FileName:       "lesson.MOV",
		FileSize:       2048,
	})
	if err != nil {
		t.Fatalf("create lesson upload: %v", err)
	}
	if upload.Method != "PUT" || upload.UploadURL != objects.uploadURL ||
		upload.Headers["Content-Type"] != "video/quicktime" || upload.Lesson.Status != "uploaded" {
		t.Fatalf("unexpected presigned upload response: %#v", upload)
	}
	if repository.created.DenoiseEnabled || repository.created.FileName != "lesson.MOV" ||
		repository.created.SizeBytes != 2048 || repository.created.Language != "mixed" {
		t.Fatalf("lesson metadata did not preserve request values: %#v", repository.created)
	}
	if objects.presignKey != repository.created.ObjectKey || objects.presignTTL != LessonUploadLifetime {
		t.Fatalf("presign request did not match persisted object: key=%q ttl=%s", objects.presignKey, objects.presignTTL)
	}
}

func TestCreateLessonRejectsUnsupportedAndOversizedAudio(t *testing.T) {
	repository := &fakeLessonRepository{}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}},
		repository,
		&fakeLessonObjects{},
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatal(err)
	}
	input := CreateLessonInput{
		EnrollmentID: "enrollment-id", LessonDate: "2026-12-22", Language: "en",
		FileName: "lesson.avi", FileSize: 100,
	}
	if _, err := service.Create(context.Background(), "teacher-token", input); !errors.Is(err, ErrUnsupportedLessonFile) {
		t.Fatalf("expected unsupported file error, got %v", err)
	}
	input.FileName = "lesson.mp4"
	input.FileSize = MaxLessonFileSize + 1
	if _, err := service.Create(context.Background(), "teacher-token", input); !errors.Is(err, ErrLessonFileTooLarge) {
		t.Fatalf("expected oversized file error, got %v", err)
	}
	if repository.calls != 0 {
		t.Fatalf("invalid upload reached repository %d times", repository.calls)
	}
}

func TestCompleteLessonUploadVerifiesObjectAndPublishesProcessingJob(t *testing.T) {
	repository := &fakeLessonRepository{
		uploadRecord: models.LessonUploadRecord{
			Lesson:    models.Lesson{ID: "lesson-id", Language: "ru", DenoiseEnabled: false},
			ObjectKey: "lessons/object/original.mp3", FileName: "lesson.mp3",
			ContentType: "audio/mpeg", SizeBytes: 512,
		},
		processingData: models.LessonProcessingData{
			Lesson:    models.Lesson{ID: "lesson-id", Language: "ru", DenoiseEnabled: false, Status: "queued"},
			ObjectKey: "lessons/object/original.mp3", TeacherName: "Teacher One", StudentName: "Student One",
			ConfirmedTopics: []models.ConfirmedLessonTopic{{ID: "topic-id", Title: "Fractions"}},
		},
		shouldPublish: true,
	}
	objects := &fakeLessonObjects{object: storage.ObjectInfo{Size: 512, ContentType: "audio/mpeg"}}
	publisher := &fakeLessonPublisher{}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}},
		repository,
		objects,
		publisher,
	)
	if err != nil {
		t.Fatal(err)
	}
	lesson, err := service.CompleteUpload(context.Background(), "teacher-token", "lesson-id")
	if err != nil {
		t.Fatalf("complete lesson upload: %v", err)
	}
	if lesson.Status != "queued" || publisher.job.Type != "process_lesson" ||
		publisher.job.AudioObjectKey != repository.uploadRecord.ObjectKey ||
		publisher.job.Denoise || publisher.job.Language != "ru" ||
		len(publisher.job.ConfirmedTopics) != 1 || publisher.job.ConfirmedTopics[0].Title != "Fractions" ||
		len(publisher.job.Participants) != 2 || publisher.job.Participants[0].Label != "Teacher" {
		t.Fatalf("unexpected completed lesson processing state: lesson=%#v job=%#v", lesson, publisher.job)
	}
}

func TestCompleteLessonUploadRejectsMismatchedObjectAndRemovesIt(t *testing.T) {
	repository := &fakeLessonRepository{
		uploadRecord: models.LessonUploadRecord{
			Lesson:    models.Lesson{ID: "lesson-id"},
			ObjectKey: "lessons/object/original.mp4", SizeBytes: 100,
			ContentType: "video/mp4",
		},
	}
	objects := &fakeLessonObjects{object: storage.ObjectInfo{Size: 99, ContentType: "video/mp4"}}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}},
		repository,
		objects,
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.CompleteUpload(context.Background(), "teacher-token", "lesson-id"); !errors.Is(err, ErrLessonUploadMismatch) {
		t.Fatalf("expected file mismatch error, got %v", err)
	}
	if objects.removedKey != repository.uploadRecord.ObjectKey || repository.completeCalls != 0 {
		t.Fatalf("mismatched object was not removed before completion: removed=%q complete=%d", objects.removedKey, repository.completeCalls)
	}
}

func TestCompleteLessonUploadDoesNotDeleteAlreadyQueuedAudioWhenConsentIsRevoked(t *testing.T) {
	for _, status := range []string{"uploaded", "queued"} {
		t.Run(status, func(t *testing.T) {
			repository := &fakeLessonRepository{
				uploadRecord: models.LessonUploadRecord{
					Lesson:    models.Lesson{ID: "lesson-id", Status: status},
					ObjectKey: "lessons/object/original.mp4", SizeBytes: 100,
					ContentType: "video/mp4",
				},
				completeErr: models.ErrConsentRequired,
			}
			objects := &fakeLessonObjects{object: storage.ObjectInfo{Size: 100, ContentType: "video/mp4"}}
			service, err := NewLessonService(
				fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}},
				repository,
				objects,
				&fakeLessonPublisher{},
			)
			if err != nil {
				t.Fatal(err)
			}

			if _, err := service.CompleteUpload(context.Background(), "teacher-token", "lesson-id"); !errors.Is(err, models.ErrConsentRequired) {
				t.Fatalf("expected revoked consent error, got %v", err)
			}
			if status == "uploaded" && objects.removedKey != repository.uploadRecord.ObjectKey {
				t.Fatalf("unconsented uploaded object was not removed: %q", objects.removedKey)
			}
			if status == "queued" && objects.removedKey != "" {
				t.Fatalf("already queued audio was deleted after consent revocation: %q", objects.removedKey)
			}
		})
	}
}

func TestLessonListValidatesStatusAndPassesTeacherScope(t *testing.T) {
	repository := &fakeLessonRepository{}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}},
		repository,
		&fakeLessonObjects{},
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatal(err)
	}

	lessons, err := service.List(context.Background(), "teacher-token", "queued")
	if err != nil {
		t.Fatalf("list queued lessons: %v", err)
	}
	if repository.listCalls != 1 || repository.listStatus != "queued" ||
		repository.listTeacher.ID != "teacher-id" || repository.listTeacher.OrganizationID != "org-id" {
		t.Fatalf("list did not pass validated status and authenticated teacher: %#v", repository)
	}
	if len(lessons) != 1 || lessons[0].Status != "queued" {
		t.Fatalf("unexpected lesson list: %#v", lessons)
	}

	if _, err := service.List(context.Background(), "teacher-token", "unknown"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid status to be rejected, got %v", err)
	}
	if repository.listCalls != 1 {
		t.Fatalf("invalid status reached repository; calls=%d", repository.listCalls)
	}
}

type fakeLessonRepository struct {
	err            error
	completeErr    error
	calls          int
	listCalls      int
	listStatus     string
	listTeacher    models.User
	created        models.NewLesson
	uploadRecord   models.LessonUploadRecord
	processingData models.LessonProcessingData
	shouldPublish  bool
	completeCalls  int
}

func (f *fakeLessonRepository) CreateLesson(_ context.Context, input models.NewLesson, _ models.User) (models.Lesson, error) {
	f.calls++
	if f.err != nil {
		return models.Lesson{}, f.err
	}
	f.created = input
	return models.Lesson{
		ID: "lesson-id", EnrollmentID: input.EnrollmentID, LessonDate: input.LessonDate.Format("2006-01-02"),
		Language: input.Language, Status: "uploaded", DenoiseEnabled: input.DenoiseEnabled,
	}, nil
}

func (f *fakeLessonRepository) LessonUpload(context.Context, string, models.User) (models.LessonUploadRecord, error) {
	return f.uploadRecord, f.err
}

func (f *fakeLessonRepository) CompleteLessonUpload(context.Context, string, models.User) (models.LessonProcessingData, bool, error) {
	f.completeCalls++
	if f.completeErr != nil {
		return models.LessonProcessingData{}, false, f.completeErr
	}
	return f.processingData, f.shouldPublish, f.err
}

func (*fakeLessonRepository) FailLesson(context.Context, string, string) error {
	return nil
}

func (f *fakeLessonRepository) ListLessons(_ context.Context, teacher models.User, status string) ([]models.Lesson, error) {
	f.listCalls++
	f.listTeacher = teacher
	f.listStatus = status
	return []models.Lesson{{ID: "lesson-id", Status: "queued"}}, nil
}

func (*fakeLessonRepository) GetLesson(context.Context, string, models.User) (models.Lesson, error) {
	return models.Lesson{}, nil
}

type fakeLessonObjects struct {
	uploadURL  string
	presignKey string
	presignTTL time.Duration
	object     storage.ObjectInfo
	statErr    error
	removedKey string
}

func (f *fakeLessonObjects) PresignedPut(_ context.Context, key string, ttl time.Duration) (*url.URL, error) {
	f.presignKey = key
	f.presignTTL = ttl
	if f.uploadURL == "" {
		f.uploadURL = "http://minio.test/upload"
	}
	return url.Parse(f.uploadURL)
}

func (f *fakeLessonObjects) Stat(context.Context, string) (storage.ObjectInfo, error) {
	return f.object, f.statErr
}

func (f *fakeLessonObjects) Remove(_ context.Context, key string) error {
	f.removedKey = key
	return nil
}

type fakeLessonPublisher struct {
	job processing.ProcessLessonJob
	err error
}

func (f *fakeLessonPublisher) PublishProcessLesson(_ context.Context, job processing.ProcessLessonJob) error {
	f.job = job
	return f.err
}
