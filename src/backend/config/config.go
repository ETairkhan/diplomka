package config

import (
	"net"
	"net/url"
	"os"
)

type Config struct {
	Env                 string
	Port                string
	JWTSecret           string
	CorsOrigin          string
	DBHost              string
	DBPort              string
	DBName              string
	DBUser              string
	DBPassword          string
	DBSSLMode           string
	RedisURL            string
	RabbitMQURL         string
	MinIOEndpoint       string
	MinIOAccessKey      string
	MinIOSecretKey      string
	MinIOBucket         string
	MinIOAudioBucket    string
	MinIOPublicEndpoint string
	MinIOUseSSL         bool
	ConsentTextDir      string
	ConsentOperator     string
	ConsentOperatorBIN  string
	ConsentContactEmail string
}

func Load() Config {
	return Config{
		Env:                 get("APP_ENV", "development"),
		Port:                get("APP_PORT", "8080"),
		JWTSecret:           get("JWT_SECRET", ""),
		CorsOrigin:          get("CORS_ORIGINS", "http://localhost:5173"),
		DBHost:              get("DB_HOST", "localhost"),
		DBPort:              get("DB_PORT", "5432"),
		DBName:              get("DB_NAME", "knowledge_control"),
		DBUser:              get("DB_USER", "knowledge_control"),
		DBPassword:          get("DB_PASSWORD", "change-me"),
		DBSSLMode:           get("DB_SSLMODE", "disable"),
		RedisURL:            get("REDIS_URL", "redis://localhost:6379/0"),
		RabbitMQURL:         get("RABBITMQ_URL", "amqp://knowledge_control:change-me-rabbitmq@localhost:5672/"),
		MinIOEndpoint:       get("MINIO_ENDPOINT", "localhost:9000"),
		MinIOAccessKey:      get("MINIO_ACCESS_KEY", "minioadmin"),
		MinIOSecretKey:      get("MINIO_SECRET_KEY", "change-me-minio"),
		MinIOBucket:         get("MINIO_BUCKET", "materials"),
		MinIOAudioBucket:    get("MINIO_AUDIO_BUCKET", "audio"),
		MinIOPublicEndpoint: get("MINIO_PUBLIC_ENDPOINT", "localhost:9000"),
		MinIOUseSSL:         get("MINIO_USE_SSL", "false") == "true",
		ConsentTextDir:      get("CONSENT_TEXT_DIR", "../../docs/consent/site"),
		ConsentOperator:     get("CONSENT_OPERATOR_NAME", ""),
		ConsentOperatorBIN:  get("CONSENT_OPERATOR_BIN", ""),
		ConsentContactEmail: get("CONSENT_CONTACT_EMAIL", ""),
	}
}

func (c Config) DatabaseURL() string {
	connection := url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(c.DBUser, c.DBPassword),
		Host:   net.JoinHostPort(c.DBHost, c.DBPort),
		Path:   "/" + c.DBName,
	}
	query := url.Values{}
	query.Set("sslmode", c.DBSSLMode)
	connection.RawQuery = query.Encode()
	return connection.String()
}

func get(key, def string) string {
	value := os.Getenv(key)
	if value == "" {
		return def
	}
	return value
}
