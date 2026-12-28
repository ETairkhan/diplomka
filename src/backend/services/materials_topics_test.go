package services

import (
	"bytes"
	"context"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
)

func TestValidateMaterialTypesAndSize(t *testing.T) {
	tests := []struct {
		name     string
		fileName string
		data     []byte
		wantErr  error
	}{
		{name: "pdf", fileName: "lesson.pdf", data: []byte("%PDF-1.7 data")},
		{name: "markdown", fileName: "notes.md", data: []byte("# Topic")},
		{name: "unsupported extension", fileName: "image.png", data: []byte("data"), wantErr: ErrUnsupportedFile},
		{name: "bad pdf signature", fileName: "fake.pdf", data: []byte("not pdf"), wantErr: ErrUnsupportedFile},
		{name: "empty", fileName: "empty.txt", wantErr: ErrInvalidInput},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, _, _, err := validateMaterial(test.fileName, bytes.NewReader(test.data), int64(len(test.data)))
			if !errors.Is(err, test.wantErr) {
				t.Fatalf("expected error %v, got %v", test.wantErr, err)
			}
		})
	}

	atLimit := append([]byte("%PDF-1.7"), bytes.Repeat([]byte("x"), MaxMaterialSize-len("%PDF-1.7"))...)
	if _, _, _, err := validateMaterial("limit.pdf", bytes.NewReader(atLimit), int64(len(atLimit))); err != nil {
		t.Fatalf("file at the 20 MiB limit was rejected: %v", err)
	}
	overLimit := append(atLimit, 'x')
	if _, _, _, err := validateMaterial("large.pdf", bytes.NewReader(overLimit), int64(len(overLimit))); !errors.Is(err, ErrFileTooLarge) {
		t.Fatalf("expected oversized file error, got %v", err)
	}
}

func TestMaterialsTopicsUploadChecksAccessAndQueuesJob(t *testing.T) {
	users := &materialTestUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}}
	repository := &materialTestRepository{}
	objects := &materialTestObjects{}
	publisher := &materialTestPublisher{}
	service, err := NewMaterialsTopicsService(users, repository, objects, publisher)
	if err != nil {
		t.Fatal(err)
	}

	material, err := service.Upload(context.Background(), "token", UploadMaterialInput{
		SubjectID:        "subject-id",
		FileName:         `C:\uploads\lesson.pdf`,
		TeachingLanguage: "en",
		File:             bytes.NewReader([]byte("%PDF-1.7 test")),
		Size:             int64(len("%PDF-1.7 test")),
	})
	if err != nil {
		t.Fatalf("upload failed: %v", err)
	}
	if material.Status != "processing" || material.FileName != "lesson.pdf" || material.SubjectID != "subject-id" {
		t.Fatalf("unexpected material response: %#v", material)
	}
	if len(objects.putKeys) != 1 || !strings.HasPrefix(objects.putKeys[0], "materials/subject-id/") {
		t.Fatalf("expected a generated subject-scoped object key, got %#v", objects.putKeys)
	}
	if publisher.job.Type != "extract_topics" || publisher.job.MaterialID != material.ID ||
		publisher.job.SubjectID != "subject-id" || publisher.job.TeachingLanguage != "en" ||
		publisher.job.LessonID != nil {
		t.Fatalf("unexpected processing job: %#v", publisher.job)
	}
	if repository.saved.UploadedBy != "teacher-id" || repository.saved.ObjectKey != objects.putKeys[0] {
		t.Fatalf("material metadata did not capture uploader and object key: %#v", repository.saved)
	}
}

func TestMaterialsTopicsUploadRejectsBadInputWithoutUploading(t *testing.T) {
	users := &materialTestUsers{user: models.User{ID: "admin-id", OrganizationID: "org-id", Role: "org_admin"}}
	repository := &materialTestRepository{}
	objects := &materialTestObjects{}
	publisher := &materialTestPublisher{}
	service, err := NewMaterialsTopicsService(users, repository, objects, publisher)
	if err != nil {
		t.Fatal(err)
	}

	input := UploadMaterialInput{SubjectID: "subject-id", FileName: "lesson.exe", TeachingLanguage: "en", File: bytes.NewReader([]byte("data")), Size: 4}
	if _, err := service.Upload(context.Background(), "token", input); !errors.Is(err, ErrUnsupportedFile) {
		t.Fatalf("expected unsupported file error, got %v", err)
	}
	input.FileName = "lesson.pdf"
	input.File = bytes.NewReader([]byte("%PDF-1.7 test"))
	input.Size = int64(len("%PDF-1.7 test"))
	input.TeachingLanguage = "kk"
	if _, err := service.Upload(context.Background(), "token", input); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid language error, got %v", err)
	}
	users.user.Role = "student"
	input.TeachingLanguage = "en"
	if _, err := service.Upload(context.Background(), "token", input); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden error for student, got %v", err)
	}
	if len(objects.putKeys) != 0 || publisher.job.Type != "" {
		t.Fatal("invalid or unauthorized upload reached external services")
	}
}

func TestMaterialsTopicsUploadMarksQueueFailure(t *testing.T) {
	users := &materialTestUsers{user: models.User{ID: "admin-id", OrganizationID: "org-id", Role: "org_admin"}}
	repository := &materialTestRepository{}
	objects := &materialTestObjects{}
	publisher := &materialTestPublisher{err: errors.New("queue unavailable")}
	service, err := NewMaterialsTopicsService(users, repository, objects, publisher)
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.Upload(context.Background(), "token", UploadMaterialInput{
		SubjectID:        "subject-id",
		FileName:         "lesson.pdf",
		TeachingLanguage: "ru",
		File:             bytes.NewReader([]byte("%PDF-1.7 test")),
		Size:             int64(len("%PDF-1.7 test")),
	})
	if !errors.Is(err, ErrMaterialsDependency) || repository.failedMaterialID == "" {
		t.Fatalf("expected failed processing state after queue error, got err=%v id=%q", err, repository.failedMaterialID)
	}
}

func TestMaterialsTopicsReplacementKeepsSubjectAndLinksVersion(t *testing.T) {
	users := &materialTestUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}}
	repository := &materialTestRepository{
		oldMaterial: models.Material{ID: "old-material-id", SubjectID: "subject-id", Status: "ready"},
	}
	objects := &materialTestObjects{}
	publisher := &materialTestPublisher{}
	service, err := NewMaterialsTopicsService(users, repository, objects, publisher)
	if err != nil {
		t.Fatal(err)
	}
	material, err := service.Upload(context.Background(), "token", UploadMaterialInput{
		ReplaceMaterial:  "old-material-id",
		FileName:         "replacement.pdf",
		TeachingLanguage: "ru",
		File:             bytes.NewReader([]byte("%PDF-1.7 replacement")),
		Size:             int64(len("%PDF-1.7 replacement")),
	})
	if err != nil {
		t.Fatalf("replacement failed: %v", err)
	}
	if repository.replaceID != "old-material-id" || repository.saved.SubjectID != "subject-id" ||
		publisher.job.SubjectID != "subject-id" || material.SubjectID != "subject-id" {
		t.Fatalf("replacement lost subject or old version reference: saved=%#v job=%#v", repository.saved, publisher.job)
	}
}

func TestCreateTopicScopesSourceAndMarksCreator(t *testing.T) {
	users := &materialTestUsers{user: models.User{ID: "teacher-id", OrganizationID: "org-id", Role: "teacher"}}
	repository := &materialTestRepository{}
	service, err := NewMaterialsTopicsService(users, repository, &materialTestObjects{}, &materialTestPublisher{})
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.CreateTopic(context.Background(), "token", "subject-id", CreateTopicInput{
		Name:             "  Fractions  ",
		Description:      "  Basic fractions  ",
		Location:         "  Страницы: 2, 4  ",
		SourceMaterialID: "material-id",
	})
	if err != nil {
		t.Fatalf("create material-sourced topic: %v", err)
	}
	if repository.newTopic.Name != "Fractions" || repository.newTopic.Description != "Basic fractions" ||
		repository.newTopic.Location != "Страницы: 2, 4" ||
		repository.newTopic.SourceMaterialID != "material-id" || repository.newTopic.CreatedBy != "teacher-id" ||
		repository.topicOrganizationID != "org-id" || repository.newTopic.SubjectID != "subject-id" {
		t.Fatalf("topic was not normalized or organization scoped: %#v org=%q", repository.newTopic, repository.topicOrganizationID)
	}
}

type materialTestUsers struct {
	user models.User
	err  error
}

func (u *materialTestUsers) Me(context.Context, string) (models.User, error) {
	return u.user, u.err
}

type materialTestRepository struct {
	saved               models.NewMaterial
	failedMaterialID    string
	oldMaterial         models.Material
	replaceID           string
	newTopic            models.NewTopic
	topicOrganizationID string
}

func (r *materialTestRepository) SubjectInOrganization(context.Context, string, string) error {
	return nil
}

func (r *materialTestRepository) MaterialByID(context.Context, string, string) (models.Material, error) {
	return r.oldMaterial, nil
}

func (r *materialTestRepository) SaveMaterial(_ context.Context, input models.NewMaterial, _, replaceID string) (models.Material, error) {
	r.saved = input
	r.replaceID = replaceID
	return models.Material{
		ID:        "material-id",
		SubjectID: input.SubjectID,
		FileName:  input.FileName,
		SizeBytes: input.SizeBytes,
		Status:    "processing",
		CreatedAt: time.Now(),
	}, nil
}

func (r *materialTestRepository) FailMaterial(_ context.Context, materialID, _ string) error {
	r.failedMaterialID = materialID
	return nil
}

func (*materialTestRepository) ListMaterials(context.Context, string, string) ([]models.Material, error) {
	return []models.Material{}, nil
}

func (*materialTestRepository) ListTopics(context.Context, string, string) ([]models.Topic, error) {
	return []models.Topic{}, nil
}

func (r *materialTestRepository) CreateTopic(_ context.Context, input models.NewTopic, organizationID string) (models.Topic, error) {
	r.newTopic = input
	r.topicOrganizationID = organizationID
	return models.Topic{}, nil
}

func (*materialTestRepository) ConfirmTopic(context.Context, string, string, string) (models.Topic, error) {
	return models.Topic{}, nil
}

func (*materialTestRepository) RenameTopic(context.Context, string, string, string, string) (models.Topic, error) {
	return models.Topic{}, nil
}

func (*materialTestRepository) MergeTopic(context.Context, string, string, string) error {
	return nil
}

func (*materialTestRepository) DeleteTopic(context.Context, string, string) error {
	return nil
}

type materialTestObjects struct {
	putKeys []string
}

func (o *materialTestObjects) Put(_ context.Context, key, _ string, reader io.Reader, _ int64) error {
	o.putKeys = append(o.putKeys, key)
	_, err := io.ReadAll(reader)
	return err
}

func (*materialTestObjects) Remove(context.Context, string) error {
	return nil
}

type materialTestPublisher struct {
	job processing.ExtractTopicsJob
	err error
}

func (p *materialTestPublisher) PublishExtractTopics(_ context.Context, job processing.ExtractTopicsJob) error {
	p.job = job
	return p.err
}
