package processing

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"
	"time"
)

var (
	ErrPermanentEvent = errors.New("permanent ML event error")
	uuidPattern       = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

type EventHandler interface {
	HandleMLEvent(context.Context, Event) error
	// RejectMLEvent records that an event can not be processed, so that its lesson
	// or material becomes failed instead of staying in processing forever.
	RejectMLEvent(context.Context, Event, error) error
}

type Event struct {
	MessageID     string
	SchemaVersion string
	CreatedAt     time.Time
	Type          string
	LessonID      *string
	MaterialID    *string
	Status        *StatusEvent
	Result        *ResultEvent
	Raw           json.RawMessage
}

type StatusEvent struct {
	Stage   string
	State   string
	Attempt int
	Error   *string
}

type ResultEvent struct {
	ModelVersion  string
	PromptVersion *string
	Kind          string
	Topics        []SuggestedTopicResult
	Transcript    *TranscriptResult
	Analysis      *AnalysisResult
	Reports       *ReportsResult
}

type SuggestedTopicResult struct {
	Title       string
	Description string
	Location    *string
}

type TranscriptResult struct {
	Language   string
	DurationMS int64
	Speakers   []TranscriptSpeaker
	Segments   []TranscriptSegment
	Pauses     []TranscriptPause
}

type TranscriptSpeaker struct {
	Label string `json:"label"`
	Role  string `json:"role"`
}

type TranscriptSegment struct {
	Speaker  string           `json:"speaker"`
	StartMS  int64            `json:"start_ms"`
	EndMS    int64            `json:"end_ms"`
	Language *string          `json:"language"`
	Text     string           `json:"text"`
	Words    []TranscriptWord `json:"words"`
}

type TranscriptWord struct {
	Text        string  `json:"text"`
	StartMS     int64   `json:"start_ms"`
	EndMS       int64   `json:"end_ms"`
	Probability float64 `json:"probability"`
}

type TranscriptPause struct {
	AfterSegment int   `json:"after_segment"`
	StartMS      int64 `json:"start_ms"`
	EndMS        int64 `json:"end_ms"`
}

type AnalysisResult struct {
	Topics          []AnalyzedTopic
	OutsideMaterial []json.RawMessage `json:"outside_material"`
	Summary         string
	Recommendations []json.RawMessage
}

type AnalyzedTopic struct {
	TopicID              string            `json:"topic_id"`
	Title                string            `json:"title"`
	Status               string            `json:"status"`
	Discussed            bool              `json:"discussed"`
	Reason               string            `json:"reason"`
	RepeatedExplanations int               `json:"repeated_explanations"`
	Fragments            []json.RawMessage `json:"fragments"`
	Evidence             []json.RawMessage `json:"evidence"`
}

type ReportsResult struct {
	Teacher string
	Student StudentReport
	Parent  *string
}

type StudentReport struct {
	Title   string        `json:"title"`
	Summary string        `json:"summary"`
	Topics  []TopicAdvice `json:"topics"`
}

type TopicAdvice struct {
	TopicID string `json:"topic_id"`
	Advice  string `json:"advice"`
}

type eventEnvelope struct {
	MessageID     string          `json:"message_id"`
	SchemaVersion string          `json:"schema_version"`
	CreatedAt     time.Time       `json:"created_at"`
	Type          string          `json:"type"`
	LessonID      *string         `json:"lesson_id"`
	MaterialID    *string         `json:"material_id"`
	Stage         string          `json:"stage"`
	State         string          `json:"state"`
	Attempt       *int            `json:"attempt"`
	Error         *string         `json:"error"`
	Payload       json.RawMessage `json:"payload"`
	ModelVersion  string          `json:"model_version"`
	PromptVersion *string         `json:"prompt_version"`
}

type topicResultPayload struct {
	Kind   string                 `json:"kind"`
	Topics []SuggestedTopicResult `json:"topics"`
}

type transcriptResultPayload struct {
	Kind       string              `json:"kind"`
	Language   string              `json:"language"`
	DurationMS int64               `json:"duration_ms"`
	Speakers   []TranscriptSpeaker `json:"speakers"`
	Segments   []TranscriptSegment `json:"segments"`
	Pauses     []TranscriptPause   `json:"pauses"`
}

type analysisResultPayload struct {
	Kind     string          `json:"kind"`
	Analysis json.RawMessage `json:"analysis"`
}

type analysisData struct {
	Topics          []AnalyzedTopic   `json:"topics"`
	OutsideMaterial []json.RawMessage `json:"outside_material"`
	Summary         string            `json:"summary"`
	Recommendations []json.RawMessage `json:"recommendations"`
}

type reportsResultPayload struct {
	Kind    string        `json:"kind"`
	Teacher string        `json:"teacher"`
	Student StudentReport `json:"student"`
	Parent  *string       `json:"parent"`
}

// DecodeEvent reads one message from ml.events. When only the content is invalid, the
// returned event still has its ids, type and result kind, so the caller can record the failure.
func DecodeEvent(raw []byte) (Event, error) {
	var envelope eventEnvelope
	if err := decodeStrict(raw, &envelope); err != nil {
		return Event{}, permanentEventError("decode event envelope", err)
	}
	if !uuidPattern.MatchString(envelope.MessageID) {
		return Event{}, permanentEventError("invalid message_id", nil)
	}
	if envelope.SchemaVersion != "1.1" && envelope.SchemaVersion != "1.2" {
		return Event{}, permanentEventError("unsupported schema_version", nil)
	}
	if envelope.CreatedAt.IsZero() {
		return Event{}, permanentEventError("created_at is required", nil)
	}
	if (envelope.LessonID == nil) == (envelope.MaterialID == nil) {
		return Event{}, permanentEventError("exactly one of lesson_id and material_id is required", nil)
	}
	for _, id := range []*string{envelope.LessonID, envelope.MaterialID} {
		if id != nil && !uuidPattern.MatchString(*id) {
			return Event{}, permanentEventError("invalid lesson_id or material_id", nil)
		}
	}

	event := Event{
		MessageID:     envelope.MessageID,
		SchemaVersion: envelope.SchemaVersion,
		CreatedAt:     envelope.CreatedAt,
		Type:          envelope.Type,
		LessonID:      envelope.LessonID,
		MaterialID:    envelope.MaterialID,
		Raw:           append(json.RawMessage(nil), raw...),
	}
	switch envelope.Type {
	case "status":
		if envelope.Payload != nil || envelope.ModelVersion != "" || envelope.PromptVersion != nil {
			return Event{}, permanentEventError("status event contains result fields", nil)
		}
		attempt := 1
		if envelope.Attempt != nil {
			attempt = *envelope.Attempt
		}
		status := &StatusEvent{
			Stage:   envelope.Stage,
			State:   envelope.State,
			Attempt: attempt,
			Error:   envelope.Error,
		}
		if err := validateStatus(status); err != nil {
			return event, permanentEventError("invalid status event", err)
		}
		event.Status = status
	case "result":
		if envelope.Payload == nil || envelope.ModelVersion == "" ||
			envelope.Stage != "" || envelope.State != "" || envelope.Attempt != nil || envelope.Error != nil {
			return Event{}, permanentEventError("result payload and model_version are required", nil)
		}
		result, err := decodeResult(envelope)
		if err != nil {
			event.Result = &ResultEvent{Kind: resultKind(envelope.Payload)}
			return event, permanentEventError("invalid result event", err)
		}
		if (result.Kind == "topics") != (event.MaterialID != nil) {
			return Event{}, permanentEventError("topics results require material_id; other results require lesson_id", nil)
		}
		event.Result = result
	default:
		return Event{}, permanentEventError("unsupported event type", nil)
	}
	return event, nil
}

func resultKind(payload json.RawMessage) string {
	var header struct {
		Kind string `json:"kind"`
	}
	_ = json.Unmarshal(payload, &header)
	return header.Kind
}

func decodeResult(envelope eventEnvelope) (*ResultEvent, error) {
	var payloadHeader struct {
		Kind string `json:"kind"`
	}
	if err := json.Unmarshal(envelope.Payload, &payloadHeader); err != nil {
		return nil, fmt.Errorf("read result kind: %w", err)
	}
	result := &ResultEvent{
		ModelVersion:  envelope.ModelVersion,
		PromptVersion: envelope.PromptVersion,
		Kind:          payloadHeader.Kind,
	}
	switch payloadHeader.Kind {
	case "topics":
		var payload topicResultPayload
		if err := decodeStrict(envelope.Payload, &payload); err != nil {
			return nil, err
		}
		for _, topic := range payload.Topics {
			if strings.TrimSpace(topic.Title) == "" ||
				topic.Location != nil && len(*topic.Location) > 500 ||
				envelope.SchemaVersion == "1.2" && (topic.Location == nil || strings.TrimSpace(*topic.Location) == "") {
				return nil, errors.New("topic title or location is invalid")
			}
		}
		result.Topics = payload.Topics
	case "transcript":
		var payload transcriptResultPayload
		if err := decodeStrict(envelope.Payload, &payload); err != nil {
			return nil, err
		}
		if err := validateTranscript(payload); err != nil {
			return nil, err
		}
		result.Transcript = &TranscriptResult{
			Language:   payload.Language,
			DurationMS: payload.DurationMS,
			Speakers:   payload.Speakers,
			Segments:   payload.Segments,
			Pauses:     payload.Pauses,
		}
	case "analysis":
		var payload analysisResultPayload
		if err := decodeStrict(envelope.Payload, &payload); err != nil {
			return nil, err
		}
		var analysis analysisData
		if err := json.Unmarshal(payload.Analysis, &analysis); err != nil {
			return nil, fmt.Errorf("decode analysis content: %w", err)
		}
		for _, topic := range analysis.Topics {
			if !uuidPattern.MatchString(topic.TopicID) || strings.TrimSpace(topic.Title) == "" ||
				topic.Status != "learned" && topic.Status != "partly_learned" &&
					topic.Status != "not_learned" && topic.Status != "not_assessed" ||
				topic.RepeatedExplanations < 0 {
				return nil, errors.New("analysis topic is invalid")
			}
		}
		result.Analysis = &AnalysisResult{
			Topics:          analysis.Topics,
			OutsideMaterial: analysis.OutsideMaterial,
			Summary:         analysis.Summary,
			Recommendations: analysis.Recommendations,
		}
	case "reports":
		var payload reportsResultPayload
		if err := decodeStrict(envelope.Payload, &payload); err != nil {
			return nil, err
		}
		if strings.TrimSpace(payload.Student.Title) == "" || strings.TrimSpace(payload.Student.Summary) == "" {
			return nil, errors.New("student report is invalid")
		}
		for _, topic := range payload.Student.Topics {
			if !uuidPattern.MatchString(topic.TopicID) || strings.TrimSpace(topic.Advice) == "" {
				return nil, errors.New("student report topic is invalid")
			}
		}
		result.Reports = &ReportsResult{Teacher: payload.Teacher, Student: payload.Student, Parent: payload.Parent}
	default:
		return nil, fmt.Errorf("unsupported result kind %q", payloadHeader.Kind)
	}
	return result, nil
}

func validateStatus(status *StatusEvent) error {
	stages := map[string]bool{
		"material_extraction": true, "topic_generation": true, "audio_preparation": true,
		"denoise_vad": true, "transcription": true, "diarization": true,
		"analysis": true, "report_generation": true,
	}
	states := map[string]bool{
		"queued": true, "processing": true, "completed": true, "failed": true, "retrying": true,
	}
	if !stages[status.Stage] || !states[status.State] || status.Attempt < 1 || status.Attempt > 3 {
		return errors.New("stage, state, or attempt is invalid")
	}
	if status.State == "failed" && (status.Error == nil || strings.TrimSpace(*status.Error) == "") {
		return errors.New("failed status requires error")
	}
	return nil
}

func validateTranscript(payload transcriptResultPayload) error {
	const maxSegmentTimestamp = int64(1<<31 - 1)
	if payload.Language != "en" && payload.Language != "ru" && payload.Language != "mixed" {
		return errors.New("transcript language is invalid")
	}
	if payload.DurationMS < 0 {
		return errors.New("transcript duration is negative")
	}
	speakers := make(map[string]bool, len(payload.Speakers))
	for _, speaker := range payload.Speakers {
		if speaker.Label == "" || speakers[speaker.Label] ||
			speaker.Role != "teacher" && speaker.Role != "student" && speaker.Role != "unknown" {
			return errors.New("transcript speaker is invalid")
		}
		speakers[speaker.Label] = true
	}
	for _, segment := range payload.Segments {
		if !speakers[segment.Speaker] || segment.StartMS < 0 || segment.EndMS < segment.StartMS ||
			segment.StartMS > maxSegmentTimestamp || segment.EndMS > maxSegmentTimestamp {
			return errors.New("transcript segment is invalid")
		}
		if segment.Language != nil && *segment.Language != "en" && *segment.Language != "ru" {
			return errors.New("transcript segment language is invalid")
		}
		for _, word := range segment.Words {
			if word.StartMS < 0 || word.EndMS < word.StartMS ||
				word.StartMS > maxSegmentTimestamp || word.EndMS > maxSegmentTimestamp ||
				word.Probability < 0 || word.Probability > 1 {
				return errors.New("transcript word is invalid")
			}
		}
	}
	for _, pause := range payload.Pauses {
		if pause.AfterSegment < 0 || pause.StartMS < 0 || pause.EndMS < pause.StartMS ||
			pause.StartMS > maxSegmentTimestamp || pause.EndMS > maxSegmentTimestamp {
			return errors.New("transcript pause is invalid")
		}
	}
	return nil
}

func decodeStrict(raw []byte, target any) error {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		return err
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		if err == nil {
			return errors.New("unexpected content after event")
		}
		return err
	}
	return nil
}

func permanentEventError(message string, err error) error {
	if err == nil {
		return fmt.Errorf("%w: %s", ErrPermanentEvent, message)
	}
	return fmt.Errorf("%w: %s: %v", ErrPermanentEvent, message, err)
}
