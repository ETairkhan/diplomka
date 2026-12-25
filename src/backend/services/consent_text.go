package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

var (
	ErrInvalidConsentTextRequest = errors.New("invalid consent text request")
	ErrConsentTextUnavailable    = errors.New("consent text configuration is unavailable")
)

var consentLanguages = []string{"ru", "kk", "en"}
var consentRoles = []string{"parent", "student", "teacher"}

type ConsentText struct {
	Version  string         `json:"version"`
	Language string         `json:"language"`
	Role     string         `json:"role"`
	Content  map[string]any `json:"content"`
}

type ConsentTextCatalog struct {
	documents    map[string]map[string]any
	operator     string
	operatorBIN  string
	contactEmail string
}

func NewConsentTextCatalog(directory, operator, operatorBIN, contactEmail string) (*ConsentTextCatalog, error) {
	catalog := &ConsentTextCatalog{
		documents:    make(map[string]map[string]any, len(consentLanguages)),
		operator:     strings.TrimSpace(operator),
		operatorBIN:  strings.TrimSpace(operatorBIN),
		contactEmail: strings.TrimSpace(contactEmail),
	}
	for _, language := range consentLanguages {
		data, err := os.ReadFile(filepath.Join(directory, language+".json"))
		if err != nil {
			return nil, fmt.Errorf("read %s consent text: %w", language, err)
		}
		var document map[string]any
		if err := json.Unmarshal(data, &document); err != nil {
			return nil, fmt.Errorf("decode %s consent text: %w", language, err)
		}
		if stringValue(document["version"]) == "" || stringValue(document["language"]) != language {
			return nil, fmt.Errorf("validate %s consent text metadata", language)
		}
		if _, ok := document["screen"].(map[string]any); !ok {
			return nil, fmt.Errorf("validate %s consent text screen", language)
		}
		if _, ok := document["fullText"].(map[string]any); !ok {
			return nil, fmt.Errorf("validate %s consent full text", language)
		}
		if _, ok := document["withdraw"].(map[string]any); !ok {
			return nil, fmt.Errorf("validate %s consent withdrawal text", language)
		}
		catalog.documents[language] = document
	}
	return catalog, nil
}

func (c *ConsentTextCatalog) Version(language string) (string, error) {
	document, ok := c.documents[language]
	if !ok {
		return "", ErrInvalidConsentTextRequest
	}
	version := stringValue(document["version"])
	if version == "" {
		return "", fmt.Errorf("%w: consent version is missing", ErrConsentTextUnavailable)
	}
	return version, nil
}

func (c *ConsentTextCatalog) Get(language, role string) (ConsentText, error) {
	document, ok := c.documents[language]
	if !ok || !contains(consentRoles, role) {
		return ConsentText{}, ErrInvalidConsentTextRequest
	}
	if c.operator == "" || c.operatorBIN == "" || c.contactEmail == "" {
		return ConsentText{}, ErrConsentTextUnavailable
	}

	documentContent := make(map[string]any, len(document)-2)
	for key, value := range document {
		if key != "version" && key != "language" {
			documentContent[key] = value
		}
	}
	roleContent, ok := selectConsentRole(documentContent, role).(map[string]any)
	if !ok {
		return ConsentText{}, fmt.Errorf("%w: invalid %s consent document", ErrConsentTextUnavailable, language)
	}
	replacements := strings.NewReplacer(
		"{{operator}}", c.operator,
		"{{operatorId}}", c.operatorBIN,
		"{{contactEmail}}", c.contactEmail,
		"{{version}}", stringValue(document["version"]),
	)
	return ConsentText{
		Version:  stringValue(document["version"]),
		Language: language,
		Role:     role,
		Content:  replaceConsentPlaceholders(roleContent, replacements).(map[string]any),
	}, nil
}

func selectConsentRole(value any, role string) any {
	switch typed := value.(type) {
	case map[string]any:
		if _, isRoleMap := typed["parent"]; isRoleMap {
			if _, hasStudent := typed["student"]; hasStudent {
				if _, hasTeacher := typed["teacher"]; hasTeacher {
					return selectConsentRole(typed[role], role)
				}
			}
		}
		selected := make(map[string]any, len(typed))
		for key, child := range typed {
			selected[key] = selectConsentRole(child, role)
		}
		return selected
	case []any:
		selected := make([]any, len(typed))
		for index, child := range typed {
			selected[index] = selectConsentRole(child, role)
		}
		return selected
	default:
		return value
	}
}

func replaceConsentPlaceholders(value any, replacements *strings.Replacer) any {
	switch typed := value.(type) {
	case map[string]any:
		for key, child := range typed {
			typed[key] = replaceConsentPlaceholders(child, replacements)
		}
		return typed
	case []any:
		for index, child := range typed {
			typed[index] = replaceConsentPlaceholders(child, replacements)
		}
		return typed
	case string:
		return replacements.Replace(typed)
	default:
		return value
	}
}

func stringValue(value any) string {
	text, _ := value.(string)
	return text
}

func contains(values []string, value string) bool {
	for _, candidate := range values {
		if candidate == value {
			return true
		}
	}
	return false
}
