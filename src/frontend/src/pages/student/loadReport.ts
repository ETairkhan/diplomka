import { getLessonReport } from "@/api/lessons";
import type { Lesson } from "@/api/lessons";
import { isReportWritten } from "@/pages/lessons/steps";

async function loadReport(lesson: Lesson) {
    const report = await getLessonReport(lesson.id);
    // The server calls a report completed a moment before it saves the text.
    if (isReportWritten(lesson) && !report.summary) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return getLessonReport(lesson.id);
    }
    return report;
}

export default loadReport;
