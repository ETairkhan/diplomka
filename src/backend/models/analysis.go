package models

import (
	"encoding/json"
	"math"
	"time"
)

type LessonTranscript struct {
	LessonID   string              `json:"lesson_id"`
	Language   string              `json:"language"`
	DurationMS int64               `json:"duration_ms"`
	Speakers   []TranscriptSpeaker `json:"speakers"`
	Segments   []TranscriptSegment `json:"segments"`
	Pauses     []TranscriptPause   `json:"pauses"`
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

type LessonAnalysis struct {
	LessonID        string                `json:"lesson_id"`
	LessonIndex     *float64              `json:"lesson_index"`
	Colour          *string               `json:"colour"`
	Summary         string                `json:"summary"`
	OutsideMaterial []json.RawMessage     `json:"outside_material"`
	Recommendations []json.RawMessage     `json:"recommendations"`
	Topics          []LessonTopicAnalysis `json:"topics"`
}

type LessonTopicAnalysis struct {
	TopicID              string            `json:"topic_id"`
	Title                string            `json:"title"`
	Status               string            `json:"status"`
	ModelStatus          string            `json:"model_status"`
	ConfirmedAt          *time.Time        `json:"confirmed_at"`
	Discussed            bool              `json:"discussed"`
	Reason               string            `json:"reason"`
	RepeatedExplanations int               `json:"repeated_explanations"`
	Fragments            []json.RawMessage `json:"fragments"`
	Evidence             []json.RawMessage `json:"evidence"`
	Index                *float64          `json:"index"`
	Colour               *string           `json:"colour"`
}

func TopicAssessment(status string) (*float64, *string, bool) {
	score := 0.0
	switch status {
	case "learned":
		score = 100
	case "partly_learned":
		score = 50
	case "not_learned":
		score = 0
	case "not_assessed":
		return nil, nil, true
	default:
		return nil, nil, false
	}
	colour := AssessmentColour(score)
	return &score, &colour, true
}

func CalculateLessonAssessment(scores []float64) (*float64, *string) {
	if len(scores) == 0 {
		return nil, nil
	}
	total := 0.0
	for _, score := range scores {
		total += score
	}
	index := total / float64(len(scores))
	colour := AssessmentColour(index)
	return &index, &colour
}

func AssessmentColour(index float64) string {
	switch {
	case math.IsNaN(index) || index < 50:
		return "red"
	case index < 80:
		return "yellow"
	default:
		return "green"
	}
}
