package repository

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"knowledge-control/backend/models"
	"knowledge-control/backend/processing"
)

func (e *mlExample) newUser(ctx context.Context, t *testing.T, role, language string) models.User {
	t.Helper()
	id := e.value(ctx, t, `
		INSERT INTO users (organization_id, email, password_hash, full_name, report_language)
		VALUES ($1, gen_random_uuid()::text || '@example.test', 'hash', $2, $3::lang_code) RETURNING id::text
	`, e.teacher.OrganizationID, role, language)
	return models.User{ID: id, OrganizationID: e.teacher.OrganizationID, Role: role}
}

func (e *mlExample) exec(ctx context.Context, t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := e.pool.Exec(ctx, query, args...); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
}

// analyzedAt is the time of the analysis result in events-example.json.
func (e *mlExample) analyzedAt(ctx context.Context, t *testing.T) time.Time {
	t.Helper()
	var at time.Time
	if err := e.pool.QueryRow(ctx, `SELECT created_at FROM lesson_analyses WHERE lesson_id = $1`, exampleLessonID).Scan(&at); err != nil {
		t.Fatal(err)
	}
	return at
}

func (e *mlExample) reportsEvent(ctx context.Context, t *testing.T, parent *string) processing.Event {
	t.Helper()
	lessonID, prompt := exampleLessonID, "reports-v1"
	return processing.Event{
		MessageID: e.newID(ctx, t), SchemaVersion: "1.2", CreatedAt: time.Now().Add(time.Minute), Type: "result", LessonID: &lessonID,
		Result: &processing.ResultEvent{Kind: "reports", ModelVersion: "test-model", PromptVersion: &prompt, Reports: &processing.ReportsResult{
			Teacher: "Student 1 answered well.",
			Student: processing.StudentReport{
				Title: "Travel", Summary: "You talked about trips with Teacher.",
				Topics: []processing.TopicAdvice{{TopicID: exampleTopicID, Advice: "Repeat the verbs."}},
			},
			Parent: parent,
		}},
	}
}

func TestReportsTaskUsesLabelsScoresAndReaderLanguages(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	example.deliver(ctx, t)
	analyzedAt := example.analyzedAt(ctx, t)

	task, err := example.repository.LessonReportsTask(ctx, exampleLessonID, analyzedAt)
	if err != nil {
		t.Fatal(err)
	}
	if len(task.Analysis.Topics) != 3 || len(task.Topics) != 3 || task.LessonIndex != 100 ||
		task.Topics[0].Index != 100 || task.Topics[0].Colour != "green" || task.Analysis.Summary == "" {
		t.Fatalf("unexpected task: %+v", task)
	}
	body, err := json.Marshal(task)
	if err != nil {
		t.Fatal(err)
	}
	if text := string(body); strings.Contains(text, "Timur") || strings.Contains(text, "Aliya") || !strings.Contains(text, "Student 1") {
		t.Fatalf("the task must have labels instead of names: %s", text)
	}
	// Nobody has an account yet, so the language of the teacher is used.
	if languages := task.ReaderLanguages; languages.Teacher != "en" || languages.Student != "en" || languages.Parent != nil {
		t.Fatalf("languages without accounts: %+v", languages)
	}

	// The parent who was linked first decides; a blocked account does not count.
	blocked := example.newUser(ctx, t, "parent", "en")
	first, second := example.newUser(ctx, t, "parent", "ru"), example.newUser(ctx, t, "parent", "en")
	example.exec(ctx, t, `UPDATE users SET is_active = false WHERE id = $1`, blocked.ID)
	for day, parent := range []models.User{blocked, first, second} {
		example.exec(ctx, t, `
			INSERT INTO parent_students (parent_id, student_id, created_at)
			SELECT $1, id, TIMESTAMPTZ '2026-01-01' + make_interval(days => $3) FROM students WHERE organization_id = $2
		`, parent.ID, parent.OrganizationID, day)
	}
	task, err = example.repository.LessonReportsTask(ctx, exampleLessonID, analyzedAt)
	if err != nil {
		t.Fatal(err)
	}
	if languages := task.ReaderLanguages; languages.Parent == nil || *languages.Parent != "ru" || languages.Student != "ru" {
		t.Fatalf("languages with parents: %+v", languages)
	}
	student := example.newUser(ctx, t, "student", "en")
	example.exec(ctx, t, `UPDATE students SET user_id = $1 WHERE organization_id = $2`, student.ID, student.OrganizationID)
	example.exec(ctx, t, `
		UPDATE lesson_topic_analyses SET status = 'not_assessed', score = NULL, colour = NULL WHERE lesson_id = $1
	`, exampleLessonID)
	example.exec(ctx, t, `UPDATE lesson_analyses SET lesson_index = NULL, colour = NULL WHERE lesson_id = $1`, exampleLessonID)
	task, err = example.repository.LessonReportsTask(ctx, exampleLessonID, analyzedAt)
	if err != nil {
		t.Fatal(err)
	}
	if task.ReaderLanguages.Student != "en" || task.LessonIndex != 0 || task.Topics == nil || len(task.Topics) != 0 || len(task.Analysis.Topics) != 3 {
		t.Fatalf("task without assessed topics: %+v", task)
	}

	// No task for an analysis of an old run, without consent or for a lesson that is processed again.
	if _, err := example.repository.LessonReportsTask(ctx, exampleLessonID, analyzedAt.Add(-time.Second)); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("task for another analysis: %v", err)
	}
	example.setConsent(ctx, t, false)
	if _, err := example.repository.LessonReportsTask(ctx, exampleLessonID, analyzedAt); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("task without consent: %v", err)
	}
	example.setConsent(ctx, t, true)
	if err := example.repository.HandleMLEvent(ctx, example.reportsEvent(ctx, t, nil)); err != nil {
		t.Fatal(err)
	}
	if _, err := example.repository.LessonReportsTask(ctx, exampleLessonID, analyzedAt); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("task for a lesson that has reports: %v", err)
	}
	example.exec(ctx, t, `DELETE FROM lesson_reports WHERE lesson_id = $1`, exampleLessonID)
	example.exec(ctx, t, `UPDATE lessons SET status = 'queued' WHERE id = $1`, exampleLessonID)
	if _, err := example.repository.LessonReportsTask(ctx, exampleLessonID, analyzedAt); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("task for a queued lesson: %v", err)
	}
}

func TestReportStageDoesNotHideTheAnalysis(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	example.deliver(ctx, t)
	lessonID, reason := exampleLessonID, "the language model is not available"
	for i, state := range []string{"queued", "processing", "retrying", "failed", "completed"} {
		status := &processing.StatusEvent{Stage: "report_generation", State: state, Attempt: 1}
		if state == "failed" {
			status.Error = &reason
		}
		if err := example.repository.HandleMLEvent(ctx, processing.Event{
			MessageID: example.newID(ctx, t), SchemaVersion: "1.2", CreatedAt: time.Now().Add(time.Duration(i) * time.Second),
			Type: "status", LessonID: &lessonID, Status: status,
		}); err != nil {
			t.Fatal(err)
		}
		lesson, err := example.repository.GetLesson(ctx, exampleLessonID, example.teacher)
		if err != nil {
			t.Fatal(err)
		}
		if lesson.Status != "completed" || lesson.ErrorMessage != nil {
			t.Fatalf("after %s the lesson is %s, error %v", state, lesson.Status, lesson.ErrorMessage)
		}
		if *lesson.ProcessingStage != "report_generation" || *lesson.ProcessingState != state {
			t.Fatalf("stage = %s %s, want %s", *lesson.ProcessingStage, *lesson.ProcessingState, state)
		}
	}

	// A late status of the reports does not finish a lesson that is processed again.
	example.exec(ctx, t, `UPDATE lessons SET status = 'queued' WHERE id = $1`, exampleLessonID)
	if err := example.repository.HandleMLEvent(ctx, processing.Event{
		MessageID: example.newID(ctx, t), SchemaVersion: "1.2", CreatedAt: time.Now().Add(time.Minute), Type: "status", LessonID: &lessonID,
		Status: &processing.StatusEvent{Stage: "report_generation", State: "completed", Attempt: 1},
	}); err != nil {
		t.Fatal(err)
	}
	if status := example.lessonStatus(ctx, t); status != "queued" {
		t.Fatalf("a late report status made the lesson %s", status)
	}
}

func TestBrokenReportDoesNotFailTheLesson(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	example.deliver(ctx, t)
	event, err := processing.DecodeEvent([]byte(`{
		"message_id":"` + example.newID(ctx, t) + `","schema_version":"1.2","created_at":"2027-01-09T10:00:00Z",
		"type":"result","lesson_id":"` + exampleLessonID + `","material_id":null,"model_version":"m","prompt_version":"p",
		"payload":{"kind":"reports","teacher":"text","student":"text","parent":null}
	}`))
	if !errors.Is(err, processing.ErrPermanentEvent) {
		t.Fatalf("error = %v", err)
	}
	if err := example.repository.RejectMLEvent(ctx, event, err); err != nil {
		t.Fatal(err)
	}
	if status := example.lessonStatus(ctx, t); status != "completed" {
		t.Fatalf("a broken report made the lesson %s", status)
	}
}

func TestLessonReportForStudentAndParent(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	example.deliver(ctx, t)
	repository := example.repository
	student, parent := example.newUser(ctx, t, "student", "en"), example.newUser(ctx, t, "parent", "ru")
	otherStudent, otherParent := example.newUser(ctx, t, "student", "en"), example.newUser(ctx, t, "parent", "ru")
	example.exec(ctx, t, `UPDATE students SET user_id = $1 WHERE organization_id = $2`, student.ID, student.OrganizationID)
	example.exec(ctx, t, `
		INSERT INTO parent_students (parent_id, student_id) SELECT $1, id FROM students WHERE organization_id = $2
	`, parent.ID, parent.OrganizationID)
	notFound := func(name string, user models.User) {
		t.Helper()
		if _, err := repository.GetLessonReport(ctx, exampleLessonID, user); !errors.Is(err, models.ErrNotFound) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	notFound("report that is not written yet", student)

	// No parent was linked when the report was ordered.
	if err := repository.HandleMLEvent(ctx, example.reportsEvent(ctx, t, nil)); err != nil {
		t.Fatal(err)
	}
	notFound("parent without a text", parent)

	text := "Student 1 works with Teacher."
	newer := example.reportsEvent(ctx, t, &text)
	newer.CreatedAt = newer.CreatedAt.Add(time.Minute)
	for range 2 {
		if err := repository.HandleMLEvent(ctx, newer); err != nil {
			t.Fatal(err)
		}
	}
	older := example.reportsEvent(ctx, t, nil)
	older.CreatedAt = newer.CreatedAt.Add(-time.Second)
	if err := repository.HandleMLEvent(ctx, older); err != nil {
		t.Fatal(err)
	}
	if saved := example.value(ctx, t, `
		SELECT concat_ws('|', teacher_text, parent_text, model_version, prompt_version) FROM lesson_reports WHERE lesson_id = $1
	`, exampleLessonID); saved != "Student 1 answered well.|Student 1 works with Teacher.|test-model|reports-v1" {
		t.Fatalf("saved report = %q", saved)
	}

	if _, err := repository.UpdateLessonTopicAssessment(ctx, exampleLessonID, exampleTopicID, "partly_learned", example.teacher); err != nil {
		t.Fatal(err)
	}
	const otherTopicID = "8cd7dc65-6156-49fd-9a3b-fece43a807d1"
	if _, err := repository.UpdateLessonTopicAssessment(ctx, exampleLessonID, otherTopicID, "not_assessed", example.teacher); err != nil {
		t.Fatal(err)
	}
	report, err := repository.GetLessonReport(ctx, exampleLessonID, student)
	if err != nil {
		t.Fatal(err)
	}
	if report.Title != "Travel" || report.Summary != "You talked about trips with Aliya Nurlanova." || report.DurationMS <= 0 || len(report.Topics) != 3 {
		t.Fatalf("unexpected student report: %+v", report)
	}
	for _, topic := range report.Topics {
		switch topic.TopicID {
		case exampleTopicID:
			if topic.Index == nil || *topic.Index != 50 || topic.Advice != "Repeat the verbs." || topic.Title == "" {
				t.Fatalf("unexpected topic: %+v", topic)
			}
		case otherTopicID:
			if topic.Index != nil || topic.Advice != "" {
				t.Fatalf("topic without an assessment: %+v", topic)
			}
		}
	}
	report, err = repository.GetLessonReport(ctx, exampleLessonID, parent)
	if err != nil {
		t.Fatal(err)
	}
	if report.Title != "Travel" || report.Summary != "Timur Sadykov works with Aliya Nurlanova." || len(report.Topics) != 3 {
		t.Fatalf("unexpected parent report: %+v", report)
	}
	for _, topic := range report.Topics {
		if topic.Advice != "" {
			t.Fatalf("the parent got the advice for the student: %+v", topic)
		}
	}

	notFound("another student", otherStudent)
	notFound("another parent", otherParent)
	notFound("teacher", example.teacher)
	foreign := student
	foreign.OrganizationID = "00000000-0000-4000-8000-000000000001"
	notFound("another organization", foreign)
	if _, err := repository.GetLessonReport(ctx, "not-a-uuid", student); !errors.Is(err, models.ErrNotFound) {
		t.Fatalf("invalid id: %v", err)
	}

	example.setConsent(ctx, t, false)
	withoutConsent := example.reportsEvent(ctx, t, &text)
	if err := repository.HandleMLEvent(ctx, withoutConsent); !errors.Is(err, processing.ErrPermanentEvent) {
		t.Fatalf("a report without consent was saved: %v", err)
	}
	if err := repository.RejectMLEvent(ctx, withoutConsent, models.ErrConsentRequired); err != nil {
		t.Fatal(err)
	}
	if status := example.lessonStatus(ctx, t); status != "completed" {
		t.Fatalf("lesson status = %s", status)
	}
}

func TestNewAnalysisRemovesTheOldReport(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	example := newMLExample(ctx, t)
	example.deliver(ctx, t)
	if err := example.repository.HandleMLEvent(ctx, example.reportsEvent(ctx, t, nil)); err != nil {
		t.Fatal(err)
	}
	for _, message := range example.messages {
		event, err := processing.DecodeEvent(message)
		if err != nil {
			t.Fatal(err)
		}
		if event.Result == nil || event.Result.Kind != "analysis" {
			continue
		}
		event.MessageID, event.CreatedAt = example.newID(ctx, t), time.Now().Add(time.Hour)
		if err := example.repository.HandleMLEvent(ctx, event); err != nil {
			t.Fatal(err)
		}
	}
	if count := example.value(ctx, t, `SELECT count(*)::text FROM lesson_reports WHERE lesson_id = $1`, exampleLessonID); count != "0" {
		t.Fatalf("reports of the old analysis = %s", count)
	}
}
