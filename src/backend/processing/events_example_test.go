package processing

import (
	"encoding/json"
	"errors"
	"os"
	"testing"
)

// The example is made by the ML worker, so it checks the contract from both sides.
func TestDecodeEventAcceptsWorkerExample(t *testing.T) {
	data, err := os.ReadFile("testdata/events-example.json")
	if err != nil {
		t.Fatal(err)
	}
	var messages []json.RawMessage
	if err := json.Unmarshal(data, &messages); err != nil {
		t.Fatal(err)
	}
	kinds := map[string]int{}
	for i, message := range messages {
		event, err := DecodeEvent(message)
		if err != nil {
			t.Fatalf("message %d: %v", i, err)
		}
		if event.Result != nil {
			kinds[event.Result.Kind]++
		}
	}
	if kinds["transcript"] != 1 || kinds["analysis"] != 1 || kinds["topics"] != 1 {
		t.Fatalf("unexpected results: %v", kinds)
	}
}

func TestDecodeEventKeepsIDsOfInvalidResult(t *testing.T) {
	event, err := DecodeEvent([]byte(`{
		"message_id":"6bb5b1d4-6e8c-5dee-a253-9ac2f47d5924",
		"schema_version":"1.1","created_at":"2026-12-26T20:09:10Z",
		"type":"result","lesson_id":"9c0e0126-55c1-4478-9403-000ed8e4c6a0","material_id":null,
		"model_version":"test","payload":{"kind":"transcript","language":"xx"}
	}`))
	if !errors.Is(err, ErrPermanentEvent) || event.LessonID == nil || event.Type != "result" {
		t.Fatalf("event = %+v, error = %v", event, err)
	}
}
