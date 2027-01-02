package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"time"

	"knowledge-control/backend/config"
	"knowledge-control/backend/handlers"
	"knowledge-control/backend/processing"
	"knowledge-control/backend/repository"
	"knowledge-control/backend/services"
	"knowledge-control/backend/storage"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg := config.Load()
	if err := cfg.Validate(); err != nil {
		return fmt.Errorf("validate server configuration: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	postgres, err := repository.OpenPostgres(ctx, cfg)
	if err != nil {
		return err
	}
	defer postgres.Close()

	redisStore, err := repository.OpenRedis(ctx, cfg.RedisURL)
	if err != nil {
		return err
	}
	defer func() {
		if err := redisStore.Close(); err != nil {
			logger.Error("close Redis connection", "error", err)
		}
	}()

	health := services.NewHealth(postgres)
	auth, err := services.NewAuthService(postgres, redisStore, cfg.JWTSecret)
	if err != nil {
		return fmt.Errorf("configure authentication: %w", err)
	}
	students, err := services.NewStudentService(auth, postgres)
	if err != nil {
		return fmt.Errorf("configure student access: %w", err)
	}
	learning, err := services.NewLearningService(auth, postgres)
	if err != nil {
		return fmt.Errorf("configure learning structure: %w", err)
	}
	consentTexts, err := services.NewConsentTextCatalog(
		cfg.ConsentTextDir,
		cfg.ConsentOperator,
		cfg.ConsentOperatorBIN,
		cfg.ConsentContactEmail,
	)
	if err != nil {
		return fmt.Errorf("configure consent texts: %w", err)
	}
	rabbitMQ := processing.NewRabbitMQ(cfg.RabbitMQURL)
	materialObjects, err := storage.NewMinIO(
		cfg.MinIOEndpoint,
		cfg.MinIOAccessKey,
		cfg.MinIOSecretKey,
		cfg.MinIOBucket,
		cfg.MinIOUseSSL,
	)
	if err != nil {
		return fmt.Errorf("configure MinIO material storage: %w", err)
	}
	materialsTopics, err := services.NewMaterialsTopicsService(
		auth,
		postgres,
		materialObjects,
		rabbitMQ,
	)
	if err != nil {
		return fmt.Errorf("configure material and topic management: %w", err)
	}
	audioObjects, err := storage.NewMinIOWithPublicEndpoint(
		cfg.MinIOEndpoint,
		cfg.MinIOPublicEndpoint,
		cfg.MinIOAccessKey,
		cfg.MinIOSecretKey,
		cfg.MinIOAudioBucket,
		cfg.MinIOUseSSL,
	)
	if err != nil {
		return fmt.Errorf("configure MinIO audio storage: %w", err)
	}
	consents, err := services.NewConsentService(auth, postgres, consentTexts, audioObjects)
	if err != nil {
		return fmt.Errorf("configure consent management: %w", err)
	}
	lessons, err := services.NewLessonService(auth, postgres, audioObjects, rabbitMQ)
	if err != nil {
		return fmt.Errorf("configure lesson upload service: %w", err)
	}
	mlEvents, err := services.NewMLEventService(postgres, audioObjects, rabbitMQ)
	if err != nil {
		return fmt.Errorf("configure ML event processing: %w", err)
	}
	consumerCtx, stopConsumer := context.WithCancel(context.Background())
	defer stopConsumer()
	go func() {
		if err := rabbitMQ.RunEventConsumer(consumerCtx, mlEvents, logger); err != nil {
			logger.Error("ML event consumer stopped", "error", err)
		}
	}()
	server := &http.Server{
		Addr: ":" + cfg.Port,
		Handler: handlers.NewRouter(
			health, auth, students, learning, consents, consentTexts, lessons, logger, cfg.CorsOrigin, cfg.Env == "production", materialsTopics,
		),
		ReadHeaderTimeout: 5 * time.Second,
	}
	logger.Info("server started", "address", server.Addr)

	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("serve API: %w", err)
	}
	return nil
}
