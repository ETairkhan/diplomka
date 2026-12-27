package services

import (
	"archive/zip"
	"bufio"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"path"
	"strings"
	"time"
	"unicode/utf8"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
)

const MaxMaterialSize = 20 * 1024 * 1024

type MaterialTopicsRepository interface {
	SubjectInOrganization(context.Context, string, string) error
	MaterialByID(context.Context, string, string) (models.Material, error)
	SaveMaterial(context.Context, models.NewMaterial, string, string) (models.Material, error)
	FailMaterial(context.Context, string, string) error
	ListMaterials(context.Context, string, string) ([]models.Material, error)
	ListTopics(context.Context, string, string) ([]models.Topic, error)
	CreateTopic(context.Context, models.NewTopic, string) (models.Topic, error)
	ConfirmTopic(context.Context, string, string, string) (models.Topic, error)
	RenameTopic(context.Context, string, string, string, string) (models.Topic, error)
	MergeTopic(context.Context, string, string, string) error
	DeleteTopic(context.Context, string, string) error
}

type MaterialObjectStore interface {
	Put(context.Context, string, string, io.Reader, int64) error
	Remove(context.Context, string) error
}

type TopicJobPublisher interface {
	PublishExtractTopics(context.Context, processing.ExtractTopicsJob) error
}

type MaterialsTopicsService struct {
	users      CurrentUserProvider
	repository MaterialTopicsRepository
	objects    MaterialObjectStore
	publisher  TopicJobPublisher
	now        func() time.Time
}

type UploadMaterialInput struct {
	SubjectID        string
	ReplaceMaterial  string
	FileName         string
	TeachingLanguage string
	File             io.ReaderAt
	Size             int64
}

type CreateTopicInput struct {
	Name             string `json:"name"`
	Description      string `json:"description,omitempty"`
	Location         string `json:"location,omitempty"`
	SourceMaterialID string `json:"source_material_id,omitempty"`
}

type RenameTopicInput struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
}

type MergeTopicInput struct {
	TargetTopicID string `json:"target_topic_id"`
}

func NewMaterialsTopicsService(
	users CurrentUserProvider,
	repository MaterialTopicsRepository,
	objects MaterialObjectStore,
	publisher TopicJobPublisher,
) (*MaterialsTopicsService, error) {
	if users == nil || repository == nil || objects == nil || publisher == nil {
		return nil, errors.New("materials and topics dependencies are required")
	}
	return &MaterialsTopicsService{
		users:      users,
		repository: repository,
		objects:    objects,
		publisher:  publisher,
		now:        time.Now,
	}, nil
}

func (s *MaterialsTopicsService) Upload(ctx context.Context, accessToken string, input UploadMaterialInput) (models.Material, error) {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return models.Material{}, err
	}
	if input.TeachingLanguage != "en" && input.TeachingLanguage != "ru" {
		return models.Material{}, ErrInvalidInput
	}
	fileName, extension, contentType, err := validateMaterial(input.FileName, input.File, input.Size)
	if err != nil {
		return models.Material{}, err
	}

	subjectID := strings.TrimSpace(input.SubjectID)
	var oldMaterial models.Material
	if input.ReplaceMaterial != "" {
		oldMaterial, err = s.repository.MaterialByID(ctx, strings.TrimSpace(input.ReplaceMaterial), user.OrganizationID)
		if err != nil {
			return models.Material{}, s.wrapRepositoryError("find material for replacement", err)
		}
		if oldMaterial.Status == "replaced" {
			return models.Material{}, models.ErrNotFound
		}
		subjectID = oldMaterial.SubjectID
	} else if err := s.repository.SubjectInOrganization(ctx, subjectID, user.OrganizationID); err != nil {
		return models.Material{}, s.wrapRepositoryError("find subject for material", err)
	}

	materialID, err := newUUID()
	if err != nil {
		return models.Material{}, fmt.Errorf("%w: generate material ID: %v", ErrMaterialsDependency, err)
	}
	objectKey := "materials/" + subjectID + "/" + materialID + extension
	if err := s.objects.Put(ctx, objectKey, contentType, io.NewSectionReader(input.File, 0, input.Size), input.Size); err != nil {
		return models.Material{}, fmt.Errorf("%w: store material object: %v", ErrMaterialsDependency, err)
	}

	material, err := s.repository.SaveMaterial(ctx, models.NewMaterial{
		SubjectID:  subjectID,
		UploadedBy: user.ID,
		FileName:   fileName,
		ObjectKey:  objectKey,
		SizeBytes:  input.Size,
	}, user.OrganizationID, oldMaterial.ID)
	if err != nil {
		if cleanupErr := s.objects.Remove(ctx, objectKey); cleanupErr != nil {
			return models.Material{}, errors.Join(
				s.wrapRepositoryError("save material metadata", err),
				fmt.Errorf("remove unreferenced material object: %w", cleanupErr),
			)
		}
		return models.Material{}, s.wrapRepositoryError("save material metadata", err)
	}

	job := processing.ExtractTopicsJob{
		MessageID:        materialID,
		SchemaVersion:    "1.2",
		CreatedAt:        s.now().UTC(),
		Type:             "extract_topics",
		LessonID:         nil,
		MaterialID:       material.ID,
		SubjectID:        material.SubjectID,
		ObjectKey:        objectKey,
		FileName:         fileName,
		TeachingLanguage: input.TeachingLanguage,
	}
	if err := s.publisher.PublishExtractTopics(ctx, job); err != nil {
		if updateErr := s.repository.FailMaterial(ctx, material.ID, "Unable to queue material processing"); updateErr != nil {
			return models.Material{}, errors.Join(
				fmt.Errorf("%w: publish material processing task: %v", ErrMaterialsDependency, err),
				fmt.Errorf("mark material processing as failed: %w", updateErr),
			)
		}
		return models.Material{}, fmt.Errorf("%w: publish material processing task: %v", ErrMaterialsDependency, err)
	}
	return material, nil
}

func (s *MaterialsTopicsService) ListMaterials(ctx context.Context, accessToken, subjectID string) ([]models.Material, error) {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	materials, err := s.repository.ListMaterials(ctx, strings.TrimSpace(subjectID), user.OrganizationID)
	if err != nil {
		return nil, s.wrapRepositoryError("list materials", err)
	}
	if materials == nil {
		return []models.Material{}, nil
	}
	return materials, nil
}

func (s *MaterialsTopicsService) GetMaterial(ctx context.Context, accessToken, materialID string) (models.Material, error) {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return models.Material{}, err
	}
	material, err := s.repository.MaterialByID(ctx, strings.TrimSpace(materialID), user.OrganizationID)
	if err != nil {
		return models.Material{}, s.wrapRepositoryError("get material", err)
	}
	return material, nil
}

func (s *MaterialsTopicsService) ListTopics(ctx context.Context, accessToken, subjectID string) ([]models.Topic, error) {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	topics, err := s.repository.ListTopics(ctx, strings.TrimSpace(subjectID), user.OrganizationID)
	if err != nil {
		return nil, s.wrapRepositoryError("list topics", err)
	}
	if topics == nil {
		return []models.Topic{}, nil
	}
	return topics, nil
}

func (s *MaterialsTopicsService) CreateTopic(ctx context.Context, accessToken, subjectID string, input CreateTopicInput) (models.Topic, error) {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return models.Topic{}, err
	}
	input.Name = strings.TrimSpace(input.Name)
	input.Description = strings.TrimSpace(input.Description)
	input.Location = strings.TrimSpace(input.Location)
	input.SourceMaterialID = strings.TrimSpace(input.SourceMaterialID)
	if input.Name == "" || len(input.Name) > 200 || len(input.Description) > 2000 || len(input.Location) > 500 {
		return models.Topic{}, ErrInvalidInput
	}
	topic, err := s.repository.CreateTopic(ctx, models.NewTopic{
		SubjectID:        strings.TrimSpace(subjectID),
		Name:             input.Name,
		Description:      input.Description,
		Location:         input.Location,
		SourceMaterialID: input.SourceMaterialID,
		CreatedBy:        user.ID,
	}, user.OrganizationID)
	if err != nil {
		return models.Topic{}, s.wrapRepositoryError("create topic", err)
	}
	return topic, nil
}

func (s *MaterialsTopicsService) ConfirmTopic(ctx context.Context, accessToken, topicID string) (models.Topic, error) {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return models.Topic{}, err
	}
	topic, err := s.repository.ConfirmTopic(ctx, strings.TrimSpace(topicID), user.OrganizationID, user.ID)
	if err != nil {
		return models.Topic{}, s.wrapRepositoryError("confirm topic", err)
	}
	return topic, nil
}

func (s *MaterialsTopicsService) RenameTopic(ctx context.Context, accessToken, topicID string, input RenameTopicInput) (models.Topic, error) {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return models.Topic{}, err
	}
	input.Name = strings.TrimSpace(input.Name)
	input.Description = strings.TrimSpace(input.Description)
	if input.Name == "" || len(input.Name) > 200 || len(input.Description) > 2000 {
		return models.Topic{}, ErrInvalidInput
	}
	topic, err := s.repository.RenameTopic(ctx, strings.TrimSpace(topicID), user.OrganizationID, input.Name, input.Description)
	if err != nil {
		return models.Topic{}, s.wrapRepositoryError("rename topic", err)
	}
	return topic, nil
}

func (s *MaterialsTopicsService) MergeTopic(ctx context.Context, accessToken, topicID string, input MergeTopicInput) error {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return err
	}
	sourceID := strings.TrimSpace(topicID)
	targetID := strings.TrimSpace(input.TargetTopicID)
	if targetID == "" || targetID == sourceID {
		return ErrInvalidInput
	}
	if err := s.repository.MergeTopic(ctx, sourceID, targetID, user.OrganizationID); err != nil {
		return s.wrapRepositoryError("merge topics", err)
	}
	return nil
}

func (s *MaterialsTopicsService) DeleteTopic(ctx context.Context, accessToken, topicID string) error {
	user, err := s.authorizedUser(ctx, accessToken)
	if err != nil {
		return err
	}
	if err := s.repository.DeleteTopic(ctx, strings.TrimSpace(topicID), user.OrganizationID); err != nil {
		return s.wrapRepositoryError("delete topic", err)
	}
	return nil
}

func (s *MaterialsTopicsService) authorizedUser(ctx context.Context, accessToken string) (models.User, error) {
	if accessToken == "" {
		return models.User{}, ErrUnauthorized
	}
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if user.Role != "org_admin" && user.Role != "teacher" {
		return models.User{}, ErrForbidden
	}
	return user, nil
}

func (s *MaterialsTopicsService) wrapRepositoryError(operation string, err error) error {
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrTopicNotConfirmable) {
		return err
	}
	return fmt.Errorf("%w: %s: %v", ErrMaterialsDependency, operation, err)
}

func validateMaterial(name string, file io.ReaderAt, size int64) (string, string, string, error) {
	name = strings.TrimSpace(strings.ReplaceAll(name, "\\", "/"))
	name = path.Base(name)
	extension := strings.ToLower(path.Ext(name))
	contentType, ok := map[string]string{
		".pdf":  "application/pdf",
		".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
		".txt":  "text/plain; charset=utf-8",
		".md":   "text/markdown; charset=utf-8",
	}[extension]
	if !ok {
		return "", "", "", ErrUnsupportedFile
	}
	if file == nil || size <= 0 {
		return "", "", "", ErrInvalidInput
	}
	if size > MaxMaterialSize {
		return "", "", "", ErrFileTooLarge
	}
	switch extension {
	case ".pdf":
		var signature [5]byte
		if _, err := file.ReadAt(signature[:], 0); err != nil || string(signature[:]) != "%PDF-" {
			return "", "", "", ErrUnsupportedFile
		}
	case ".docx", ".pptx":
		if err := validateOfficeArchive(extension, file, size); err != nil {
			return "", "", "", ErrUnsupportedFile
		}
	case ".txt", ".md":
		if err := validateText(file, size); err != nil {
			return "", "", "", ErrUnsupportedFile
		}
	}
	return name, extension, contentType, nil
}

func validateOfficeArchive(extension string, file io.ReaderAt, size int64) error {
	archive, err := zip.NewReader(file, size)
	if err != nil {
		return err
	}
	required := "word/document.xml"
	if extension == ".pptx" {
		required = "ppt/presentation.xml"
	}
	found := false
	for _, file := range archive.File {
		if file.Name == required {
			found = true
			break
		}
	}
	if !found {
		return errors.New("office document content is missing")
	}
	return nil
}

func validateText(file io.ReaderAt, size int64) error {
	reader := bufio.NewReader(io.NewSectionReader(file, 0, size))
	for {
		character, width, err := reader.ReadRune()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		if character == 0 || character == utf8.RuneError && width == 1 {
			return errors.New("file is not valid UTF-8 text")
		}
	}
}

func newUUID() (string, error) {
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return "", err
	}
	id[6] = (id[6] & 0x0f) | 0x40
	id[8] = (id[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		id[0:4], id[4:6], id[6:8], id[8:10], id[10:16]), nil
}
