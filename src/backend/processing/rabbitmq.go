package processing

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

const materialTasksQueue = "ml.tasks"

type ExtractTopicsJob struct {
	MessageID        string    `json:"message_id"`
	SchemaVersion    string    `json:"schema_version"`
	CreatedAt        time.Time `json:"created_at"`
	Type             string    `json:"type"`
	LessonID         *string   `json:"lesson_id"`
	MaterialID       string    `json:"material_id"`
	SubjectID        string    `json:"subject_id"`
	ObjectKey        string    `json:"object_key"`
	FileName         string    `json:"file_name"`
	TeachingLanguage string    `json:"teaching_language"`
}

type RabbitMQ struct {
	url string
}

func NewRabbitMQ(url string) *RabbitMQ {
	return &RabbitMQ{url: url}
}

func (q *RabbitMQ) PublishExtractTopics(ctx context.Context, job ExtractTopicsJob) error {
	body, err := json.Marshal(job)
	if err != nil {
		return fmt.Errorf("encode extract_topics message: %w", err)
	}
	connection, err := amqp.Dial(q.url)
	if err != nil {
		return fmt.Errorf("connect to RabbitMQ: %w", err)
	}
	defer func() {
		if err := connection.Close(); err != nil {
			slog.Default().Warn("close RabbitMQ connection", "error", err)
		}
	}()

	channel, err := connection.Channel()
	if err != nil {
		return fmt.Errorf("open RabbitMQ channel: %w", err)
	}
	defer func() {
		if err := channel.Close(); err != nil {
			slog.Default().Warn("close RabbitMQ channel", "error", err)
		}
	}()

	if _, err := channel.QueueDeclare(materialTasksQueue, true, false, false, false, nil); err != nil {
		return fmt.Errorf("declare material task queue: %w", err)
	}
	if err := channel.PublishWithContext(ctx, "", materialTasksQueue, true, false, amqp.Publishing{
		DeliveryMode: amqp.Persistent,
		ContentType:  "application/json",
		MessageId:    job.MessageID,
		Type:         job.Type,
		Timestamp:    job.CreatedAt,
		Body:         body,
	}); err != nil {
		return fmt.Errorf("publish extract_topics message: %w", err)
	}
	return nil
}
