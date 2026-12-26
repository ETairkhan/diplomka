package config

import (
	"net/url"
	"testing"
)

func TestLoadDefaultPort(t *testing.T) {
	t.Setenv("APP_PORT", "")
	t.Setenv("JWT_SECRET", "")
	cfg := Load()
	if cfg.Port != "8080" {
		t.Errorf("expected port 8080, got %s", cfg.Port)
	}
}

func TestValidateRequiresPrivateJWTSecret(t *testing.T) {
	for _, secret := range []string{
		"",
		"short-secret",
		"replace-with-a-long-random-secret",
		"change-me-to-a-long-random-string",
	} {
		cfg := Config{JWTSecret: secret, Env: "development"}
		if err := cfg.Validate(); err == nil {
			t.Errorf("accepted unsafe JWT secret %q", secret)
		}
	}
	if err := (Config{
		JWTSecret: "0123456789abcdef0123456789abcdef",
		Env:       "development",
	}).Validate(); err != nil {
		t.Fatalf("rejected configured private-length secret: %v", err)
	}
}

func TestValidateRequiresConsentContactSettingsInProduction(t *testing.T) {
	cfg := Config{
		Env:       "production",
		JWTSecret: "0123456789abcdef0123456789abcdef",
	}
	if err := cfg.Validate(); err == nil {
		t.Fatal("production accepted missing consent operator details")
	}

	cfg.ConsentOperator = "Configured Operator"
	cfg.ConsentOperatorBIN = "123456789012"
	cfg.ConsentContactEmail = "consent@example.test"
	if err := cfg.Validate(); err != nil {
		t.Fatalf("rejected configured production consent settings: %v", err)
	}

	cfg.ConsentContactEmail = "not an email"
	if err := cfg.Validate(); err == nil {
		t.Fatal("production accepted an invalid consent contact email")
	}
}

func TestLoadFromEnv(t *testing.T) {
	t.Setenv("APP_PORT", "9000")
	cfg := Load()
	if cfg.Port != "9000" {
		t.Errorf("expected port 9000, got %s", cfg.Port)
	}
}

func TestLoadConsentSettingsFromEnv(t *testing.T) {
	t.Setenv("CONSENT_TEXT_DIR", "consent-copy")
	t.Setenv("CONSENT_OPERATOR_NAME", "Configured Operator")
	t.Setenv("CONSENT_OPERATOR_BIN", "configured-bin")
	t.Setenv("CONSENT_CONTACT_EMAIL", "consent@example.test")
	cfg := Load()
	if cfg.ConsentTextDir != "consent-copy" ||
		cfg.ConsentOperator != "Configured Operator" ||
		cfg.ConsentOperatorBIN != "configured-bin" ||
		cfg.ConsentContactEmail != "consent@example.test" {
		t.Fatalf("consent settings were not loaded from the environment: %+v", cfg)
	}
}

func TestLoadMaterialServiceSettingsFromEnv(t *testing.T) {
	t.Setenv("RABBITMQ_URL", "amqp://test:test@rabbitmq:5672/")
	t.Setenv("MINIO_ENDPOINT", "minio:9000")
	t.Setenv("MINIO_ACCESS_KEY", "access")
	t.Setenv("MINIO_SECRET_KEY", "secret")
	t.Setenv("MINIO_BUCKET", "materials")
	t.Setenv("MINIO_AUDIO_BUCKET", "audio")
	t.Setenv("MINIO_PUBLIC_ENDPOINT", "public-minio:9000")
	t.Setenv("MINIO_USE_SSL", "true")
	cfg := Load()
	if cfg.RabbitMQURL != "amqp://test:test@rabbitmq:5672/" ||
		cfg.MinIOEndpoint != "minio:9000" ||
		cfg.MinIOAccessKey != "access" ||
		cfg.MinIOSecretKey != "secret" ||
		cfg.MinIOBucket != "materials" ||
		cfg.MinIOAudioBucket != "audio" ||
		cfg.MinIOPublicEndpoint != "public-minio:9000" ||
		!cfg.MinIOUseSSL {
		t.Fatalf("material service settings were not loaded from the environment: %+v", cfg)
	}
}

func TestDatabaseURLEscapesCredentials(t *testing.T) {
	cfg := Config{
		DBHost:     "postgres",
		DBPort:     "5432",
		DBName:     "knowledge_control",
		DBUser:     "api user",
		DBPassword: "p@ss:word",
		DBSSLMode:  "disable",
	}

	parsed, err := url.Parse(cfg.DatabaseURL())
	if err != nil {
		t.Fatalf("parse database URL: %v", err)
	}
	username := parsed.User.Username()
	password, ok := parsed.User.Password()
	if !ok || username != cfg.DBUser || password != cfg.DBPassword {
		t.Fatalf("database URL did not preserve escaped credentials: %q", parsed.User.String())
	}
	if parsed.Host != "postgres:5432" || parsed.Path != "/knowledge_control" {
		t.Fatalf("unexpected database URL target: %s", parsed.String())
	}
}
