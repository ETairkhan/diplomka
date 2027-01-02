package processing

import (
	"errors"
	"testing"
)

func TestDecodeEventSupportsV11AndV12(t *testing.T) {
	tests := []struct {
		name      string
		message   string
		wantType  string
		wantTopic string
	}{
		{
			name: "version 1.1 status",
			message: `{
				"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
				"schema_version":"1.1","created_at":"2026-12-26T20:09:10Z",
				"type":"status","lesson_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0",
				"material_id":null,"stage":"transcription","state":"processing","attempt":1,"error":null
			}`,
			wantType: "status",
		},
		{
			name: "status default attempt",
			message: `{
				"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
				"schema_version":"1.2","created_at":"2026-12-26T20:09:10Z",
				"type":"status","lesson_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0",
				"material_id":null,"stage":"transcription","state":"processing"
			}`,
			wantType: "status",
		},
		{
			name: "version 1.1 topic result without location",
			message: `{
				"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
				"schema_version":"1.1","created_at":"2026-12-26T20:09:10Z",
				"type":"result","lesson_id":null,"material_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0",
				"model_version":"test","payload":{"kind":"topics","topics":[{"title":"Fractions","description":"Basic fractions"}]}
			}`,
			wantType:  "result",
			wantTopic: "Fractions",
		},
		{
			name: "version 1.2 topic result with location",
			message: `{
				"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
				"schema_version":"1.2","created_at":"2026-12-26T20:09:10Z",
				"type":"result","lesson_id":null,"material_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0",
				"model_version":"test","payload":{"kind":"topics","topics":[{"title":"Fractions","description":"Basic fractions","location":"Pages: 2, 4"}]}
			}`,
			wantType:  "result",
			wantTopic: "Fractions",
		},
		{
			name: "version 1.1 nested analysis result",
			message: `{
				"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
				"schema_version":"1.1","created_at":"2026-12-26T20:09:10Z",
				"type":"result","lesson_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0","material_id":null,
				"model_version":"gemini-4","payload":{"kind":"analysis","analysis":{
					"topics":[{"topic_id":"b40a507c-a154-47f6-88b3-9e002f871028","title":"Past Simple",
						"status":"learned","discussed":true,"reason":"Understood","repeated_explanations":0,
						"fragments":[{"start_ms":100,"end_ms":200}],
						"evidence":[{"segment":0,"start_ms":100,"end_ms":150,"kind":"correct","quote":"did","comment":"Correct","material":null}]}],
					"outside_material":[],"summary":"Good lesson","recommendations":["Practice questions"]
				}}
			}`,
			wantType: "result",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			event, err := DecodeEvent([]byte(test.message))
			if err != nil {
				t.Fatalf("decode event: %v", err)
			}
			if event.Type != test.wantType {
				t.Fatalf("event type = %q, want %q", event.Type, test.wantType)
			}
			if test.name == "status default attempt" && event.Status.Attempt != 1 {
				t.Fatalf("omitted attempt should default to 1, got %d", event.Status.Attempt)
			}
			if test.wantTopic != "" && (event.Result == nil || len(event.Result.Topics) != 1 ||
				event.Result.Topics[0].Title != test.wantTopic) {
				t.Fatalf("unexpected topic result: %#v", event.Result)
			}
			if test.name == "version 1.1 nested analysis result" &&
				(event.Result == nil || event.Result.Analysis == nil ||
					event.Result.Analysis.Summary != "Good lesson" || len(event.Result.Analysis.Topics) != 1) {
				t.Fatalf("unexpected nested analysis result: %#v", event.Result)
			}
		})
	}
}

func TestDecodeEventRejectsInvalidOrUnknownMessages(t *testing.T) {
	base := `{
		"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
		"schema_version":"1.1","created_at":"2026-12-26T20:09:10Z",
		"type":"status","lesson_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0",
		"material_id":null,"stage":"transcription","state":"failed","attempt":1,"error":null
	}`
	_, err := DecodeEvent([]byte(base))
	if !errors.Is(err, ErrPermanentEvent) {
		t.Fatalf("failed status without error should be permanent, got %v", err)
	}

	unknown := base[:len(base)-1] + `,"unexpected":true}`
	_, err = DecodeEvent([]byte(unknown))
	if !errors.Is(err, ErrPermanentEvent) {
		t.Fatalf("unknown field should be permanent, got %v", err)
	}

	unsupported := []byte(`{
		"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
		"schema_version":"1.3","created_at":"2026-12-26T20:09:10Z",
		"type":"status","lesson_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0",
		"material_id":null,"stage":"transcription","state":"processing","attempt":1,"error":null
	}`)
	_, err = DecodeEvent(unsupported)
	if !errors.Is(err, ErrPermanentEvent) {
		t.Fatalf("unsupported schema version should be permanent, got %v", err)
	}
}

func TestDecodeEventReadsStudentReport(t *testing.T) {
	message := func(student string) []byte {
		return []byte(`{
			"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
			"schema_version":"1.2","created_at":"2026-12-26T20:09:10Z",
			"type":"result","lesson_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0","material_id":null,
			"model_version":"test","prompt_version":"reports-v1",
			"payload":{"kind":"reports","teacher":"Lesson report","student":` + student + `,"parent":null}
		}`)
	}

	event, err := DecodeEvent(message(`{"title":"Travel","summary":"We talked about trips.",
		"topics":[{"topic_id":"b40a507c-a154-47f6-88b3-9e002f871028","advice":"Use Past Simple with a date."}]}`))
	if err != nil {
		t.Fatalf("decode reports: %v", err)
	}
	student := event.Result.Reports.Student
	if student.Title != "Travel" || len(student.Topics) != 1 ||
		student.Topics[0].Advice != "Use Past Simple with a date." {
		t.Fatalf("unexpected student report: %#v", student)
	}

	for _, invalid := range []string{
		`"We talked about trips."`,
		`{"title":"","summary":"We talked about trips.","topics":[]}`,
		`{"title":"Travel","summary":"We talked about trips.","topics":[{"topic_id":"1","advice":"Repeat."}]}`,
	} {
		if _, err := DecodeEvent(message(invalid)); !errors.Is(err, ErrPermanentEvent) {
			t.Fatalf("student report %s should be permanent, got %v", invalid, err)
		}
	}
}
