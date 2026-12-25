package services

import (
	"fmt"
	"path/filepath"
	"strings"
	"testing"
)

func TestConsentTextCatalogServesLocalizedRoleSpecificContent(t *testing.T) {
	catalog, err := NewConsentTextCatalog(
		filepath.Join("..", "..", "..", "docs", "consent", "site"),
		"Test Operator",
		"TEST-BIN",
		"consent@example.test",
	)
	if err != nil {
		t.Fatalf("load consent texts: %v", err)
	}

	for _, language := range consentLanguages {
		for _, role := range consentRoles {
			t.Run(language+"/"+role, func(t *testing.T) {
				text, err := catalog.Get(language, role)
				if err != nil {
					t.Fatalf("get consent text: %v", err)
				}
				if text.Version != "web-1.0" || text.Language != language || text.Role != role {
					t.Fatalf("unexpected consent text metadata: %+v", text)
				}
				screen, ok := text.Content["screen"].(map[string]any)
				if !ok {
					t.Fatal("consent response is missing its first-screen content")
				}
				if _, ok := screen["subtitle"].(string); !ok {
					t.Fatal("role-specific subtitle was not selected")
				}
				serialized := fmt.Sprint(text.Content)
				for _, placeholder := range []string{"{{operator}}", "{{operatorId}}", "{{contactEmail}}", "{{version}}"} {
					if strings.Contains(serialized, placeholder) {
						t.Errorf("server setting placeholder %q was not replaced", placeholder)
					}
				}
				for _, setting := range []string{"Test Operator", "TEST-BIN", "consent@example.test"} {
					if !strings.Contains(serialized, setting) {
						t.Errorf("consent text does not contain configured setting %q", setting)
					}
				}
				if !strings.Contains(serialized, "{{signer}}") {
					t.Error("signer placeholder should remain for the client to fill")
				}
			})
		}
	}
}

func TestConsentTextCatalogRejectsInvalidRequestsAndMissingSettings(t *testing.T) {
	directory := filepath.Join("..", "..", "..", "docs", "consent", "site")
	catalog, err := NewConsentTextCatalog(directory, "", "BIN", "consent@example.test")
	if err != nil {
		t.Fatalf("load consent texts: %v", err)
	}
	if _, err := catalog.Get("fr", "parent"); err != ErrInvalidConsentTextRequest {
		t.Fatalf("expected unsupported language to be rejected, got %v", err)
	}
	if _, err := catalog.Get("ru", "org_admin"); err != ErrInvalidConsentTextRequest {
		t.Fatalf("expected unsupported role to be rejected, got %v", err)
	}
	if _, err := catalog.Get("ru", "parent"); err != ErrConsentTextUnavailable {
		t.Fatalf("expected missing operator settings to make text unavailable, got %v", err)
	}
	if version, err := catalog.Version("kk"); err != nil || version != "web-1.0" {
		t.Fatalf("expected Kazakh consent version web-1.0, got %q, %v", version, err)
	}
}
