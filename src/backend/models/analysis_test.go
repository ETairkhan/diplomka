package models

import "testing"

func TestTopicAssessmentScoresAndColours(t *testing.T) {
	tests := []struct {
		status string
		score  *float64
		colour *string
	}{
		{status: "learned", score: floatPointer(100), colour: stringPointer("green")},
		{status: "partly_learned", score: floatPointer(50), colour: stringPointer("yellow")},
		{status: "not_learned", score: floatPointer(0), colour: stringPointer("red")},
		{status: "not_assessed"},
	}
	for _, test := range tests {
		score, colour, ok := TopicAssessment(test.status)
		if !ok || !sameFloatPointer(score, test.score) || !sameStringPointer(colour, test.colour) {
			t.Errorf("TopicAssessment(%q) = (%v, %v, %t)", test.status, score, colour, ok)
		}
	}
	if _, _, ok := TopicAssessment("unknown"); ok {
		t.Fatal("unknown status was accepted")
	}
}

func TestCalculateLessonAssessmentExcludesUnassessedScores(t *testing.T) {
	index, colour := CalculateLessonAssessment([]float64{100, 50, 0})
	if index == nil || *index != 50 || colour == nil || *colour != "yellow" {
		t.Fatalf("average should be 50/yellow, got %v/%v", index, colour)
	}
	index, colour = CalculateLessonAssessment(nil)
	if index != nil || colour != nil {
		t.Fatalf("empty assessed topic set should have no index or colour, got %v/%v", index, colour)
	}
	if got := AssessmentColour(79); got != "yellow" {
		t.Fatalf("79 should be yellow, got %q", got)
	}
	if got := AssessmentColour(80); got != "green" {
		t.Fatalf("80 should be green, got %q", got)
	}
}

func floatPointer(value float64) *float64 { return &value }
func stringPointer(value string) *string  { return &value }

func sameFloatPointer(left, right *float64) bool {
	return left == nil && right == nil || left != nil && right != nil && *left == *right
}

func sameStringPointer(left, right *string) bool {
	return left == nil && right == nil || left != nil && right != nil && *left == *right
}
