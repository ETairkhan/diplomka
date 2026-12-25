package services

import (
	"context"
	"errors"
	"strings"

	"knowledge-control/backend/models"
)

type ConsentRepository interface {
	CreateConsent(context.Context, string, models.User, string, string) (models.Consent, error)
	ListConsents(context.Context, string, models.User) ([]models.Consent, error)
	RevokeConsent(context.Context, string, models.User, string) error
}

type ConsentVersionProvider interface {
	Version(string) (string, error)
}

type ConsentService struct {
	users    CurrentUserProvider
	consents ConsentRepository
	versions ConsentVersionProvider
}

func NewConsentService(users CurrentUserProvider, consents ConsentRepository, versions ConsentVersionProvider) (*ConsentService, error) {
	if users == nil || consents == nil || versions == nil {
		return nil, errors.New("consent dependencies are required")
	}
	return &ConsentService{users: users, consents: consents, versions: versions}, nil
}

func (s *ConsentService) List(ctx context.Context, accessToken, studentID string) ([]models.Consent, error) {
	parent, err := s.authorizeConsentGiver(ctx, accessToken)
	if err != nil {
		return nil, err
	}
	consents, err := s.consents.ListConsents(ctx, studentID, parent)
	if errors.Is(err, models.ErrNotFound) {
		return nil, models.ErrNotFound
	}
	if err != nil {
		return nil, errors.Join(ErrAuthDependency, err)
	}
	return consents, nil
}

func (s *ConsentService) Give(ctx context.Context, accessToken, studentID, language, consentType, textVersion string) (models.Consent, error) {
	actor, err := s.authorizeConsentGiver(ctx, accessToken)
	if err != nil {
		return models.Consent{}, err
	}
	version, err := s.versions.Version(strings.TrimSpace(language))
	if errors.Is(err, ErrInvalidConsentTextRequest) {
		return models.Consent{}, ErrInvalidInput
	}
	if err != nil {
		return models.Consent{}, errors.Join(ErrAuthDependency, err)
	}
	consentType = strings.TrimSpace(consentType)
	textVersion = strings.TrimSpace(textVersion)
	if (consentType != "processing" && consentType != "training") ||
		textVersion == "" || textVersion != version || len(textVersion) > 100 {
		return models.Consent{}, ErrInvalidInput
	}
	consent, err := s.consents.CreateConsent(ctx, studentID, actor, consentType, version)
	if errors.Is(err, models.ErrNotFound) {
		return models.Consent{}, models.ErrNotFound
	}
	if err != nil {
		return models.Consent{}, errors.Join(ErrAuthDependency, err)
	}
	return consent, nil
}

func (s *ConsentService) Revoke(ctx context.Context, accessToken, studentID, consentType string) error {
	actor, err := s.authorizeConsentGiver(ctx, accessToken)
	if err != nil {
		return err
	}
	consentType = strings.TrimSpace(consentType)
	if consentType != "processing" && consentType != "training" {
		return ErrInvalidInput
	}
	err = s.consents.RevokeConsent(ctx, studentID, actor, consentType)
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentNotFound) {
		return err
	}
	if err != nil {
		return errors.Join(ErrAuthDependency, err)
	}
	return nil
}

func (s *ConsentService) authorizeConsentGiver(ctx context.Context, accessToken string) (models.User, error) {
	if accessToken == "" {
		return models.User{}, ErrUnauthorized
	}
	user, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if user.Role != "parent" && user.Role != "student" {
		return models.User{}, ErrForbidden
	}
	return user, nil
}
