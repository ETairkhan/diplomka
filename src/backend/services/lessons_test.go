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
			Materials: []models.LessonMaterial{
				{ObjectKey: "subjects/math/materials/material-1.pdf", FileName: "Algebra.pdf"},
			},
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
	if lesson.Status != "queued" || publisher.job.Type != "process_lesson" || publisher.job.SchemaVersion != "1.2" ||
		publisher.job.AudioObjectKey != repository.uploadRecord.ObjectKey ||
		publisher.job.Denoise || publisher.job.Language != "ru" ||
		len(publisher.job.Materials) != 1 ||
		publisher.job.Materials[0].ObjectKey != "subjects/math/materials/material-1.pdf" ||
		publisher.job.Materials[0].FileName != "Algebra.pdf" ||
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

func TestLessonAudioURLIsShortLivedAndForTeacherAndStudent(t *testing.T) {
	repository := &fakeLessonRepository{audioObjectKey: "lessons/lesson-id/original.mp3"}
	objects := &fakeLessonObjects{downloadURL: "https://minio.test/signed-audio"}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}},
		repository,
		objects,
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 27, 10, 0, 0, 0, time.UTC)
	service.now = func() time.Time { return now }
	audio, err := service.AudioURL(context.Background(), "teacher-token", "lesson-id")
	if err != nil {
		t.Fatalf("get signed lesson audio URL: %v", err)
	}
	if audio.URL != objects.downloadURL || !audio.ExpiresAt.Equal(now.Add(15*time.Minute)) ||
		objects.presignKey != repository.audioObjectKey || objects.downloadTTL != 15*time.Minute {
		t.Fatalf("unexpected signed audio URL: response=%+v object=%+v", audio, objects)
	}

	service.users = fixedCurrentUsers{user: models.User{ID: "student-id", Role: "student"}}
	if _, err := service.AudioURL(context.Background(), "student-token", "lesson-id"); err != nil {
		t.Fatalf("student gets the recording: %v", err)
	}
	service.users = fixedCurrentUsers{user: models.User{ID: "parent-id", Role: "parent"}}
	if _, err := service.AudioURL(context.Background(), "parent-token", "lesson-id"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected parent audio request to be forbidden, got %v", err)
	}
}

func TestRetryLessonQueuesFreshProcessJob(t *testing.T) {
	repository := &fakeLessonRepository{
		processingData: models.LessonProcessingData{
			Lesson:    models.Lesson{ID: "lesson-id", Language: "en", Status: "queued"},
			ObjectKey: "lessons/lesson-id/original.mp4", TeacherName: "Teacher",
			StudentName: "Student", Materials: []models.LessonMaterial{
				{ObjectKey: "materials/math.pdf", FileName: "math.pdf"},
			},
		},
	}
	publisher := &fakeLessonPublisher{}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}},
		repository,
		&fakeLessonObjects{},
		publisher,
	)
	if err != nil {
		t.Fatal(err)
	}
	fixedNow := time.Date(2026, 12, 27, 10, 0, 0, 0, time.UTC)
	service.now = func() time.Time { return fixedNow }
	lesson, err := service.Retry(context.Background(), "teacher-token", "lesson-id")
	if err != nil {
		t.Fatalf("retry failed lesson: %v", err)
	}
	if lesson.Status != "queued" || repository.retryCalls != 1 ||
		publisher.job.MessageID != "lesson-id" || !publisher.job.CreatedAt.Equal(fixedNow) ||
		publisher.job.AudioObjectKey != "lessons/lesson-id/original.mp4" ||
		len(publisher.job.Materials) != 1 || publisher.job.Materials[0].FileName != "math.pdf" {
		t.Fatalf("retry did not publish the complete lesson job: lesson=%+v job=%+v", lesson, publisher.job)
	}
}

func TestRetryLessonRejectsLessonsThatAreNotFailed(t *testing.T) {
	repository := &fakeLessonRepository{err: models.ErrLessonUploadUnavailable}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}},
		repository,
		&fakeLessonObjects{},
		&fakeLessonPublisher{},
	)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.Retry(context.Background(), "teacher-token", "lesson-id"); !errors.Is(err, ErrLessonNotRetryable) {
		t.Fatalf("expected non-failed lesson retry to be rejected, got %v", err)
	}
}

type fakeLessonRepository struct {
	report         models.LessonReport
	reportsQueued  int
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
	retryCalls     int
	transcript     models.LessonTranscript
	analysis       models.LessonAnalysis
	audioObjectKey string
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

func (f *fakeLessonRepository) RetryLesson(context.Context, string, models.User) (models.LessonProcessingData, error) {
	f.retryCalls++
	return f.processingData, f.err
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

func (f *fakeLessonRepository) GetLessonTranscript(context.Context, string, models.User) (models.LessonTranscript, error) {
	return f.transcript, f.err
}

func (f *fakeLessonRepository) GetLessonAnalysis(context.Context, string, models.User) (models.LessonAnalysis, error) {
	return f.analysis, f.err
}

func (f *fakeLessonRepository) UpdateLessonTopicAssessment(context.Context, string, string, string, models.User) (models.LessonAnalysis, error) {
	return f.analysis, f.err
}

func (f *fakeLessonRepository) CorrectLessonSpeakers(
	_ context.Context, _ string, speakers []models.TranscriptSpeaker, _ models.User,
) (models.LessonProcessingData, error) {
	data := f.processingData
	data.Speakers = speakers
	return data, f.err
}

func (f *fakeLessonRepository) RetryLessonReport(context.Context, string, models.User) (processing.WriteReportsJob, error) {
	return processing.WriteReportsJob{LessonID: "lesson-id"}, f.err
}

func (f *fakeLessonRepository) RecordReportQueued(context.Context, string, time.Time) error {
	f.reportsQueued++
	return nil
}

func (f *fakeLessonRepository) GetLessonReport(context.Context, string, models.User) (models.LessonReport, error) {
	return f.report, f.err
}

func (f *fakeLessonRepository) LessonAudioObjectKey(context.Context, string, models.User) (string, error) {
	return f.audioObjectKey, f.err
}

type fakeLessonObjects struct {
	uploadURL   string
	presignKey  string
	presignTTL  time.Duration
	downloadURL string
	downloadTTL time.Duration
	object      storage.ObjectInfo
	statErr     error
	removedKey  string
}

func (f *fakeLessonObjects) PresignedPut(_ context.Context, key string, ttl time.Duration) (*url.URL, error) {
	f.presignKey = key
	f.presignTTL = ttl
	if f.uploadURL == "" {
		f.uploadURL = "http://minio.test/upload"
	}
	return url.Parse(f.uploadURL)
}

func (f *fakeLessonObjects) PresignedGet(_ context.Context, key string, ttl time.Duration) (*url.URL, error) {
	f.presignKey = key
	f.downloadTTL = ttl
	if f.downloadURL == "" {
		f.downloadURL = "https://minio.test/download"
	}
	return url.Parse(f.downloadURL)
}

func (f *fakeLessonObjects) Stat(context.Context, string) (storage.ObjectInfo, error) {
	return f.object, f.statErr
}

func (f *fakeLessonObjects) Remove(_ context.Context, key string) error {
	f.removedKey = key
	return nil
}

func (*fakeLessonObjects) RemovePrefix(context.Context, string) error {
	return nil
}

type fakeLessonPublisher struct {
	reports []processing.WriteReportsJob
	job     processing.ProcessLessonJob
	err     error
}

func (f *fakeLessonPublisher) PublishWriteReports(_ context.Context, job processing.WriteReportsJob) error {
	f.reports = append(f.reports, job)
	return f.err
}

func (f *fakeLessonPublisher) PublishProcessLesson(_ context.Context, job processing.ProcessLessonJob) error {
	f.job = job
	return f.err
}

func TestLessonListIsOpenToStudentAndParentOnly(t *testing.T) {
	for role, allowed := range map[string]bool{
		"teacher": true, "student": true, "parent": true, "org_admin": false, "system_admin": false,
	} {
		t.Run(role, func(t *testing.T) {
			repository := &fakeLessonRepository{}
			service, err := NewLessonService(
				fixedCurrentUsers{user: models.User{ID: "user-id", OrganizationID: "org-id", Role: role}},
				repository, &fakeLessonObjects{}, &fakeLessonPublisher{},
			)
			if err != nil {
				t.Fatal(err)
			}
			_, err = service.List(context.Background(), "token", "")
			if allowed && (err != nil || repository.listTeacher.Role != role) {
				t.Fatalf("list for %s: error = %v, user = %+v", role, err, repository.listTeacher)
			}
			if !allowed && (!errors.Is(err, ErrForbidden) || repository.listCalls != 0) {
				t.Fatalf("list for %s: error = %v, calls = %d", role, err, repository.listCalls)
			}
			// The other lesson methods stay with the teacher.
			if _, err := service.Analysis(context.Background(), "token", "lesson-id"); role != "teacher" && !errors.Is(err, ErrForbidden) {
				t.Fatalf("analysis for %s: %v", role, err)
			}
		})
	}
}

func TestLessonReportIsForStudentAndParent(t *testing.T) {
	for role, want := range map[string]error{
		"student": nil, "parent": nil, "teacher": ErrForbidden, "org_admin": ErrForbidden,
	} {
		repository := &fakeLessonRepository{report: models.LessonReport{Title: "Travel"}}
		service, err := NewLessonService(
			fixedCurrentUsers{user: models.User{ID: "user-id", OrganizationID: "org-id", Role: role}},
			repository, &fakeLessonObjects{}, &fakeLessonPublisher{},
		)
		if err != nil {
			t.Fatal(err)
		}
		report, err := service.Report(context.Background(), "token", " lesson-id ")
		if !errors.Is(err, want) || want == nil && report.Title != "Travel" {
			t.Fatalf("%s: report = %+v, error = %v", role, report, err)
		}
		if want != nil {
			continue
		}
		repository.err = models.ErrNotFound
		if _, err := service.Report(context.Background(), "token", "lesson-id"); !errors.Is(err, models.ErrNotFound) || errors.Is(err, ErrLessonDependency) {
			t.Fatalf("%s without a report: %v", role, err)
		}
		repository.err = errors.New("database is down")
		if _, err := service.Report(context.Background(), "token", "lesson-id"); !errors.Is(err, ErrLessonDependency) {
			t.Fatalf("%s with a broken database: %v", role, err)
		}
	}
}

func TestTeacherCorrectsSpeakersAndOrdersTheReportAgain(t *testing.T) {
	repository := &fakeLessonRepository{processingData: models.LessonProcessingData{Lesson: models.Lesson{ID: "lesson-id", Status: "queued"}}}
	publisher := &fakeLessonPublisher{}
	service, err := NewLessonService(
		fixedCurrentUsers{user: models.User{ID: "teacher-id", Role: "teacher"}}, repository, &fakeLessonObjects{}, publisher)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	speakers := []models.TranscriptSpeaker{{Label: "A", Role: "student"}, {Label: "B", Role: "teacher"}}
	lesson, err := service.CorrectSpeakers(ctx, "token", "lesson-id", CorrectSpeakersInput{Speakers: speakers})
	if err != nil || lesson.Status != "queued" || len(publisher.job.Speakers) != 2 || publisher.job.Speakers[1].Role != "teacher" {
		t.Fatalf("lesson = %+v, job = %+v, error = %v", lesson, publisher.job, err)
	}
	for _, invalid := range [][]models.TranscriptSpeaker{
		nil, {{Label: "A", Role: "unknown"}}, {{Label: "", Role: "teacher"}}, {speakers[0], speakers[0]},
	} {
		if _, err := service.CorrectSpeakers(ctx, "token", "lesson-id", CorrectSpeakersInput{Speakers: invalid}); !errors.Is(err, models.ErrInvalidSpeakers) {
			t.Fatalf("%+v: %v", invalid, err)
		}
	}
	if _, err := service.RetryReport(ctx, "token", "lesson-id"); err != nil {
		t.Fatal(err)
	}
	if len(publisher.reports) != 1 || publisher.reports[0].Type != "write_reports" || publisher.reports[0].MessageID == "" || repository.reportsQueued != 1 {
		t.Fatalf("reports = %+v, queued = %d", publisher.reports, repository.reportsQueued)
	}
	publisher.err = errors.New("queue is down")
	if _, err := service.RetryReport(ctx, "token", "lesson-id"); !errors.Is(err, ErrLessonDependency) || repository.reportsQueued != 1 {
		t.Fatalf("queue is down: %v, queued = %d", err, repository.reportsQueued)
	}
	repository.err = models.ErrReportNotRetryable
	if _, err := service.RetryReport(ctx, "token", "lesson-id"); !errors.Is(err, models.ErrReportNotRetryable) {
		t.Fatal(err)
	}
	service.users = fixedCurrentUsers{user: models.User{ID: "student-id", Role: "student"}}
	if _, err := service.RetryReport(ctx, "token", "lesson-id"); !errors.Is(err, ErrForbidden) {
		t.Fatal(err)
	}
	if _, err := service.CorrectSpeakers(ctx, "token", "lesson-id", CorrectSpeakersInput{Speakers: speakers}); !errors.Is(err, ErrForbidden) {
		t.Fatal(err)
	}
}
