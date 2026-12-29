package models

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestRestoreNames(t *testing.T) {
	analysis := LessonAnalysis{
		Summary:         "Teacher объяснил правило, Student 1 ответил Teacher'у. Teachers and Student 12 stay.",
		Recommendations: []json.RawMessage{json.RawMessage(`"Повторить со Student 1 тему"`)},
		OutsideMaterial: []json.RawMessage{json.RawMessage(`{"start_ms":10,"end_ms":20,"title":"Кино","comment":"Student 1 рассказал о фильме"}`)},
		Topics: []LessonTopicAnalysis{{
			Title: "Teacher training", Reason: "Student 1's answer is right",
			Evidence: []json.RawMessage{json.RawMessage(
				`{"segment":3,"start_ms":21980,"quote":"Thank you, Teacher","comment":"Student 1 прав","material":{"file":"Teacher.pdf","place":"page 1"}}`)},
		}},
	}
	if err := analysis.RestoreNames("Алия $1", "Teacher Тимур"); err != nil {
		t.Fatal(err)
	}
	if want := "Алия $1 объяснил правило, Teacher Тимур ответил Алия $1. Teachers and Student 12 stay."; analysis.Summary != want {
		t.Errorf("summary = %q", analysis.Summary)
	}
	if want := `"Повторить со Teacher Тимур тему"`; string(analysis.Recommendations[0]) != want {
		t.Errorf("recommendation = %s", analysis.Recommendations[0])
	}
	if outside := string(analysis.OutsideMaterial[0]); !strings.Contains(outside, `"Teacher Тимур рассказал о фильме"`) ||
		!strings.Contains(outside, `"start_ms":10`) {
		t.Errorf("outside material = %s", outside)
	}
	topic := analysis.Topics[0]
	if topic.Title != "Teacher training" || topic.Reason != "Teacher Тимур's answer is right" {
		t.Errorf("topic = %+v", topic)
	}
	evidence := string(topic.Evidence[0])
	for _, part := range []string{`"Thank you, Алия $1"`, `"Teacher Тимур прав"`, `"file":"Teacher.pdf"`, `"segment":3`} {
		if !strings.Contains(evidence, part) {
			t.Errorf("evidence has no %s: %s", part, evidence)
		}
	}
}
