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

type ConsentService struct {
	users    CurrentUserProvider
	consents ConsentRepository
}

func NewConsentService(users CurrentUserProvider, consents ConsentRepository) (*ConsentService, error) {
	if users == nil || consents == nil {
		return nil, errors.New("consent dependencies are required")
	}
	return &ConsentService{users: users, consents: consents}, nil
}

func (s *ConsentService) List(ctx context.Context, accessToken, studentID string) ([]models.Consent, error) {
	parent, err := s.authorizeParent(ctx, accessToken)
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

func (s *ConsentService) Give(ctx context.Context, accessToken, studentID, consentType, textVersion string) (models.Consent, error) {
	parent, err := s.authorizeParent(ctx, accessToken)
	if err != nil {
		return models.Consent{}, err
	}
	consentType = strings.TrimSpace(consentType)
	textVersion = strings.TrimSpace(textVersion)
	if (consentType != "processing" && consentType != "training") ||
		textVersion == "" || len(textVersion) > 100 {
		return models.Consent{}, ErrInvalidInput
	}
	consent, err := s.consents.CreateConsent(ctx, studentID, parent, consentType, textVersion)
	if errors.Is(err, models.ErrNotFound) {
		return models.Consent{}, models.ErrNotFound
	}
	if err != nil {
		return models.Consent{}, errors.Join(ErrAuthDependency, err)
	}
	return consent, nil
}

func (s *ConsentService) Revoke(ctx context.Context, accessToken, studentID, consentType string) error {
	parent, err := s.authorizeParent(ctx, accessToken)
	if err != nil {
		return err
	}
	consentType = strings.TrimSpace(consentType)
	if consentType != "processing" && consentType != "training" {
		return ErrInvalidInput
	}
	err = s.consents.RevokeConsent(ctx, studentID, parent, consentType)
	if errors.Is(err, models.ErrNotFound) || errors.Is(err, models.ErrConsentNotFound) {
		return err
	}
	if err != nil {
		return errors.Join(ErrAuthDependency, err)
	}
	return nil
}

func (s *ConsentService) authorizeParent(ctx context.Context, accessToken string) (models.User, error) {
	if accessToken == "" {
		return models.User{}, ErrUnauthorized
	}
	parent, err := s.users.Me(ctx, accessToken)
	if err != nil {
		return models.User{}, err
	}
	if parent.Role != "parent" {
		return models.User{}, ErrForbidden
	}
	return parent, nil
}
