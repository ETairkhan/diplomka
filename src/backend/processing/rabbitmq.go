package processing

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

const materialTasksQueue = "ml.tasks"
const mlEventsQueue = "ml.events"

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

type ConfirmedTopic struct {
	TopicID string `json:"topic_id"`
	Title   string `json:"title"`
}

type LessonMaterial struct {
	ObjectKey string `json:"object_key"`
	FileName  string `json:"file_name"`
}

type Participant struct {
	Name  string `json:"name"`
	Label string `json:"label"`
}

type ProcessLessonJob struct {
	MessageID       string           `json:"message_id"`
	SchemaVersion   string           `json:"schema_version"`
	CreatedAt       time.Time        `json:"created_at"`
	Type            string           `json:"type"`
	LessonID        string           `json:"lesson_id"`
	AudioObjectKey  string           `json:"audio_object_key"`
	Language        string           `json:"language"`
	Materials       []LessonMaterial `json:"materials"`
	ConfirmedTopics []ConfirmedTopic `json:"confirmed_topics"`
	Participants    []Participant    `json:"participants"`
	Denoise         bool             `json:"denoise"`
	// Speakers are the roles corrected by the teacher.
	Speakers []TranscriptSpeaker `json:"speakers,omitempty"`
}

type WriteReportsJob struct {
	MessageID       string               `json:"message_id"`
	SchemaVersion   string               `json:"schema_version"`
	CreatedAt       time.Time            `json:"created_at"`
	Type            string               `json:"type"`
	LessonID        string               `json:"lesson_id"`
	Analysis        WriteReportsAnalysis `json:"analysis"`
	LessonIndex     float64              `json:"lesson_index"`
	Topics          []TopicScore         `json:"topics"`
	ReaderLanguages ReaderLanguages      `json:"reader_languages"`
}

type WriteReportsAnalysis struct {
	Topics          []AnalyzedTopic   `json:"topics"`
	OutsideMaterial []json.RawMessage `json:"outside_material"`
	Summary         string            `json:"summary"`
	Recommendations []json.RawMessage `json:"recommendations"`
}

type TopicScore struct {
	TopicID string  `json:"topic_id"`
	Index   float64 `json:"index"`
	Colour  string  `json:"colour"`
}

type ReaderLanguages struct {
	Teacher string  `json:"teacher"`
	Student string  `json:"student"`
	Parent  *string `json:"parent"`
}

type RabbitMQ struct {
	url string
}

func NewRabbitMQ(url string) *RabbitMQ {
	return &RabbitMQ{url: url}
}

func (q *RabbitMQ) PublishExtractTopics(ctx context.Context, job ExtractTopicsJob) error {
	return q.publish(ctx, job.MessageID, job.Type, job.CreatedAt, job)
}

func (q *RabbitMQ) PublishProcessLesson(ctx context.Context, job ProcessLessonJob) error {
	return q.publish(ctx, job.MessageID, job.Type, job.CreatedAt, job)
}

func (q *RabbitMQ) PublishWriteReports(ctx context.Context, job WriteReportsJob) error {
	return q.publish(ctx, job.MessageID, job.Type, job.CreatedAt, job)
}

func (q *RabbitMQ) RunEventConsumer(ctx context.Context, handler EventHandler, logger *slog.Logger) error {
	if logger == nil {
		logger = slog.Default()
	}
	backoff := time.Second
	for {
		if ctx.Err() != nil {
			return nil
		}
		startedAt := time.Now()
		if err := q.consumeEvents(ctx, handler, logger); err != nil && ctx.Err() == nil {
			logger.ErrorContext(ctx, "ML event consumer stopped; reconnecting", "error", err)
		}
		if time.Since(startedAt) > time.Minute {
			backoff = time.Second
		}
		timer := time.NewTimer(backoff)
		select {
		case <-ctx.Done():
			if !timer.Stop() {
				<-timer.C
			}
			return nil
		case <-timer.C:
		}
		if backoff < 30*time.Second {
			backoff *= 2
		}
	}
}

func (q *RabbitMQ) consumeEvents(ctx context.Context, handler EventHandler, logger *slog.Logger) error {
	connection, err := amqp.Dial(q.url)
	if err != nil {
		return fmt.Errorf("connect to RabbitMQ events: %w", err)
	}
	defer func() {
		if err := connection.Close(); err != nil {
			logger.WarnContext(ctx, "close RabbitMQ event connection", "error", err)
		}
	}()

	channel, err := connection.Channel()
	if err != nil {
		return fmt.Errorf("open RabbitMQ event channel: %w", err)
	}
	defer func() {
		if err := channel.Close(); err != nil {
			logger.WarnContext(ctx, "close RabbitMQ event channel", "error", err)
		}
	}()
	if _, err := channel.QueueDeclare(mlEventsQueue, true, false, false, false, nil); err != nil {
		return fmt.Errorf("declare RabbitMQ event queue: %w", err)
	}
	if err := channel.Qos(1, 0, false); err != nil {
		return fmt.Errorf("configure RabbitMQ event prefetch: %w", err)
	}
	deliveries, err := channel.Consume(mlEventsQueue, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consume RabbitMQ events: %w", err)
	}

	for {
		select {
		case <-ctx.Done():
			return nil
		case delivery, ok := <-deliveries:
			if !ok {
				return errors.New("RabbitMQ event delivery channel closed")
			}
			event, err := DecodeEvent(delivery.Body)
			if err != nil {
				logger.ErrorContext(ctx, "reject invalid ML event", "error", err, "message_id", event.MessageID)
				if event.MessageID != "" {
					if recordErr := handler.RejectMLEvent(ctx, event, err); recordErr != nil {
						return fmt.Errorf("record invalid ML event: %w", recordErr)
					}
				}
				if rejectErr := delivery.Reject(false); rejectErr != nil {
					return fmt.Errorf("reject invalid ML event: %w", rejectErr)
				}
				continue
			}
			if err := handler.HandleMLEvent(ctx, event); err != nil {
				if errors.Is(err, ErrPermanentEvent) {
					logger.ErrorContext(ctx, "reject unprocessable ML event", "error", err, "message_id", event.MessageID)
					if recordErr := handler.RejectMLEvent(ctx, event, err); recordErr != nil {
						return fmt.Errorf("record unprocessable ML event: %w", recordErr)
					}
					if rejectErr := delivery.Reject(false); rejectErr != nil {
						return fmt.Errorf("reject unprocessable ML event: %w", rejectErr)
					}
					continue
				}
				return fmt.Errorf("persist ML event %s: %w", event.MessageID, err)
			}
			if err := delivery.Ack(false); err != nil {
				return fmt.Errorf("acknowledge ML event %s: %w", event.MessageID, err)
			}
		}
	}
}

func (q *RabbitMQ) publish(ctx context.Context, messageID, messageType string, createdAt time.Time, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("encode %s message: %w", messageType, err)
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
		MessageId:    messageID,
		Type:         messageType,
		Timestamp:    createdAt,
		Body:         body,
	}); err != nil {
		return fmt.Errorf("publish %s message: %w", messageType, err)
	}
	return nil
}
