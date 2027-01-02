import type { Lesson, LessonReport } from "@/api/lessons";
import { isInProgress, isReportPending } from "@/pages/lessons/steps";

// The answer is a part of a translation key: "myLessons.title_writing", "myLessons.text_writing".
function whyNoReport(lesson: Lesson, report?: LessonReport) {
    if (isInProgress(lesson)) {
        return "processing";
    }
    if (lesson.status !== "completed") {
        return lesson.status;
    }
    if (isReportPending(lesson)) {
        return "writing";
    }
    return report && !report.summary ? "missing" : undefined;
}

export default whyNoReport;
