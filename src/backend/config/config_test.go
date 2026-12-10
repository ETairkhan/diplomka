package config

import (
	"net/url"
	"testing"
)

func TestLoadDefaultPort(t *testing.T) {
	t.Setenv("APP_PORT", "")
	cfg := Load()
	if cfg.Port != "8080" {
		t.Errorf("expected port 8080, got %s", cfg.Port)
	}
}

func TestLoadFromEnv(t *testing.T) {
	t.Setenv("APP_PORT", "9000")
	cfg := Load()
	if cfg.Port != "9000" {
		t.Errorf("expected port 9000, got %s", cfg.Port)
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
