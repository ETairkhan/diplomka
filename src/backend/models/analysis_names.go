package models

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

// Labels that replace the real names before any LLM call (FR-7.6).
const (
	TeacherLabel = "Teacher"
	StudentLabel = "Student 1"
)

// The model writes in Russian too and may add an ending to a label: "Teacher'у". The ending
// is dropped together with the label, because it does not fit the name.
var participantLabel = regexp.MustCompile(
	`\b(` + TeacherLabel + `|` + StudentLabel + `)\b(?:['’]?\p{Cyrillic}{1,3})?`)

// RestoreNames puts the real names back into the texts written by the model. The database
// keeps the labels, so the stored analysis stays anonymised. Topic titles are not changed:
// they are written by the teacher and never had labels.
func (a *LessonAnalysis) RestoreNames(teacher, student string) error {
	restore := func(text string) string { return restoreNames(text, teacher, student) }
	a.Summary = restore(a.Summary)
	for i, recommendation := range a.Recommendations {
		var text string
		if json.Unmarshal(recommendation, &text) != nil {
			continue
		}
		restored, err := json.Marshal(restore(text))
		if err != nil {
			return fmt.Errorf("encode recommendation: %w", err)
		}
		a.Recommendations[i] = restored
	}
	if err := restoreFields(a.OutsideMaterial, restore, "title", "comment"); err != nil {
		return err
	}
	for i := range a.Topics {
		a.Topics[i].Reason = restore(a.Topics[i].Reason)
		if err := restoreFields(a.Topics[i].Evidence, restore, "quote", "comment"); err != nil {
			return err
		}
	}
	return nil
}

func restoreNames(text, teacher, student string) string {
	return participantLabel.ReplaceAllStringFunc(text, func(match string) string {
		if strings.HasPrefix(match, TeacherLabel) {
			return teacher
		}
		return student
	})
}

func restoreFields(items []json.RawMessage, restore func(string) string, fields ...string) error {
	for i, item := range items {
		var object map[string]json.RawMessage
		if json.Unmarshal(item, &object) != nil || object == nil {
			continue
		}
		for _, field := range fields {
			var text *string
			if json.Unmarshal(object[field], &text) != nil || text == nil {
				continue
			}
			restored, err := json.Marshal(restore(*text))
			if err != nil {
				return fmt.Errorf("encode analysis %s: %w", field, err)
			}
			object[field] = restored
		}
		restored, err := json.Marshal(object)
		if err != nil {
			return fmt.Errorf("encode analysis item: %w", err)
		}
		items[i] = restored
	}
	return nil
}
