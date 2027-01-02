package models

// LessonReport is what a student or a parent reads about a lesson. It has no remarks for
// the teacher, and only the student gets the advice.
type LessonReport struct {
	Title      string              `json:"title"`
	Summary    string              `json:"summary"`
	DurationMS int64               `json:"duration_ms"`
	Topics     []LessonReportTopic `json:"topics"`
}

type LessonReportTopic struct {
	TopicID string   `json:"topic_id"`
	Title   string   `json:"title"`
	Index   *float64 `json:"index"`
	Advice  string   `json:"advice,omitempty"`
}

// RestoreNames puts the real names back into the texts, see LessonAnalysis.RestoreNames.
func (r *LessonReport) RestoreNames(teacher, student string) {
	r.Title = restoreNames(r.Title, teacher, student)
	r.Summary = restoreNames(r.Summary, teacher, student)
	for i := range r.Topics {
		r.Topics[i].Advice = restoreNames(r.Topics[i].Advice, teacher, student)
	}
}
